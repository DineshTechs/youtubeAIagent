// Story length (30 Dec 2026): duration presets and the word count a narrator speaks in
// that time. Hindi narration runs at about 125-145 words a minute; the speed is a setting.
export const DURATION_PRESETS = [30, 45, 60, 90, 120, 180];
export const DEFAULT_WPM = 135;
export const MIN_SECONDS = 15, MAX_SECONDS = 600;

export function clampSeconds(sec) {
  const n = Math.round(Number(sec));
  if (!Number.isFinite(n)) return 60;
  return Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, n));
}
export function clampWpm(wpm) {
  const n = Math.round(Number(wpm));
  if (!Number.isFinite(n)) return DEFAULT_WPM;
  return Math.min(200, Math.max(80, n));
}
// Target words, plus the range the checks accept (a story is never padded to hit a number:
// shorter is fine down to 80%; longer is allowed up to 110% of the time).
export function wordBudget(seconds, wpm = DEFAULT_WPM) {
  const s = clampSeconds(seconds), w = clampWpm(wpm);
  const target = Math.round(s * w / 60);
  return {seconds: s, wpm: w, target, min: Math.round(target * 0.8), max: Math.round(target * 1.1)};
}
// Words in a text (works for Devanagari: splits on spaces and punctuation, ignores marks).
export function countWords(text = '') {
  return String(text).replace(/[।॥.,!?;:"“”'‘’()\[\]—–-]/g, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
}
export const secondsFor = (words, wpm = DEFAULT_WPM) => Math.round(Number(words || 0) * 60 / clampWpm(wpm) * 10) / 10;
// About one scene every 6-8 seconds; 4 to 24 scenes.
export function sceneCountFor(seconds) {
  return Math.min(24, Math.max(4, Math.round(clampSeconds(seconds) / 7)));
}
