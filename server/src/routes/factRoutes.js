// Fact videos tab (28 Dec 2026): everything about the MoneyPrinterTurbo-style fact videos in
// one place — which keys and profiles are ready, each fact profile's own settings, a live
// stock-clip search, and what every scene of the recent fact videos used.
import {Router} from 'express';
import Series from '../models/Series.js';
import Video from '../models/Video.js';
import {env} from '../config/env.js';
import {publicAccount} from '../services/youtube/youtubeAccount.js';
import {getAISettings} from '../services/ai/index.js';
import {buildChannelProfile} from '../services/channelProfile.js';
import {searchStock} from '../services/media/stockVideo.js';
import {cleanQuery, factSettingsOf, STOCK_SOURCES} from '../utils/stockClips.js';
import {remainingTopics} from '../utils/topicQueue.js';
import {FACT_CHECK_LABELS} from '../utils/storyCraft.js';
import {FORMATS, FORMAT_KEYS, topicFormat} from '../utils/videoFormats.js';
import {dropOffFormatTopics} from '../utils/topicQueue.js';
import Story from '../models/Story.js';
import {refillTopicsIfLow} from '../services/topics/topicRefill.js';

const r = Router();
const isId = v => /^[a-f0-9]{24}$/i.test(String(v || ''));

function profileRow(s) {
  const p = buildChannelProfile(s);
  return {id: String(s._id), name: s.name, niche: p.niche, language: p.language, durationSec: p.content.durationSec, videoStyle: 'facts', factVideo: p.factVideo,
    topicsLeft: remainingTopics(s).length, youtube: Boolean(publicAccount(s.youtubeAccount).connected)};
}

r.get('/status', async (req, res) => {
  try {
    await getAISettings(); // loads saved keys into env
    const series = await Series.find({archived: {$ne: true}}).lean();
    res.json({keys: {pexels: Boolean(env.pexelsKey), pixabay: Boolean(env.pixabayKey), unsplash: Boolean(env.unsplashKey)}, profiles: series.map(profileRow), factCheck: FACT_CHECK_LABELS.map(([id, text, fails]) => ({id, text, fails}))});
  } catch (e) { res.status(500).json({error: e.message}); }
});

// Only the fact-video part of a profile (and its niche) changes here.
r.put('/profile/:id', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Profile not found.'});
    const s = await Series.findById(req.params.id);
    if (!s) return res.status(404).json({error: 'Profile not found.'});
    const b = req.body || {}, cp = s.channelProfile && typeof s.channelProfile === 'object' ? {...s.channelProfile} : {};
    cp.content = {...(cp.content || {}), videoStyle: 'facts'}; // the story style was removed (30 Dec 2026)
    if (b.factVideo && typeof b.factVideo === 'object') cp.factVideo = factSettingsOf({factVideo: {...(cp.factVideo || {}), ...b.factVideo}});
    if (typeof b.niche === 'string') { const n = b.niche.trim().slice(0, 120); if (!n) return res.status(400).json({error: 'The niche cannot be empty.'}); s.niche = n; cp.niche = n; }
    s.channelProfile = cp; s.markModified('channelProfile');
    // Topics labelled with a format that is now switched off leave the queue (2 Jan 2027).
    if (b.factVideo?.formats) { const kept = dropOffFormatTopics(s.topicIdeas, s.topicCursor, cp.factVideo.formats); s.topicIdeas = kept.topicIdeas; s.topicCursor = kept.topicCursor; }
    await s.save();
    res.json(profileRow(s.toObject()));
  } catch (e) { res.status(500).json({error: e.message}); }
});

// Live search: what Pexels / Pixabay would give for a phrase (nothing is downloaded).
r.get('/search', async (req, res) => {
  try {
    await getAISettings();
    const q = cleanQuery(req.query.q);
    if (!q) return res.status(400).json({error: 'Type a few English words, e.g. "octopus underwater".'});
    const settings = factSettingsOf(isId(req.query.profileId) ? buildChannelProfile(await Series.findById(req.query.profileId).lean() || {}) : {});
    const sources = STOCK_SOURCES.includes(req.query.source) ? [req.query.source] : settings.sources;
    const results = [];
    for (const source of sources) {
      try {
        const out = await searchStock(source, q, {minSeconds: settings.minClipSeconds, preferPortrait: settings.preferPortrait});
        results.push({source, skipped: out.skipped || '', clips: (out.candidates || []).slice(0, 8)});
      } catch (e) { results.push({source, error: e.message, clips: []}); }
    }
    res.json({query: q, settings, results});
  } catch (e) { res.status(500).json({error: e.message}); }
});

// Recent fact videos with what each scene used: search phrase, clip source and page, or AI picture.
r.get('/videos', async (req, res) => {
  try {
    const series = await Series.find({archived: {$ne: true}}).lean();
    const filter = isId(req.query.profileId) ? {seriesId: req.query.profileId} : {seriesId: {$in: series.map(s => s._id)}};
    const videos = await Video.find(filter).sort({createdAt: -1}).limit(Math.min(30, Number(req.query.limit) || 12)).populate('storyId', 'scenes hook topic').lean();
    res.json({videos: videos.map(v => ({
      id: String(v._id), title: v.title, status: v.status, createdAt: v.createdAt, durationSec: v.durationSec, seriesId: String(v.seriesId || ''),
      scenes: (v.storyId?.scenes || []).map((sc, i) => {
        const n = Number(sc.sceneNumber || i + 1), a = (v.mediaAssetDetails || []).find(x => Number(x.sceneNumber) === n) || {};
        const file = p => (p ? String(p).split(/[\\/]/).pop() : null);
        return {sceneNumber: n, narration: sc.narration || '', stockQuery: a.stockQuery || sc.stockQuery || '', kind: a.clipPath ? 'clip' : a.photo ? 'photo' : a.path ? 'ai-picture' : 'none', photo: a.photo ? {author: a.photo.author, page: a.photo.page} : null,
          source: a.clip?.source || null, page: a.clip?.page || '', width: a.clip?.width || null, height: a.clip?.height || null, clipSeconds: a.clip?.duration || null,
          still: file(a.path), clip: file(a.clipPath)};
      })
    }))});
  } catch (e) { res.status(500).json({error: e.message}); }
});

// ---- Video formats (30 Dec 2026): one dashboard tab per format ----
const formatInfo = k => ({key: k, name: FORMATS[k].name, nameHi: FORMATS[k].nameHi, topic: FORMATS[k].topic, checks: FORMATS[k].checks.map(([id, text, fails]) => ({id, text, fails}))});
r.get('/formats', (req, res) => res.json({formats: FORMAT_KEYS.map(formatInfo)}));

r.get('/formats/:key', async (req, res) => {
  try {
    const key = req.params.key;
    if (!FORMATS[key]) return res.status(404).json({error: 'Unknown video format.'});
    const series = await Series.find({archived: {$ne: true}}).lean();
    const profiles = series.map(s => {
      const p = buildChannelProfile(s), formats = factSettingsOf(p).formats;
      const left = remainingTopics(s).map(t => topicFormat(t));
      const mine = left.filter(t => t.format === key || (!t.format && formats.length === 1 && formats[0] === key));
      return {id: String(s._id), name: s.name, language: p.language, formats, uses: formats.includes(key), topics: mine.map(t => t.topic).slice(0, 20), topicsLeft: mine.length, youtube: Boolean(publicAccount(s.youtubeAccount).connected)};
    });
    const stories = await Story.find({'channelProfile.content.factFormat': key}).sort({createdAt: -1}).limit(Math.min(40, Number(req.query.limit) || 20)).select('_id title qa createdAt').lean();
    const videos = await Video.find({storyId: {$in: stories.map(s => s._id)}}).select('title status createdAt durationSec seriesId storyId qa').lean();
    const byStory = new Map(videos.map(v => [String(v.storyId), v]));
    res.json({format: formatInfo(key), profiles, videos: stories.map(s => ({story: String(s._id), title: s.title, score: s.qa?.score ?? null, createdAt: s.createdAt, video: byStory.get(String(s._id)) ? {id: String(byStory.get(String(s._id))._id), status: byStory.get(String(s._id)).status, durationSec: byStory.get(String(s._id)).durationSec} : null}))});
  } catch (e) { res.status(500).json({error: e.message}); }
});

// New topics for a profile's formats; replace = throw the old queue away (e.g. old story topics).
r.post('/profile/:id/refill', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Profile not found.'});
    const out = await refillTopicsIfLow(req.params.id, {force: true, replace: Boolean(req.body?.replace)});
    if (out.error) return res.status(502).json({error: `Could not make new topics: ${out.error}`});
    res.json(out);
  } catch (e) { res.status(500).json({error: e.message}); }
});

export default r;
