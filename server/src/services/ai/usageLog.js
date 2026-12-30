// Saves every AI call's token use (see tokenUsage.js) and adds it up for the Analytics
// page: by AI and model, by task, by video and for Test tab runs (26 Dec 2026).
import mongoose from 'mongoose';
import AiUsage from '../../models/AiUsage.js';
import {aiEvents} from './aiEvents.js';
import {videoUsageFrom} from '../../utils/videoUsage.js';

let started = false;
export function startUsageLog() {
  if (started) return;
  started = true;
  aiEvents.on('usage', e => {
    const doc = {at: e.at || new Date(), provider: e.provider, model: e.model, label: String(e.label || '').slice(0, 160), task: e.task, input: e.input || 0, output: e.output || 0, thinking: e.thinking || 0, neurons: e.neurons || 0, testId: e.testId || undefined};
    if (e.jobId && mongoose.isValidObjectId(e.jobId)) doc.jobId = e.jobId;
    if (e.studioId && mongoose.isValidObjectId(e.studioId)) doc.studioId = e.studioId;
    AiUsage.create(doc).catch(err => console.error('Could not save token usage:', err.message));
  });
}

const sums = {calls: {$sum: 1}, input: {$sum: '$input'}, output: {$sum: '$output'}, thinking: {$sum: '$thinking'}, neurons: {$sum: '$neurons'}};
const tidy = r => ({calls: r.calls || 0, input: r.input || 0, output: r.output || 0, thinking: r.thinking || 0, neurons: Math.round(r.neurons || 0)});

export async function usageSummary({days = 7} = {}) {
  const d = Math.max(1, Math.min(120, Number(days) || 7));
  const from = new Date(Date.now() - d * 24 * 3600 * 1000);
  const match = {$match: {at: {$gte: from}}};
  const [totals, byProvider, byTask, byJob, tests] = await Promise.all([
    AiUsage.aggregate([match, {$group: {_id: null, ...sums}}]),
    AiUsage.aggregate([match, {$group: {_id: {provider: '$provider', model: '$model'}, ...sums}}, {$sort: {input: -1}}]),
    AiUsage.aggregate([match, {$group: {_id: '$task', ...sums}}, {$sort: {input: -1}}]),
    AiUsage.aggregate([match, {$match: {jobId: {$ne: null}}}, {$group: {_id: '$jobId', last: {$max: '$at'}, ...sums}}, {$sort: {last: -1}}, {$limit: 15},
      {$lookup: {from: 'generationjobs', localField: '_id', foreignField: '_id', as: 'job'}},
      {$lookup: {from: 'videos', localField: 'job.videoId', foreignField: '_id', as: 'video'}}]),
    AiUsage.aggregate([match, {$match: {testId: {$type: 'string'}}}, {$group: {_id: null, ...sums}}])
  ]);
  return {
    days: d, from,
    totals: tidy(totals[0] || {}),
    byProvider: byProvider.map(r => ({provider: r._id.provider || 'AI', model: r._id.model || '', ...tidy(r)})),
    byTask: byTask.map(r => ({task: r._id || 'Other', ...tidy(r)})),
    byVideo: byJob.map(r => ({jobId: String(r._id), videoId: r.video?.[0]?._id ? String(r.video[0]._id) : null, title: r.video?.[0]?.title || r.job?.[0]?.payload?.topic || 'Video (no title yet)', last: r.last, ...tidy(r)})),
    tests: tidy(tests[0] || {})
  };
}

// One video's AI use (27 Dec 2026): every job that worked on it (first try, retries, scene
// changes), by task and by AI. Older jobs without per-call rows fall back to the job totals.
export async function videoUsage(videoId, {GenerationJob} = {}) {
  const Job = GenerationJob || mongoose.model('GenerationJob');
  const jobs = await Job.find({videoId}).select('tokenUsage').lean();
  if (!jobs.length) return null;
  const ids = jobs.map(j => j._id);
  const [byTask, byProvider] = await Promise.all([
    AiUsage.aggregate([{$match: {jobId: {$in: ids}}}, {$group: {_id: '$task', ...sums}}, {$sort: {neurons: -1, input: -1}}]),
    AiUsage.aggregate([{$match: {jobId: {$in: ids}}}, {$group: {_id: {provider: '$provider', model: '$model'}, ...sums}}, {$sort: {input: -1, neurons: -1}}])
  ]);
  return videoUsageFrom({jobs, byTask, byProvider});
}

// AI Usage tab (29 Dec 2026): everything in one answer — totals, per day (India time),
// per AI and model, per task, per profile, per video, Test tab runs, Cloudflare's free daily
// allowance, and the most recent calls one by one. profileId narrows it to one profile.
export async function usageReport({days = 7, profileId = null} = {}) {
  const d = Math.max(1, Math.min(120, Number(days) || 7));
  const from = new Date(Date.now() - d * 24 * 3600 * 1000);
  const tz = 'Asia/Kolkata';
  const withJob = [{$lookup: {from: 'generationjobs', localField: 'jobId', foreignField: '_id', as: 'job'}}, {$addFields: {seriesId: {$arrayElemAt: ['$job.payload.seriesId', 0]}, videoId: {$arrayElemAt: ['$job.videoId', 0]}}}];
  const base = [{$match: {at: {$gte: from}}}, ...withJob];
  if (profileId && mongoose.isValidObjectId(profileId)) base.push({$match: {$expr: {$eq: [{$toString: '$seriesId'}, String(profileId)]}}});
  const group = (key, extra = []) => AiUsage.aggregate([...base, {$group: {_id: key, ...sums}}, ...extra]);
  const dayStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  const [totals, byDay, byProvider, byTask, byProfile, byVideo, tests, cfToday, recent] = await Promise.all([
    group(null),
    group({$dateToString: {format: '%Y-%m-%d', date: '$at', timezone: tz}}, [{$sort: {_id: 1}}]),
    group({provider: '$provider', model: '$model'}, [{$sort: {input: -1, neurons: -1}}]),
    group('$task', [{$sort: {input: -1, neurons: -1}}]),
    group({$toString: '$seriesId'}, [{$sort: {input: -1}}]),
    AiUsage.aggregate([...base, {$match: {videoId: {$ne: null}}}, {$group: {_id: '$videoId', last: {$max: '$at'}, seriesId: {$first: '$seriesId'}, ...sums}}, {$sort: {last: -1}}, {$limit: 60},
      {$lookup: {from: 'videos', localField: '_id', foreignField: '_id', as: 'video'}}]),
    AiUsage.aggregate([{$match: {at: {$gte: from}, testId: {$type: 'string', $ne: ''}}}, {$group: {_id: null, runs: {$addToSet: '$testId'}, ...sums}}]),
    AiUsage.aggregate([{$match: {at: {$gte: dayStart}, neurons: {$gt: 0}}}, {$group: {_id: null, neurons: {$sum: '$neurons'}, calls: {$sum: 1}}}]),
    AiUsage.aggregate([...base, {$sort: {at: -1}}, {$limit: 150}, {$lookup: {from: 'videos', localField: 'videoId', foreignField: '_id', as: 'video'}}])
  ]);
  const Series = mongoose.models.Series;
  const names = Series ? new Map((await Series.find({}).select('name').lean()).map(s => [String(s._id), s.name])) : new Map();
  return {
    days: d, from, profileId: profileId || null,
    totals: tidy(totals[0] || {}),
    byDay: byDay.map(r => ({day: r._id, ...tidy(r)})),
    byProvider: byProvider.map(r => ({provider: r._id?.provider || 'AI', model: r._id?.model || '', ...tidy(r)})),
    byTask: byTask.map(r => ({task: r._id || 'Other', ...tidy(r)})),
    byProfile: byProfile.map(r => ({profileId: r._id && r._id !== 'null' ? r._id : null, name: r._id && r._id !== 'null' ? names.get(r._id) || 'Deleted profile' : 'Not tied to a profile (Test tab, topic refill, comments…)', ...tidy(r)})),
    byVideo: byVideo.map(r => ({videoId: String(r._id), title: r.video?.[0]?.title || 'Video (no title yet)', status: r.video?.[0]?.status || '', profile: names.get(String(r.seriesId || '')) || '', last: r.last, ...tidy(r)})),
    tests: {...tidy(tests[0] || {}), runs: tests[0]?.runs?.length || 0},
    cloudflareToday: {neurons: Math.round(cfToday[0]?.neurons || 0), calls: cfToday[0]?.calls || 0, free: 10000, resetsAt: new Date(dayStart.getTime() + 24 * 3600 * 1000)},
    recent: recent.map(r => ({at: r.at, provider: r.provider || 'AI', model: r.model || '', task: r.task || 'Other', label: r.label || '', input: r.input || 0, output: r.output || 0, thinking: r.thinking || 0, neurons: Math.round((r.neurons || 0) * 10) / 10,
      where: r.testId ? 'Test tab' : r.video?.[0]?.title ? r.video[0].title : r.videoId ? 'Video' : r.jobId ? 'Video job' : 'Background (topics, comments, reports)', videoId: r.videoId ? String(r.videoId) : null, profile: names.get(String(r.seriesId || '')) || ''}))
  };
}
