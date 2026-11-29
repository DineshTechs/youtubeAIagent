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

