// Viewer comments → reply drafts you approve in Telegram (27 Dec 2026).
// Every 2 hours: new comments on the profile's videos of the last 3 weeks are read, the AI
// drafts a short reply for each (or marks spam to ignore, or something serious to look at),
// and each comment is sent to Telegram with "Post reply / Edit / Skip". Nothing is posted
// without your tap. Uses the youtube.force-ssl permission the channel connection already has.
import Series from '../../models/Series.js';
import Video from '../../models/Video.js';
import CommentReply from '../../models/CommentReply.js';
import {accessTokenFor} from './publisher.js';
import {getActiveProvider} from '../ai/index.js';
import {buildChannelProfile} from '../channelProfile.js';
import {notify} from '../telegram/notifier.js';
import {shouldSend} from '../telegram/telegramFormat.js';
import {pickNewComments, draftInstruction, cleanDrafts, commentButtons, commentMessage} from '../../utils/commentDrafts.js';
export {pickNewComments, draftInstruction, cleanDrafts, commentButtons, commentMessage};

const API = 'https://www.googleapis.com/youtube/v3';
export const COMMENT_DAYS = 21, MAX_PER_RUN = 15, SYNC_EVERY_MS = 2 * 3600000;

async function call(url, token, fetchImpl, init = {}) {
  const r = await fetchImpl(url, {...init, headers: {Authorization: `Bearer ${token}`, ...(init.body ? {'Content-Type': 'application/json'} : {}), ...(init.headers || {})}});
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok) { const e = new Error(j?.error?.message || text.slice(0, 200) || `HTTP ${r.status}`); e.status = r.status; throw e; }
  return j;
}

async function claim(series, now) {
  const r = await Series.updateOne({_id: series._id, $or: [{commentsSync: null}, {'commentsSync.runningUntil': null}, {'commentsSync.runningUntil': {$lt: now}}]}, {$set: {commentsSync: {...(series.commentsSync || {}), runningUntil: new Date(now.getTime() + 10 * 60000)}}});
  return r.modifiedCount === 1;
}

export async function syncComments(series, {fetchImpl = fetch, provider, now = new Date(), notifyImpl = notify} = {}) {
  if (!(await claim(series, now))) return {skipped: 'already running'};
  let found = 0, drafted = 0, error = null;
  try {
    const token = await accessTokenFor(series);
    const own = series.youtubeAccount?.channelId || null;
    const videos = await Video.find({seriesId: series._id, youtubeVideoId: {$nin: [null, '']}, status: {$in: ['PUBLISHED', 'SCHEDULED']}, updatedAt: {$gte: new Date(now.getTime() - COMMENT_DAYS * 86400000)}}).select('_id title youtubeVideoId').sort({updatedAt: -1}).limit(20).lean();
    const fresh = [];
    for (const v of videos) {
      let j;
      try { j = await call(`${API}/commentThreads?part=snippet,replies&videoId=${encodeURIComponent(v.youtubeVideoId)}&order=time&maxResults=20&textFormat=plainText`, token, fetchImpl); }
      catch (e) { if (e.status === 403 && /disabled/i.test(e.message)) continue; throw e; }
      const ids = (j?.items || []).map(i => i?.snippet?.topLevelComment?.id).filter(Boolean);
      const known = new Set((await CommentReply.find({commentId: {$in: ids}}).select('commentId').lean()).map(d => d.commentId));
      for (const c of pickNewComments(j?.items || [], {ownChannelId: own, known})) fresh.push({...c, videoId: v._id, youtubeVideoId: v.youtubeVideoId, videoTitle: v.title});
      if (fresh.length >= MAX_PER_RUN) break;
    }
    found = fresh.length;
    if (!fresh.length) return {found, drafted};
    const batch = fresh.slice(0, MAX_PER_RUN);
    const profile = buildChannelProfile(series);
    const ai = provider || await getActiveProvider();
    const answer = await ai.generateJson(draftInstruction({channelName: series.name, niche: profile.niche || series.niche || '', language: profile.language || series.language || 'Hindi'}), {comments: batch.map(c => ({id: c.commentId, video: c.videoTitle, text: c.text}))}, 'comment replies');
    const drafts = cleanDrafts(answer, batch.map(c => c.commentId));
    for (const c of batch) {
      const d = drafts.get(c.commentId) || {decision: 'escalate', reply: '', reason: 'no draft came back'};
      let doc;
      try { doc = await CommentReply.create({...c, seriesId: series._id, decision: d.decision, reason: d.reason, draft: d.reply, status: d.decision === 'ignore' ? 'IGNORED' : 'PENDING'}); }
      catch (e) { if (e?.code === 11000) continue; throw e; }   // the other computer has it
      if (doc.status !== 'PENDING') continue;
      drafted++;
      await notifyImpl('comments', {profileId: String(series._id), profileName: series.name, html: commentMessage(doc), buttons: commentButtons(String(doc._id), {canPost: Boolean(doc.draft)})});
    }
    return {found, drafted};
  } catch (e) { error = String(e.message || e).slice(0, 300); return {found, drafted, error}; }
  finally { await Series.updateOne({_id: series._id}, {$set: {commentsSync: {at: now, found, drafted, error, runningUntil: null}}}); }
}

export async function postReply(id, {text, fetchImpl = fetch} = {}) {
  const doc = await CommentReply.findById(id);
  if (!doc) throw Object.assign(new Error('Comment not found.'), {status: 404});
  if (doc.status === 'POSTED') return {ok: true, already: true, text: doc.postedText};
  const reply = String(text ?? doc.draft ?? '').trim();
  if (!reply) throw Object.assign(new Error('The reply is empty. Use Edit to write one.'), {status: 400});
  const series = await Series.findById(doc.seriesId);
  try {
    const j = await call(`${API}/comments?part=snippet`, await accessTokenFor(series), fetchImpl, {method: 'POST', body: JSON.stringify({snippet: {parentId: doc.commentId, textOriginal: reply}})});
    doc.status = 'POSTED'; doc.postedText = reply; doc.postedAt = new Date(); doc.replyId = j?.id || null; doc.error = null;
    await doc.save();
    return {ok: true, text: reply};
  } catch (e) { doc.status = 'FAILED'; doc.error = e.message; await doc.save(); throw Object.assign(new Error(`YouTube did not accept the reply: ${e.message}`), {status: 502}); }
}

export async function syncAllComments(opts = {}) {
  const list = await Series.find({archived: {$ne: true}, 'telegram.enabled': true, 'youtubeAccount.tokens': {$exists: true, $ne: null}}).lean();
  const out = [];
  for (const s of list) {
    if (!shouldSend(s.telegram, 'comments') || s.telegram?.commandsEnabled !== true) continue;   // buttons need bot commands
    const last = s.commentsSync?.at ? new Date(s.commentsSync.at).getTime() : 0;
    if (Date.now() - last < SYNC_EVERY_MS - 60000) continue;
    try { out.push({profile: s.name, ...(await syncComments(s, opts))}); } catch (e) { out.push({profile: s.name, error: e.message}); }
  }
  return out;
}
