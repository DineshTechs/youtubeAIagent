import {cleanFormats, FORMAT_KEYS} from './videoFormats.js';
// Stock video clips for fact videos (28 Dec 2026), the MoneyPrinterTurbo way: every scene
// gets a real video clip from Pexels or Pixabay found with a short English search phrase.
// Pure helpers (picking the best file from an API answer); the downloads are in
// services/media/stockVideo.js.

export const STOCK_SOURCES = ['pexels', 'pixabay'];
export const DEFAULT_FACT_SETTINGS = {
  sources: ['pexels', 'pixabay'],   // order to search in
  aiFallback: true,                  // no fitting clip → an AI picture for that scene
  minClipSeconds: 4,                 // shorter clips are skipped (a clip is looped if shorter than its scene)
  preferPortrait: true,              // vertical clips first; landscape clips are cropped
  aiOnly: false,                     // 28 Dec 2026: no stock search at all, AI pictures for every scene
  scriptCheck: 'fact',               // 'fact' = AI fact check (default) | 'simple' = MoneyPrinterTurbo way, no AI check
  formats: ['facts'],                // 30 Dec 2026: video formats that take turns (see videoFormats.js)
  photoFormats: ['history', 'facts'], // 31 Dec 2026: formats that use real Unsplash photos (AI pictures for the rest)
  ctas: {}                          // 31 Dec 2026: the channel's own ending line per format (empty = the format's default)
};
export function factSettingsOf(profile = {}) {
  const f = profile?.factVideo || {};
  const sources = (Array.isArray(f.sources) ? f.sources : DEFAULT_FACT_SETTINGS.sources).filter(s => STOCK_SOURCES.includes(s));
  return {
    sources: sources.length ? [...new Set(sources)] : DEFAULT_FACT_SETTINGS.sources,
    aiFallback: f.aiFallback !== false,
    minClipSeconds: Math.min(15, Math.max(1, Number(f.minClipSeconds) || DEFAULT_FACT_SETTINGS.minClipSeconds)),
    preferPortrait: f.preferPortrait !== false,
    aiOnly: f.aiOnly === true,
    scriptCheck: f.scriptCheck === 'simple' ? 'simple' : 'fact',
    formats: cleanFormats(f.formats),
    ctas: Object.fromEntries(Object.entries(f.ctas && typeof f.ctas === 'object' ? f.ctas : {}).filter(([k, v]) => FORMAT_KEYS.includes(k) && String(v || '').trim()).map(([k, v]) => [k, String(v).trim().slice(0, 160)])),
    photoFormats: Array.isArray(f.photoFormats) ? [...new Set(f.photoFormats.map(String).filter(k => FORMAT_KEYS.includes(k)))] : [...DEFAULT_FACT_SETTINGS.photoFormats]
  };
}
export const isFactStyle = () => true; // 30 Dec 2026: every video is fact-style

// A search phrase for stock sites: short, English, plain words.
export function cleanQuery(q) {
  return String(q || '').replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 5).join(' ').toLowerCase();
}
// Phrases to try, most specific first: the scene's own phrase, then shorter versions.
export function queryLadder(q) {
  const words = cleanQuery(q).split(' ').filter(Boolean);
  const out = [];
  for (let n = words.length; n >= 1; n--) { const s = words.slice(0, n).join(' '); if (s && !out.includes(s)) out.push(s); if (out.length >= 3) break; }
  return out;
}

// How well a file fits a 1080x1920 vertical video (lower is better).
function fitCost({width, height}, {preferPortrait}) {
  if (!width || !height) return 1e9;
  const portrait = height > width;
  const short = Math.min(width, height);
  let cost = Math.abs(short - 1080) / 1080;            // close to 1080 on the short side
  if (short < 540) cost += 5;                            // too small: looks bad when enlarged
  if (Math.max(width, height) > 2600) cost += 1;         // 4K: slow to download and process
  if (preferPortrait && !portrait) cost += 2;            // landscape is cropped hard
  return cost;
}

// Pexels /videos/search answer → candidates [{id, source, url, width, height, duration}].
export function pexelsCandidates(answer, {minSeconds = 4, preferPortrait = true} = {}) {
  const out = [];
  for (const v of answer?.videos || []) {
    if (Number(v.duration) < minSeconds) continue;
    const files = (v.video_files || []).filter(f => /mp4/i.test(f.file_type || 'video/mp4') && f.link && f.width && f.height);
    const best = files.sort((a, b) => fitCost(a, {preferPortrait}) - fitCost(b, {preferPortrait}))[0];
    if (best) out.push({id: `pexels:${v.id}`, source: 'pexels', url: best.link, width: best.width, height: best.height, duration: Number(v.duration), page: v.url || '', thumb: v.image || ''});
  }
  return out.sort((a, b) => fitCost(a, {preferPortrait}) - fitCost(b, {preferPortrait}));
}
// Pixabay /api/videos answer → candidates.
export function pixabayCandidates(answer, {minSeconds = 4, preferPortrait = true} = {}) {
  const out = [];
  for (const h of answer?.hits || []) {
    if (Number(h.duration) < minSeconds) continue;
    const files = Object.values(h.videos || {}).filter(f => f?.url && f.width && f.height);
    const best = files.sort((a, b) => fitCost(a, {preferPortrait}) - fitCost(b, {preferPortrait}))[0];
    if (best) out.push({id: `pixabay:${h.id}`, source: 'pixabay', url: best.url, width: best.width, height: best.height, duration: Number(h.duration), page: h.pageURL || '', thumb: h.videos?.tiny?.thumbnail || h.videos?.small?.thumbnail || h.videos?.medium?.thumbnail || ''});
  }
  return out.sort((a, b) => fitCost(a, {preferPortrait}) - fitCost(b, {preferPortrait}));
}
// The first candidate not used yet in this video.
export function pickClip(candidates, used = new Set()) {
  return candidates.find(c => !used.has(c.id)) || null;
}
