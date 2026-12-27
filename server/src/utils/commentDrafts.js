// Viewer comment replies (27 Dec 2026): pure helpers (no database, no network).
import {esc} from '../services/telegram/telegramFormat.js';

// Pure: new top-level comments from commentThreads items.
export function pickNewComments(items = [], {ownChannelId = null, known = new Set()} = {}) {
  const out = [];
  for (const it of items) {
    const top = it?.snippet?.topLevelComment; const s = top?.snippet;
    if (!top?.id || !s || known.has(top.id)) continue;
    const authorId = s.authorChannelId?.value || null;
    if (ownChannelId && authorId === ownChannelId) continue;
    const replied = (it.replies?.comments || []).some(c => ownChannelId && c?.snippet?.authorChannelId?.value === ownChannelId);
    if (replied) continue;
    const text = String(s.textOriginal || s.textDisplay || '').trim();
    if (!text) continue;
    out.push({commentId: top.id, author: s.authorDisplayName || 'Viewer', text: text.slice(0, 1500), likeCount: Number(s.likeCount || 0), publishedAt: s.publishedAt ? new Date(s.publishedAt) : null});
  }
  return out;
}

export function draftInstruction({channelName = '', niche = '', language = 'Hindi'} = {}) {
  return [
    `You reply to viewer comments for the YouTube channel "${channelName}" (${niche}; videos in ${language}).`,
    'For each comment in INPUT decide: "reply" (most comments), "ignore" (spam, self-promotion, links, abuse, or meaningless), or "escalate" (a serious complaint, legal or copyright claim, a factual correction, or someone who seems to be in distress or danger; these need the owner, not a cheerful reply).',
    'A reply: one or two short sentences, warm and respectful, in the same language and script the viewer used (Hindi → Hindi, Hinglish → Hinglish, English → English). Thank them or answer what they said, and where it fits ask one simple question back to keep the conversation going. Never add links, never promise anything, never invent facts, never argue. For "escalate", still write a careful, kind draft the owner can edit.',
    'Return ONLY JSON: {"items": [{"id": "<comment id>", "decision": "reply|ignore|escalate", "reason": "few words", "reply": "..."}]}.'
  ].join('\n');
}

// Pure: the AI's answer as {id → {decision, reply, reason}}.
export function cleanDrafts(answer, ids = []) {
  const list = Array.isArray(answer?.items) ? answer.items : Array.isArray(answer) ? answer : [];
  const out = new Map();
  for (const x of list) {
    const id = String(x?.id || ''); if (!ids.includes(id) || out.has(id)) continue;
    let decision = ['reply', 'ignore', 'escalate'].includes(x?.decision) ? x.decision : 'reply';
    const reply = String(x?.reply || '').replace(/\s+/g, ' ').replace(/https?:\/\/\S+/g, '').trim().slice(0, 400);
    if (decision === 'reply' && !reply) decision = 'escalate';
    out.set(id, {decision, reply, reason: String(x?.reason || '').slice(0, 120)});
  }
  return out;
}

export function commentButtons(id, {canPost = true} = {}) {
  return [[...(canPost ? [{text: '✅ Post reply', callback_data: `c:${id}:p`}] : []), {text: '✏️ Edit', callback_data: `c:${id}:e`}], [{text: '⏭ Skip', callback_data: `c:${id}:s`}]];
}
export function commentMessage(doc) {
  const flag = doc.decision === 'escalate' ? `⚠️ <b>Needs your attention</b>${doc.reason ? ` (${esc(doc.reason)})` : ''}\n` : '';
  return `${flag}<b>${esc(doc.author)}</b> on “${esc(String(doc.videoTitle || '').slice(0, 80))}”:\n${esc(String(doc.text).slice(0, 700))}\n\n✍️ Draft reply:\n${esc(doc.draft || '(none)')}`;
}
