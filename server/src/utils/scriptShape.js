// A quick, rule-based look at a written script before anything is made from it.
import {isCountdown} from './videoFormats.js';
// Catches what the AI quality check let through: a scene that is only a heading
// ("मुसीबत में दोस्त"), too few words to explain anything, far more than the time limit
// allows, or the same sentence twice.
const WORDS_PER_SECOND = {hindi: 2.3, english: 2.5};
export const THIN_SCENE_WORDS = 12;
const words = t => String(t || '').trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
const sentenceKey = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

// Spoken words that fit in a given number of seconds.
export function expectedWords(targetSeconds = 45, language = 'English') {
  const rate = /hindi|हिन्दी|हिंदी/i.test(String(language)) ? WORDS_PER_SECOND.hindi : WORDS_PER_SECOND.english;
  return Math.round(Number(targetSeconds || 45) * rate);
}

// The profile's video length is a MAXIMUM, not a target (23 Dec 2026): a script is as long
// as the idea needs. Only clearly too short (cannot explain anything: under ~30 s, or half
// the limit for short limits) or clearly too long (over the limit by 15%) is sent back.
// The app never shortens narration itself.
// 27 Dec 2026 (user: "use your intelligence to make the script better"): scripts used about
// 40 s of a 90 s limit and explained nothing. The limit is still a maximum, but a script now
// aims for 70-90% of it and one under 60% is expanded (the same story, with more explanation).
// The junk gate (far too short to be usable at all) is unchanged.
export const AIM_SHARE = {low: 0.7, high: 0.9, min: 0.6};
export function lengthLimits(maxSeconds = 45, language = 'English') {
  const max = Number(maxSeconds || 45);
  const maxWords = expectedWords(max, language);
  const minWords = expectedWords(max * AIM_SHARE.min, language);
  const floorWords = expectedWords(Math.min(30, max * 0.5), language);
  return {maxSeconds: max, maxWords, minWords, overWords: Math.round(maxWords * 1.15), junkWords: Math.round(floorWords * 0.5),
    aimSeconds: [Math.round(max * AIM_SHARE.low), Math.round(max * AIM_SHARE.high)], aimWords: [expectedWords(max * AIM_SHARE.low, language), expectedWords(max * AIM_SHARE.high, language)]};
}
// Said to every script AI instead of "a limit, not a target".
export function lengthAim(maxSeconds = 60, language = 'English') {
  const l = lengthLimits(maxSeconds, language);
  return `a limit, not a target to fill with padding: aim for about ${l.aimSeconds[0]}-${l.aimSeconds[1]} seconds (about ${l.aimWords[0]}-${l.aimWords[1]} spoken words) and use that room to explain why things happen, never to repeat`;
}

// Quiz videos (30 Dec 2026) have short question scenes and repeated countdown scenes by design.
export function scriptShape(story, {targetSeconds = 45, language = 'English', format = 'facts'} = {}) {
  const scenes = Array.isArray(story?.scenes) ? story.scenes : [];
  const quiz = format === 'quiz';
  const problems = [];
  if (!scenes.length) return {ok: false, words: 0, problems: ['no scenes']};
  const counts = scenes.map(s => words(s?.narration).length);
  const total = counts.reduce((a, b) => a + b, 0);
  const limits = lengthLimits(targetSeconds, language);
  const expected = limits.maxWords;
  if (total < limits.minWords) problems.push(`only ${total} spoken words, too short for a ${limits.maxSeconds}-second video: tell the same story more fully and explain why things happen (aim for about ${limits.aimWords[0]}-${limits.aimWords[1]} words, at least ${limits.minWords})`);
  if (total > limits.overWords) problems.push(`${total} spoken words is longer than the ${limits.maxSeconds}-second limit allows (about ${limits.maxWords} at most)`);
  if (!quiz) counts.forEach((n, i) => { if (n < 5 && i < scenes.length - 1) problems.push(`scene ${i + 1} has only ${n} word${n === 1 ? '' : 's'} (“${String(scenes[i]?.narration || '').trim().slice(0, 40)}”)`); });
  // Note-style scenes (26 Dec 2026): two or more middle scenes under 12 words (about 5 s)
  // read like notes, not narration. The opening hook and the last scene may be short.
  const thin = counts.map((n, i) => ({n, i})).filter(({n, i}) => i > 0 && i < scenes.length - 1 && n >= 5 && n < THIN_SCENE_WORDS);
  if (!quiz && thin.length >= 2) problems.push(`scenes ${thin.map(t => t.i + 1).join(', ')} read like short notes (${thin.map(t => t.n).join(', ')} words), not narration: tell each moment in one or two full spoken sentences that explain what happened, why it matters and how the person felt (about 18-25 words per scene), without going over the length limit`);
  const seen = new Map();
  scenes.forEach((s, i) => {
    for (const sentence of String(s?.narration || '').split(/(?<=[.!?।॥])\s+/u)) {
      const k = sentenceKey(sentence);
      if (k.length < 8 || isCountdown(sentence)) continue;
      // Only back-to-back repeats (same or next scene) are a problem; a line coming back
      // later, like the hook as the moral at the end, is allowed (user's rule, 27 Dec 2026).
      if (seen.has(k) && i - seen.get(k) <= 1) problems.push(seen.get(k) === i ? `the sentence “${sentence.trim().slice(0, 50)}” is said twice in scene ${i + 1}` : `the sentence “${sentence.trim().slice(0, 50)}” is said in scene ${seen.get(k) + 1} and again right after, in scene ${i + 1}`);
      else seen.set(k, i);
    }
  });
  return {ok: problems.length === 0, words: total, expected, problems};
}

// Junk gate, run after the one rewrite and before any pictures or narration are made.
// Stops only scripts that are clearly unusable, so a short but sensible script still goes on:
// about half of the "too short to explain" minimum, or one phrase said 3+ times where those
// repeats are over 10% of all the words (8 Dec 2026: "विद्या हार गया" four times in
// 71 words = 17%; a 189-word script saying "अपनी शक्ति और" four times = 6% goes on).
const norm = w => String(w).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
export function scriptJunk(story, {targetSeconds = 45, language = 'English', format = 'facts'} = {}) {
  const scenes = Array.isArray(story?.scenes) ? story.scenes : [];
  const all = scenes.filter(s => !isCountdown(s?.narration)).flatMap(s => words(s?.narration)).map(norm).filter(Boolean);
  const limits = lengthLimits(targetSeconds, language);
  const expected = limits.maxWords;
  const reasons = [];
  if (!scenes.length) reasons.push('the script has no scenes');
  else if (all.length < limits.junkWords) reasons.push(`only ${all.length} spoken words, far too few to explain anything`);
  const counts = new Map();
  for (let i = 0; i + 2 < all.length; i++) {
    const three = all.slice(i, i + 3);
    if (three.filter(w => w.length >= 3).length < 2) continue;   // skip filler like "के लिए है"
    const k = three.join(' ');
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const [phrase, times] = [...counts].sort((a, b) => b[1] - a[1])[0] || [];
  if (times >= 3 && (times * 3) / Math.max(1, all.length) > 0.1) reasons.push(`the phrase “${phrase}” is repeated ${times} times`);
  return {junk: reasons.length > 0, words: all.length, expected, reasons};
}
