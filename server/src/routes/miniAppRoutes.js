// API for the Telegram mini app (/tg/). Mounted before the dashboard login check: every
// request must carry Telegram's signed initData instead (see services/telegram/miniApp.js),
// and only reaches the profiles whose bot it was signed by and whose chats include the user.
// Actions go through the same internal API the dashboard and the bot use, so they behave
// exactly the same way.
import {Router} from 'express';
import path from 'node:path';
import {existsSync} from 'node:fs';
import Series from '../models/Series.js';
import Video from '../models/Video.js';
import GenerationJob from '../models/GenerationJob.js';
import {decryptSecret} from '../services/secretBox.js';
import {internalApi} from '../services/telegram/botRunner.js';
import {stepLabel} from '../services/telegram/botCommands.js';
import {accessFor, mediaToken, mediaTokenOk} from '../services/telegram/miniApp.js';

const SKIPPABLE = ['SCENE_REVIEW', 'AWAITING_APPROVAL', 'APPROVED'];
const REMAKEABLE = ['SCENE_REVIEW', 'AWAITING_APPROVAL', 'APPROVED', 'FAILED', 'CANCELLED', 'NEEDS_ATTENTION'];
const isId = v => /^[a-f0-9]{24}$/i.test(String(v || ''));
const STORAGE = path.resolve('storage');

// Profiles with a bot, re-read at most every 30 s (tokens decrypted in memory only).
let cache = {at: 0, list: []};
async function botProfiles() {
  if (Date.now() - cache.at < 30000) return cache.list;
  const rows = await Series.find({archived: {$ne: true}, 'telegram.botToken': {$exists: true, $ne: null}}).select('name telegram').lean();
  const list = rows.map(s => ({id: String(s._id), name: s.name, token: decryptSecret(s.telegram?.botToken), chats: (s.telegram?.chats || []).map(c => String(c.chatId))})).filter(p => p.token);
  cache = {at: Date.now(), list};
  return list;
}
export function _resetMiniAppCache() { cache = {at: 0, list: []}; }

export function createMiniAppRouter({profiles = botProfiles, api = internalApi, models = {Video, GenerationJob}} = {}) {
  const r = Router();
  const wrap = fn => (req, res, next) => fn(req, res, next).catch(e => res.status(e.status || 400).json({error: e.message || 'Something went wrong.'}));
  const fail = (status, message) => Object.assign(new Error(message), {status});

  // Video previews: their own short-lived link (a video player cannot send the Telegram signature).
  r.get('/media/:id/:kind', wrap(async (req, res) => {
    const {id, kind} = req.params;
    if (!isId(id) || !['video', 'poster'].includes(kind) || !mediaTokenOk(req.query.t, id, kind)) throw fail(403, 'This preview link has expired. Reopen the video.');
    const v = await models.Video.findById(id).select('renderPath media').lean();
    const file = kind === 'video' ? v?.renderPath : v?.media?.scenes?.[0];
    const full = file ? path.resolve(file) : '';
    if (!full || !full.startsWith(STORAGE + path.sep) || !existsSync(full)) throw fail(404, 'The file is not there any more.');
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.sendFile(full);
  }));

  // Everything else needs a valid Telegram signature from an allowed chat.
  r.use(wrap(async (req, res, next) => {
    const access = accessFor(String(req.headers['x-telegram-init-data'] || ''), await profiles());
    if (!access) throw fail(401, 'Open this from your bot in Telegram. Only the chats allowed for a profile can use it.');
    req.tg = access;
    req.tgIds = new Set(access.profiles.map(p => p.id));
    next();
  }));
  const ownProfile = (req, id) => { if (!req.tgIds.has(String(id))) throw fail(403, 'That profile is not linked to this bot and chat.'); };
  async function ownVideo(req, id) {
    if (!isId(id)) throw fail(404, 'Video not found.');
    const v = await models.Video.findById(id).select('seriesId title status').lean();
    if (!v || !req.tgIds.has(String(v.seriesId))) throw fail(404, 'Video not found.');
    return v;
  }

  r.get('/me', (req, res) => res.json({user: req.tg.user, profiles: req.tg.profiles}));

  r.get('/status', wrap(async (req, res) => {
    const all = await api('GET', '/agent/active');
    const jobs = (Array.isArray(all) ? all : []).filter(j => req.tgIds.has(String(j.seriesId || '')));
    res.json({jobs: jobs.map(j => ({id: j._id, profileId: j.seriesId, profileName: j.profileName, status: j.status, step: stepLabel(j.step), progress: j.progress || 0,
      createdAt: j.createdAt, startedAt: j.startedAt, lastHeartbeatAt: j.lastHeartbeatAt, stopping: Boolean(j.cancelRequested), topic: j.topic,
      video: j.video ? {id: j.video._id, title: j.video.title, status: j.video.status} : null}))});
  }));

  r.get('/videos', wrap(async (req, res) => {
    const profileId = String(req.query.profile || req.tg.profiles[0].id);
    ownProfile(req, profileId);
    const list = await api('GET', `/videos?seriesId=${profileId}&limit=20`);
    res.json({videos: (Array.isArray(list) ? list : []).map(v => {
      const id = String(v._id);
      const hasVideo = Boolean(v.renderPath), hasPoster = Boolean(v.media?.scenes?.[0]);
      return {id, title: v.title, status: v.status, createdAt: v.createdAt, durationSec: v.durationSec, qaScore: v.qa?.score ?? null,
        autoDeleteAt: v.autoDeleteAt || null, skipped: Boolean(v.skippedAt),
        notes: [...(v.narrationCheck?.issues || []), ...(v.narrationVoice?.backup ? [`Narrated by the backup ${v.narrationVoice.providerName || 'voice'}${v.narrationVoice.mainError ? ` (${v.narrationVoice.mainError})` : ''}.`] : [])].slice(0, 4),
        error: v.status === 'FAILED' ? String(v.latestJob?.error || v.error || '').slice(0, 300) : '',
        canApprove: v.status === 'AWAITING_APPROVAL', canSkip: SKIPPABLE.includes(v.status) && !v.skippedAt, canRemake: REMAKEABLE.includes(v.status),
        videoUrl: hasVideo ? `/api/tg/media/${id}/video?t=${mediaToken(id, 'video')}` : null,
        posterUrl: hasPoster ? `/api/tg/media/${id}/poster?t=${mediaToken(id, 'poster')}` : null};
    })});
  }));

  r.post('/videos/:id/approve', wrap(async (req, res) => {
    const v = await ownVideo(req, req.params.id);
    // Same as the bot's Approve: the person has watched it in the preview.
    await api('POST', `/videos/${v._id}/visual-review`, {imagesMatch: true, subtitlesReadable: true, ageAppropriate: true});
    res.json(await api('POST', `/videos/${v._id}/approve`));
  }));
  r.post('/videos/:id/skip', wrap(async (req, res) => { const v = await ownVideo(req, req.params.id); res.json(await api('POST', `/videos/${v._id}/skip`)); }));
  r.post('/videos/:id/remake', wrap(async (req, res) => { const v = await ownVideo(req, req.params.id); res.json(await api('POST', `/videos/${v._id}/remake`)); }));
  r.post('/videos/:id/delete', wrap(async (req, res) => { const v = await ownVideo(req, req.params.id); res.json(await api('DELETE', `/videos/${v._id}`)); }));

  r.post('/jobs/:id/stop', wrap(async (req, res) => {
    if (!isId(req.params.id)) throw fail(404, 'Not found.');
    const job = await models.GenerationJob.findById(req.params.id).select('payload.seriesId videoId').populate('videoId', 'seriesId').lean();
    if (!job || !req.tgIds.has(String(job.payload?.seriesId || job.videoId?.seriesId || ''))) throw fail(404, 'Not found.');
    res.json(await api('POST', `/agent/cancel/${job._id}`));
  }));

  r.post('/new', wrap(async (req, res) => {
    const profileId = String(req.body?.profileId || '');
    ownProfile(req, profileId);
    const j = await api('POST', '/agent/generate', {seriesId: profileId, topic: String(req.body?.topic || '').trim().slice(0, 600) || null});
    res.json({ok: true, jobId: j.jobId || j._id || null});
  }));

  r.get('/autopilot/:profileId', wrap(async (req, res) => {
    ownProfile(req, req.params.profileId);
    const a = await api('GET', `/autopilot/${req.params.profileId}`);
    res.json({enabled: Boolean(a.settings?.enabled), times: a.settings?.times || [], days: a.settings?.days || [], timezone: a.settings?.timezone || '',
      nextSlots: (a.nextSlots || []).slice(0, 4), youtubeReady: Boolean(a.youtube?.ready), problems: a.youtube?.problems || [],
      runs: (a.runs || []).slice(0, 6).map(x => ({slotAt: x.slotAt, status: x.status, note: String(x.error || x.log?.at(-1)?.message || '').slice(0, 200)}))});
  }));
  r.post('/autopilot/:profileId', wrap(async (req, res) => {
    ownProfile(req, req.params.profileId);
    if (typeof req.body?.enabled !== 'boolean') throw fail(400, 'Say whether Autopilot should be on or off.');
    res.json(await api('POST', `/autopilot/${req.params.profileId}/enabled`, {enabled: req.body.enabled}));
  }));
  return r;
}

export default createMiniAppRouter();
