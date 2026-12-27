// Daily Telegram report (27 Dec 2026): what happened in the last 24 hours, per profile,
// sent at the profile's report time (default 8:00 PM) in its time zone (switch: Telegram events → "Daily report").
// Safe when the PC and the server both run it: the day is claimed in the database first.
import Series from '../../models/Series.js';
import Video from '../../models/Video.js';
import AutopilotRun from '../../models/AutopilotRun.js';
import GenerationJob from '../../models/GenerationJob.js';
import AiUsage from '../../models/AiUsage.js';
import AnalyticsSnapshot from '../../models/AnalyticsSnapshot.js';
import CommentReply from '../../models/CommentReply.js';
import {notify} from './notifier.js';
import {shouldSend} from './telegramFormat.js';
import {accessTokenFor} from '../youtube/publisher.js';
import {getMyChannel} from '../youtube/youtubeApi.js';
import {normalizeAutopilot, nextSlots} from '../autopilot/autopilotRules.js';
import {remainingTopics} from '../../utils/topicQueue.js';
import {neuronDayStart} from '../../utils/neurons.js';
import {formatDailyReport, reportDue, normalizeReportTime, timeLabel, localNow} from '../../utils/dailyReport.js';

const label = (d, tz) => new Date(d).toLocaleString('en-IN', {timeZone: tz || 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short'});

export async function gatherReport(series, now = new Date()) {
  const since = new Date(now.getTime() - 24 * 3600000), tz = series.uploadSettings?.timezone || 'Asia/Kolkata';
  const id = series._id;
  const [made, failedRuns, failedVideos, uploaded, pending, viewsAgg, jobs, comments] = await Promise.all([
    Video.countDocuments({seriesId: id, createdAt: {$gte: since}}),
    AutopilotRun.find({seriesId: id, status: 'FAILED', updatedAt: {$gte: since}}).select('slotAt error videoId').lean(),
    Video.find({seriesId: id, status: 'FAILED', updatedAt: {$gte: since}}).select('title error').lean(),
    Video.find({seriesId: id, statusHistory: {$elemMatch: {status: {$in: ['SCHEDULED', 'PUBLISHED']}, at: {$gte: since}}}}).select('title').lean(),
    Video.countDocuments({seriesId: id, status: 'AWAITING_APPROVAL', skippedAt: null}),
    AnalyticsSnapshot.aggregate([{$match: {seriesId: id}}, {$group: {_id: null, views: {$sum: '$views'}}}]),
    GenerationJob.find({'payload.seriesId': {$in: [String(id), id]}, createdAt: {$gte: new Date(since.getTime() - 6 * 3600000)}}).select('_id videoId tokenUsage').lean(),
    CommentReply.aggregate([{$match: {seriesId: id, updatedAt: {$gte: since}}}, {$group: {_id: '$status', n: {$sum: 1}}}])
  ]);
  const runVideo = new Set(failedRuns.map(r => String(r.videoId || '')));
  const failed = [...failedRuns.map(r => ({when: label(r.slotAt, tz), why: r.error})), ...failedVideos.filter(v => !runVideo.has(String(v._id))).map(v => ({when: v.title || 'Video', why: v.error}))];
  const tokens = await AiUsage.aggregate([{$match: {jobId: {$in: jobs.map(j => j._id)}, at: {$gte: since}}}, {$group: {_id: '$provider', input: {$sum: '$input'}, output: {$sum: '$output'}, thinking: {$sum: '$thinking'}, neurons: {$sum: '$neurons'}, calls: {$sum: 1}}}, {$sort: {input: -1}}]);
  const tests = await AiUsage.aggregate([{$match: {testId: {$nin: [null, '']}, at: {$gte: since}}}, {$group: {_id: null, input: {$sum: '$input'}, output: {$sum: '$output'}, neurons: {$sum: '$neurons'}, calls: {$sum: 1}}}]);
  // Cloudflare's free allowance is per account and resets at 00:00 UTC: all profiles + tests.
  const cfToday = await AiUsage.aggregate([{$match: {at: {$gte: neuronDayStart(now)}, neurons: {$gt: 0}}}, {$group: {_id: null, neurons: {$sum: '$neurons'}}}]);
  // Per video: what each video of the day used.
  const byVideo = new Map();
  for (const j of jobs) { if (!j.videoId || !j.tokenUsage?.calls) continue; const k = String(j.videoId); const u = byVideo.get(k) || {input: 0, output: 0, neurons: 0, calls: 0}; for (const f of Object.keys(u)) u[f] += Number(j.tokenUsage[f]) || 0; byVideo.set(k, u); }
  const titles = byVideo.size ? await Video.find({_id: {$in: [...byVideo.keys()]}}).select('title').lean() : [];
  const perVideo = titles.map(v => ({title: v.title || 'Untitled', ...byVideo.get(String(v._id))}));
  let subs = null;
  try { if (series.youtubeAccount?.tokens) subs = Number((await getMyChannel(await accessTokenFor(series))).subscriberCount ?? NaN); } catch {}
  const ap = normalizeAutopilot(series.autopilot, {timezone: tz});
  const c = Object.fromEntries(comments.map(x => [x._id, x.n]));
  return {
    profileName: series.name, made, failed, uploaded: uploaded.map(v => v.title || 'Untitled'), pending,
    views: viewsAgg[0]?.views ?? null, viewsBefore: series.dailyReport?.lastViews ?? null,
    subs: Number.isFinite(subs) ? subs : null, subsBefore: series.dailyReport?.lastSubs ?? null,
    tokens: tokens.map(t => ({provider: t._id || 'AI', input: t.input, output: t.output, thinking: t.thinking, neurons: t.neurons || 0, calls: t.calls})),
    perVideo, cfNeuronsToday: cfToday[0]?.neurons || 0,
    testTokens: tests[0] || null, topicsLeft: (series.topicIdeas || []).length ? remainingTopics(series).length : null,
    nextSlots: ap.enabled ? nextSlots(ap, now, 2).map(d => label(d, tz)) : [],
    comments: {pending: c.PENDING || 0, posted: c.POSTED || 0}
  };
}

export async function reportText(seriesId, now = new Date()) {
  const series = await Series.findById(seriesId).lean();
  if (!series) throw Object.assign(new Error('Profile not found.'), {status: 404});
  return formatDailyReport(await gatherReport(series, now));
}

// Every 5 minutes: send today's report once per profile after its report time (default 8:00 PM local).
export async function sendDueReports(now = new Date()) {
  const list = await Series.find({archived: {$ne: true}, 'telegram.enabled': true}).lean();
  for (const s of list) {
    try {
      if (!shouldSend(s.telegram, 'dailyReport')) continue;
      const prev = s.dailyReport || null;
      const tz = s.uploadSettings?.timezone || 'Asia/Kolkata', at = normalizeReportTime(s.telegram?.reportTime) || '20:00';
      const day = reportDue({timezone: tz, lastDay: prev?.lastDay || null, lastTime: prev?.lastTime || null, sentAt: prev?.sentAt || prev?.claimedAt || null, now, at});
      if (!day) continue;
      // Claim the day first (the other computer may be doing the same).
      // Claim it (the other computer may be doing the same): not sent today yet, or sent before the report time.
      const nowTime = localNow(tz, now).time;
      const claimFilter = prev?.lastDay === day ? (prev?.lastTime ? {'dailyReport.lastDay': day, 'dailyReport.lastTime': prev.lastTime} : {'dailyReport.lastDay': day, 'dailyReport.lastTime': {$exists: false}}) : {'dailyReport.lastDay': {$ne: day}};
      const claim = await Series.updateOne({_id: s._id, ...claimFilter}, {$set: {dailyReport: {...(prev || {}), lastDay: day, lastTime: nowTime, claimedAt: now}}});
      if (!claim.modifiedCount) continue;
      const data = await gatherReport({...s, dailyReport: prev}, now);
      await notify('dailyReport', {profileId: String(s._id), profileName: s.name, html: formatDailyReport(data)});
      await Series.updateOne({_id: s._id}, {$set: {'dailyReport.lastViews': data.views, 'dailyReport.lastSubs': data.subs, 'dailyReport.sentAt': new Date()}});
    } catch (e) { console.error(`Daily report for ${s.name} failed:`, e.message); }
  }
}

// Change the report time (dashboard save uses updateSettings; Telegram /reporttime uses this).
export async function setReportTime(seriesId, value) {
  const t = normalizeReportTime(value);
  if (!t) throw Object.assign(new Error('Use a time like 20:00 or 8:30 PM.'), {status: 400});
  const r = await Series.updateOne({_id: seriesId}, {$set: {'telegram.reportTime': t}});
  if (!r.matchedCount) throw Object.assign(new Error('Profile not found.'), {status: 404});
  return {reportTime: t, label: timeLabel(t)};
}
