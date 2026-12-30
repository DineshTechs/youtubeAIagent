// Learn from the channel's own numbers: views/likes/comments (YouTube Data API) and
// how much of each video people watched (YouTube Analytics API). The results are
// summarised for the script writer ("these openings kept viewers best") and shown
// in the dashboard's Analytics tab.
import Series from '../../models/Series.js';
import Video from '../../models/Video.js';
import Story from '../../models/Story.js';
import AnalyticsSnapshot from '../../models/AnalyticsSnapshot.js';
import {accessTokenFor} from '../youtube/publisher.js';

const DATA_API = 'https://www.googleapis.com/youtube/v3/videos';
const ANALYTICS_API = 'https://youtubeanalytics.googleapis.com/v2/reports';
const day = d => new Date(d).toISOString().slice(0, 10);
const CURVE_MIN_VIEWS = 30;

async function getJson(url, token, fetchImpl) {
  const r = await fetchImpl(url, {headers: {Authorization: `Bearer ${token}`}});
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok) { const e = new Error(j?.error?.message || text.slice(0, 200) || `HTTP ${r.status}`); e.status = r.status; throw e; }
  return j;
}

export async function syncSeries(series, {fetchImpl = fetch, now = Date.now()} = {}) {
  const videos = await Video.find({seriesId: series._id, youtubeVideoId: {$nin: [null, '']}, youtubeDeletedAt: null, createdAt: {$gte: new Date(now - 120 * 86400000)}}).select('_id youtubeVideoId createdAt').lean();
  if (!videos.length) return {seriesId: String(series._id), videos: 0, watchTime: false, note: 'No uploaded videos yet.'};
  const token = await accessTokenFor(series);
  const byYt = new Map(videos.map(v => [v.youtubeVideoId, v]));
  const stats = new Map();
  const ids = [...byYt.keys()];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await getJson(`${DATA_API}?part=statistics&id=${ids.slice(i, i + 50).join(',')}`, token, fetchImpl);
    for (const it of j?.items || []) stats.set(it.id, {views: Number(it.statistics?.viewCount || 0), likes: Number(it.statistics?.likeCount || 0), comments: Number(it.statistics?.commentCount || 0)});
  }
  // Deleted on YouTube (30 Dec 2026): YouTube no longer returns the video, so it leaves the
  // analytics (its stats are removed) and is marked, so it is not looked up again.
  const gone = videos.filter(v => !stats.has(v.youtubeVideoId));
  if (gone.length) {
    await Video.updateMany({_id: {$in: gone.map(v => v._id)}}, {$set: {youtubeDeletedAt: new Date(now)}});
    await AnalyticsSnapshot.deleteMany({videoId: {$in: gone.map(v => v._id)}});
    for (const v of gone) byYt.delete(v.youtubeVideoId);
  }
  // Watch time needs the yt-analytics.readonly permission (added to the YouTube connection).
  const watch = new Map(); let note = '';
  try {
    const start = day(Math.min(...videos.map(v => new Date(v.createdAt).getTime())) - 86400000);
    for (let i = 0; i < ids.length; i += 200) {
      const q = new URLSearchParams({ids: 'channel==MINE', startDate: start, endDate: day(now), metrics: 'views,averageViewDuration,averageViewPercentage', dimensions: 'video', filters: `video==${ids.slice(i, i + 200).join(',')}`, maxResults: '200'});
      const j = await getJson(`${ANALYTICS_API}?${q}`, token, fetchImpl);
      for (const row of j?.rows || []) watch.set(row[0], {avgSec: Number(row[2] || 0), pct: Number(row[3] || 0)});
    }
  } catch (e) {
    note = e.status === 403 || e.status === 401
      ? 'Watch-time stats need one more permission: reconnect this profile to YouTube (Channel profile → YouTube → Connect) and allow "View YouTube Analytics reports".'
      : `Watch-time stats could not be read: ${e.message}`;
  }
  for (const [yt, v] of byYt) {
    const s = stats.get(yt); if (!s) continue;
    const w = watch.get(yt);
    await AnalyticsSnapshot.updateOne({videoId: v._id}, {$set: {videoId: v._id, seriesId: series._id, youtubeVideoId: yt, ...s, averageViewDurationSec: w?.avgSec || 0, retentionPct: w?.pct || 0, watchTimeAvailable: Boolean(w), capturedAt: new Date(now)}}, {upsert: true});
  }
  // Where viewers stop watching (27 Dec 2026): the curve of the 3 newest videos with enough
  // views, refreshed at most once a day each. Needs the same Analytics permission.
  if (watch.size) {
    const snaps = await AnalyticsSnapshot.find({seriesId: series._id, views: {$gte: CURVE_MIN_VIEWS}}).sort({createdAt: -1}).limit(3).select('videoId youtubeVideoId curveAt').lean();
    for (const s of snaps) {
      if (s.curveAt && now - new Date(s.curveAt).getTime() < 20 * 3600000) continue;
      try {
        const v = byYt.get(s.youtubeVideoId); if (!v) continue;
        const q = new URLSearchParams({ids: 'channel==MINE', startDate: day(new Date(v.createdAt).getTime() - 86400000), endDate: day(now), metrics: 'audienceWatchRatio', dimensions: 'elapsedVideoTimeRatio', filters: `video==${s.youtubeVideoId}`});
        const j = await getJson(`${ANALYTICS_API}?${q}`, token, fetchImpl);
        const curve = (j?.rows || []).map(r => [Number(r[0]), Number(r[1])]).filter(p => p.every(Number.isFinite));
        if (curve.length) await AnalyticsSnapshot.updateOne({_id: s._id}, {$set: {retentionCurve: curve, curveAt: new Date(now)}});
      } catch (e) { note = note || `Viewer drop-off could not be read: ${e.message}`; }
    }
  }
  await Series.updateOne({_id: series._id}, {$set: {'analyticsSync': {at: new Date(now), videos: stats.size, watchTime: watch.size > 0, note}}}, {strict: false});
  insightCache.delete(String(series._id));
  return {seriesId: String(series._id), videos: stats.size, watchTime: watch.size > 0, note};
}

export async function syncAll(opts = {}) {
  const list = await Series.find({archived: {$ne: true}, 'youtubeAccount.tokens': {$exists: true, $ne: null}});
  const out = [];
  for (const s of list) { try { out.push(await syncSeries(s, opts)); } catch (e) { out.push({seriesId: String(s._id), error: e.message}); } }
  return out;
}

export {buildInsights} from '../../utils/insights.js';
import {buildInsights, retentionInsight, curveRows, viralRows} from '../../utils/insights.js';

// Data for the yt-viral and yt-retention skills, which used to skip (27 Dec 2026).
export async function skillDataFor(seriesId) {
  const rows = await insightRows(seriesId);
  const withCurve = rows.filter(r => curveRows(r.retentionCurve).length >= 8 && r.durationSec).sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt))[0];
  return {channelVideos: viralRows(rows), ...(withCurve ? {retentionRows: curveRows(withCurve.retentionCurve), retentionDuration: withCurve.durationSec} : {})};
}

const insightCache = new Map();
export async function insightRows(seriesId) {
  const snaps = await AnalyticsSnapshot.find({seriesId}).lean();
  if (!snaps.length) return [];
  // Only videos that still exist here and on YouTube (30 Dec 2026).
  const videos = await Video.find({_id: {$in: snaps.map(s => s.videoId)}, youtubeDeletedAt: null}).select('title storyId durationSec youtubeVideoId').lean();
  const stories = await Story.find({_id: {$in: videos.map(v => v.storyId).filter(Boolean)}}).select('hook title').lean();
  const vMap = new Map(videos.map(v => [String(v._id), v])), sMap = new Map(stories.map(s => [String(s._id), s]));
  return snaps.filter(s => vMap.has(String(s.videoId))).map(s => { const v = vMap.get(String(s.videoId)) || {}; const st = sMap.get(String(v.storyId)) || {}; return {videoId: String(s.videoId), youtubeVideoId: s.youtubeVideoId, title: v.title || st.title || '', hook: st.hook || '', durationSec: v.durationSec || 0, views: s.views, likes: s.likes, comments: s.comments, retentionPct: s.retentionPct, averageViewDurationSec: s.averageViewDurationSec, watchTimeAvailable: s.watchTimeAvailable, retentionCurve: s.retentionCurve || null, capturedAt: s.capturedAt}; });
}
export async function channelInsights(seriesId) {
  const key = String(seriesId); const c = insightCache.get(key);
  if (c && Date.now() - c.at < 3600000) return c.value;
  const rows = await insightRows(seriesId);
  const value = buildInsights(rows);
  // Where viewers stop watching, added to what the script writer is told (27 Dec 2026).
  const drop = retentionInsight(rows);
  if (drop.enough) { value.summary = [value.summary, drop.summary].filter(Boolean).join(' '); value.enough = true; value.dropOff = drop; }
  insightCache.set(key, {at: Date.now(), value});
  return value;
}

let timer = null;
export function startAnalyticsSync({everyMs = 6 * 3600000} = {}) {
  if (timer) return;
  const tick = () => syncAll().then(r => { const n = r.reduce((a, x) => a + (x.videos || 0), 0); if (n) console.log(`YouTube stats updated for ${n} video(s).`); }).catch(e => console.error('YouTube stats update failed:', e.message));
  setTimeout(tick, 120000).unref?.();
  timer = setInterval(tick, everyMs); timer.unref?.();
}
