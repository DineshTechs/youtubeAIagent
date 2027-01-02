import {FORMATS, cleanFormats, topicFormat, labelTopic} from './videoFormats.js';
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
export function cleanNewTopics(answer, {avoid = [], language = 'Hindi', max = REFILL_COUNT, formats = ['facts']} = {}) {
  const list2 = cleanFormats(formats);
  const list = Array.isArray(answer) ? answer : Array.isArray(answer?.topics) ? answer.topics : [];
  const hindi = /hindi|हिन्दी|हिंदी/i.test(language);
  const out = [];
  for (const raw of list) {
    const full = String(typeof raw === 'string' ? raw : raw?.topic || '').replace(/\s+/g, ' ').replace(/^\d+[.)]\s*/, '').trim();
    // With several formats a topic needs a label of one of them; the label is kept.
    const {format, topic: t} = topicFormat(full);
    if (list2.length > 1 && !(format && list2.includes(format))) continue;
    if (t.length < 15 || t.length > 220) continue;
    if (hindi && !/[\u0900-\u097F]/.test(t)) continue;
    if ([...avoid, ...out].some(a => tooSimilar(topicFormat(a).topic, t))) continue;
    out.push(list2.length > 1 ? labelTopic(format, t) : t);
    if (out.length >= max) break;
  }
  return out;
}

// 30 Dec 2026: the story topics were removed; topics are fact-style, one per video format.
// With more than one format, every topic starts with its format label ("[money] ...") and
// the formats take turns in the list, so the queue rotates them.
export function refillInstruction({language = 'Hindi', count = REFILL_COUNT, formats = ['facts']} = {}) {
  const list = cleanFormats(formats);
  const kinds = list.map(k => `"[${k}]" ${FORMATS[k].name} (${FORMATS[k].nameHi}): ${FORMATS[k].topic}`).join('\n');
  return [
    `You plan topics for a YouTube Shorts channel. Write ${count} NEW topics in ${language}.`,
    list.length > 1
      ? `The channel rotates these video formats. Start EVERY topic with its label in square brackets, and let the formats take turns in this order (${list.map(k => `[${k}]`).join(', ')}, then again):\n${kinds}`
      : `Every topic is for this video format: ${kinds.replace(/^"\[\w+\]" /, '')}`,
    'Each topic is ONE line, specific (not a vague theme), and true to the format. Every topic must fit the channel niche, premise and rules in INPUT and be different from every topic in "avoid"; cover a wide range of subjects.',
    'If "didWell" is given, write more topics like the ones that did well; avoid the kind in "didPoorly".',
    'Return ONLY JSON: {"topics": ["...", "..."]}.'
  ].join('\n');
}

// What a refill does to the queue: unused topics first, then the new ones; used ones go to history.
export function refilledQueue(series = {}, newTopics = []) {
  const queue = (series.topicIdeas || []).filter(Boolean);
  const cursor = Math.min(Number(series.topicCursor || 0), queue.length);
  return {topicIdeas: [...queue.slice(cursor), ...newTopics], topicCursor: 0, used: queue.slice(0, cursor)};
}

// First topic from the cursor on whose format the channel makes (unlabelled topics always fit).
export function queuePick(queue,cursor,formats){
  const n=queue.length;if(!n)return null;
  for(let k=0;k<n;k++){const i=(cursor+k)%n;const f=topicFormat(queue[i]).format;if(!f||formats.includes(f))return {topic:queue[i],cursor:i,passedOver:k};}
  return null;
}

// Remove queue topics whose [label] names a format the channel no longer makes; keep the cursor on the same next topic.
export function dropOffFormatTopics(ideas, cursor, formats) {
  const q = (Array.isArray(ideas) ? ideas : []).filter(Boolean); let c = Math.min(Number(cursor || 0), q.length);
  const keep = [];
  q.forEach((t, i) => { const f = topicFormat(t).format; if (!f || formats.includes(f)) keep.push(t); else if (i < c) c--; });
  return {topicIdeas: keep, topicCursor: keep.length ? c % keep.length : 0};
}
