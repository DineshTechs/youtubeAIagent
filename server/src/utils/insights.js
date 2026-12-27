// Turns per-video YouTube stats into a short note for the script writer.
const MIN_VIDEOS = 4;          // fewer than this is guesswork, not a pattern
const MIN_VIEWS = 20;

// Pure: rows = [{title, hook, durationSec, views, retentionPct, averageViewDurationSec, watchTimeAvailable}]
export function buildInsights(rows = []) {
  const usable = rows.filter(r => r && r.views >= MIN_VIEWS);
  if (usable.length < MIN_VIDEOS) return {enough: false, summary: '', best: [], worst: [], usable: usable.length, needed: MIN_VIDEOS};
  const byWatch = usable.every(r => r.watchTimeAvailable);
  const metric = r => byWatch ? r.retentionPct : r.views;
  const sorted = [...usable].sort((a, b) => metric(b) - metric(a));
  const n = Math.min(3, Math.floor(sorted.length / 2));
  const best = sorted.slice(0, n), worst = sorted.slice(-n).reverse();
  const fmt = r => `"${String(r.hook || r.title || '').slice(0, 90)}" (${byWatch ? `${Math.round(r.retentionPct)}% watched` : `${r.views} views`}${r.durationSec ? `, ${Math.round(r.durationSec)} s` : ''})`;
  const avgLen = list => list.filter(r => r.durationSec).reduce((a, r, _, l) => a + r.durationSec / l.length, 0);
  const bestLen = Math.round(avgLen(best)), worstLen = Math.round(avgLen(worst));
  const parts = [`Openings that ${byWatch ? 'kept viewers watching longest' : 'got the most views'}: ${best.map(fmt).join('; ')}.`, `Weakest: ${worst.map(fmt).join('; ')}.`];
  if (bestLen && worstLen && Math.abs(bestLen - worstLen) >= 8) parts.push(`The better videos were about ${bestLen} s long (weaker ones ~${worstLen} s).`);
  return {enough: true, byWatch, summary: parts.join(' '), best, worst, usable: usable.length, needed: MIN_VIDEOS, bestLength: bestLen || null};
}


// ---- Where viewers stop watching (27 Dec 2026) ------------------------------------
// curve = [[elapsedRatio 0-1, audienceWatchRatio]] from YouTube Analytics (per video).
// Turns the recent videos' curves into rows for the yt-retention skill and one plain
// sentence for the script writer.
import {retention} from '../services/youtubeSkills/localTools.js';
export const MIN_CURVE_POINTS = 8;
export function curveRows(curve = []) {
  return (curve || []).filter(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
    .map(([x, y]) => ({position: Math.round(Number(x) * 1000) / 10, retention: Math.round(Number(y) * 1000) / 10}));
}
export function retentionInsight(rows = []) {
  const withCurves = rows.filter(r => curveRows(r.retentionCurve).length >= MIN_CURVE_POINTS && r.durationSec);
  if (!withCurves.length) return {enough: false, summary: '', videos: 0};
  const found = withCurves.slice(0, 5).map(r => ({r, out: retention(curveRows(r.retentionCurve), r.durationSec)})).filter(x => !x.out.error);
  if (!found.length) return {enough: false, summary: '', videos: 0};
  const leaks = found.map(x => x.out.hookLeak).filter(Number.isFinite);
  const avgLeak = leaks.length ? Math.round(leaks.reduce((a, b) => a + b, 0) / leaks.length) : null;
  const drops = found.flatMap(x => (x.out.cliffs || []).slice(0, 1).map(c => c.atSeconds).filter(Number.isFinite));
  const parts = [];
  if (avgLeak != null && avgLeak >= 10) parts.push(`In recent videos about ${avgLeak}% of viewers leave during the hook, so the first 3 seconds must be sharper.`);
  if (drops.length) {
    const s = drops.sort((a, b) => a - b), mid = s[Math.floor(s.length / 2)];
    parts.push(`The biggest drop usually comes around ${Math.round(mid)} s, so put a surprise or a new question just before that point.`);
  }
  return {enough: parts.length > 0, summary: parts.join(' '), videos: found.length, hookLeak: avgLeak, dropAtSec: drops.length ? Math.round(drops.sort((a, b) => a - b)[Math.floor(drops.length / 2)]) : null};
}
// Rows for the yt-viral skill (your own videos; an outlier is 1.5x your median views).
export function viralRows(rows = []) {
  return rows.filter(r => r.youtubeVideoId).map(r => ({channel: 'mine', title: r.title || r.hook || '', views: Number(r.views) || 0, url: `https://youtu.be/${r.youtubeVideoId}`}));
}
