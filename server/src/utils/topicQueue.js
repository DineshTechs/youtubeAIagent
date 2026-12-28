// Topic queue refill (27 Dec 2026): pure helpers (no database, no AI).
// The queue used to loop back to topic 1 after the last one, so stories would repeat.
// Now, when few unused topics are left, the AI writes new ones like the best performers.
export const REFILL_WHEN_LEFT = 5;
export const REFILL_COUNT = 15;
export const HISTORY_KEEP = 300;

export const topicKey = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const wordsOf = t => new Set(topicKey(t).split(' ').filter(w => w.length > 2));

// Topics not yet made, from the cursor on.
export function remainingTopics(series = {}) {
  const queue = (series.topicIdeas || []).filter(Boolean);
  const cursor = Number(series.topicCursor || 0);
  return cursor >= queue.length ? [] : queue.slice(cursor);
}
export function needsRefill(series = {}, {source, facts = false} = {}) {
  if (source === 'trending') return false;
  // A profile that never used a queue is not given one (a fact-video profile gets its first one, 28 Dec 2026).
  if (!facts && !(series.topicIdeas || []).filter(Boolean).length && !(series.topicHistory || []).length) return false;
  return remainingTopics(series).length < REFILL_WHEN_LEFT;
}

// Too close to an existing topic: same words for the most part.
export function tooSimilar(a, b) {
  const x = wordsOf(a), y = wordsOf(b);
  if (!x.size || !y.size) return topicKey(a) === topicKey(b);
  let shared = 0; for (const w of x) if (y.has(w)) shared++;
  return topicKey(a) === topicKey(b) || shared / Math.min(x.size, y.size) >= 0.7;
}

// Clean the AI's answer: strings of a sensible length, in the channel's script, nothing that
// repeats a used, queued or recent topic (or each other).
export function cleanNewTopics(answer, {avoid = [], language = 'Hindi', max = REFILL_COUNT} = {}) {
  const list = Array.isArray(answer) ? answer : Array.isArray(answer?.topics) ? answer.topics : [];
  const hindi = /hindi|हिन्दी|हिंदी/i.test(language);
  const out = [];
  for (const raw of list) {
    const t = String(typeof raw === 'string' ? raw : raw?.topic || '').replace(/\s+/g, ' ').replace(/^\d+[.)]\s*/, '').trim();
    if (t.length < 15 || t.length > 220) continue;
    if (hindi && !/[\u0900-\u097F]/.test(t)) continue;
    if ([...avoid, ...out].some(a => tooSimilar(a, t))) continue;
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

export function refillInstruction({language = 'Hindi', count = REFILL_COUNT, facts = false} = {}) {
  // Fact videos (28 Dec 2026): one fact topic per line, not story-shaped.
  if (facts) return [
    `You plan topics for a YouTube Shorts fact channel. Write ${count} NEW topics in ${language}.`,
    'Each topic is ONE line: a specific, surprising subject that has 4-6 true, well-established amazing facts (for example a creature, a natural wonder, the human body, space, inventions), said as a curious question or a short title.',
    'Every topic must fit the channel niche, premise and rules in INPUT and be different from every topic in "avoid"; cover a wide range of subjects.',
    'If "didWell" is given, write more topics like the ones that did well; avoid the kind in "didPoorly".',
    'Return ONLY JSON: {"topics": ["...", "..."]}.'
  ].join('\n');
  return [
    `You plan topics for a YouTube Shorts channel. Write ${count} NEW story topics in ${language}.`,
    'Each topic is ONE line in the same shape as the examples: the harsh truth or lesson, then " — ", then who and what happens (a concrete everyday situation with a person, a moment and a turning point). Example shape: "मुसीबत में ही पता चलता है कौन अपना है — अस्पताल में भर्ती पिता के पास कौन आया और कौन नहीं".',
    'Every topic must fit the channel niche, premise and rules in INPUT, be different from every topic in "avoid" (no same lesson told with new words), and cover a range of life areas (family, money, friends, work, love, self-respect, health, ageing).',
    'If "didWell" is given, write more topics with the kind of truths and situations that did well; avoid the kind in "didPoorly".',
    'Return ONLY JSON: {"topics": ["...", "..."]}.'
  ].join('\n');
}

// What a refill does to the queue: unused topics first, then the new ones; used ones go to history.
export function refilledQueue(series = {}, newTopics = []) {
  const queue = (series.topicIdeas || []).filter(Boolean);
  const cursor = Math.min(Number(series.topicCursor || 0), queue.length);
  return {topicIdeas: [...queue.slice(cursor), ...newTopics], topicCursor: 0, used: queue.slice(0, cursor)};
}
