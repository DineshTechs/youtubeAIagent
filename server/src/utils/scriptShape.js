// A quick, rule-based look at a written script before anything is made from it.
// Catches what the AI quality check let through: a scene that is only a heading
// ("मुसीबत में दोस्त"), far too few words for the video length, or the same sentence twice.
const WORDS_PER_SECOND = {hindi: 2.3, english: 2.5};
const words = t => String(t || '').trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
const sentenceKey = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

// Spoken words a script needs for a given length (used by the prompt and by the check below).
export function expectedWords(targetSeconds = 45, language = 'English') {
  const rate = /hindi|हिन्दी|हिंदी/i.test(String(language)) ? WORDS_PER_SECOND.hindi : WORDS_PER_SECOND.english;
  return Math.round(Number(targetSeconds || 45) * rate);
}

export function scriptShape(story, {targetSeconds = 45, language = 'English'} = {}) {
  const scenes = Array.isArray(story?.scenes) ? story.scenes : [];
  const problems = [];
  if (!scenes.length) return {ok: false, words: 0, problems: ['no scenes']};
  const counts = scenes.map(s => words(s?.narration).length);
  const total = counts.reduce((a, b) => a + b, 0);
  const expected = expectedWords(targetSeconds, language);
  if (total < expected * 0.7) problems.push(`only ${total} spoken words for a ${targetSeconds}-second video (about ${expected} needed)`);
  counts.forEach((n, i) => { if (n < 5 && i < scenes.length - 1) problems.push(`scene ${i + 1} has only ${n} word${n === 1 ? '' : 's'} (“${String(scenes[i]?.narration || '').trim().slice(0, 40)}”)`); });
  const seen = new Map();
  scenes.forEach((s, i) => {
    for (const sentence of String(s?.narration || '').split(/(?<=[.!?।॥])\s+/u)) {
      const k = sentenceKey(sentence);
      if (k.length < 8) continue;
      if (seen.has(k) && seen.get(k) !== i) problems.push(`the sentence “${sentence.trim().slice(0, 50)}” appears in scenes ${seen.get(k) + 1} and ${i + 1}`);
      else seen.set(k, i);
    }
  });
  return {ok: problems.length === 0, words: total, expected, problems};
}
