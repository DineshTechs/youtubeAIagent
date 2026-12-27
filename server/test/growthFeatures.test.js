// 27 Dec 2026: topic queue refill, learning from the channel, daily report, comment replies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {remainingTopics, needsRefill, cleanNewTopics, refilledQueue, refillInstruction, tooSimilar, REFILL_WHEN_LEFT} from '../src/utils/topicQueue.js';
import {curveRows, retentionInsight, viralRows} from '../src/utils/insights.js';
import {localNow, reportDue, formatDailyReport, parseTimeInput, normalizeReportTime, timeLabel} from '../src/utils/dailyReport.js';
import {publicSettings} from '../src/services/telegram/telegramFormat.js';
import {pickNewComments, cleanDrafts, commentButtons, commentMessage, draftInstruction} from '../src/utils/commentDrafts.js';
import {EVENTS, shouldSend} from '../src/services/telegram/telegramFormat.js';
import {createBot, COMMANDS} from '../src/services/telegram/botCommands.js';

const Q = n => Array.from({length: n}, (_, i) => `सच्चाई नंबर ${i + 1} — कहानी में व्यक्ति ${i + 1} के साथ क्या होता है`);

// ---- 5. Topic queue refill ----
test('the queue refills when fewer than 5 unused topics are left, never for a profile without a queue', () => {
  assert.equal(remainingTopics({topicIdeas: Q(20), topicCursor: 17}).length, 3);
  assert.equal(needsRefill({topicIdeas: Q(20), topicCursor: 17}), true);
  assert.equal(needsRefill({topicIdeas: Q(20), topicCursor: 10}), false);
  assert.equal(needsRefill({topicIdeas: [], topicCursor: 0}), false, 'a profile that never used a queue is not given one');
  assert.equal(needsRefill({topicIdeas: [], topicHistory: ['x'], topicCursor: 0}), true, 'an emptied queue is refilled');
  assert.equal(needsRefill({topicIdeas: Q(20), topicCursor: 19}, {source: 'trending'}), false);
  assert.equal(REFILL_WHEN_LEFT, 5);
});

test('new topics: in the channel script, sensible length, nothing that repeats a used or queued topic', () => {
  const used = 'मुसीबत में ही पता चलता है कौन अपना है — अस्पताल में भर्ती पिता के पास कौन आया';
  const answer = {topics: [
    'मुसीबत में ही पता चलता है कौन अपना है — अस्पताल में पिता के पास कौन आया और कौन नहीं',   // same as used
    'पैसा उधार देना रिश्ता खोना है — दोस्त को दिए पचास हज़ार और टूटी दोस्ती की कहानी',
    'Money lost friend — English line in a Hindi channel',
    'छोटा',
    'पैसा उधार देना रिश्ता खोना है — दोस्त को दिए पचास हज़ार और टूटी दोस्ती',             // repeats the line above
    '1. इज़्ज़त कमाई जाती है, माँगी नहीं जाती — नए मैनेजर ने पहले दिन क्या किया'
  ]};
  const out = cleanNewTopics(answer, {avoid: [used], language: 'Hindi'});
  assert.deepEqual(out, ['पैसा उधार देना रिश्ता खोना है — दोस्त को दिए पचास हज़ार और टूटी दोस्ती की कहानी', 'इज़्ज़त कमाई जाती है, माँगी नहीं जाती — नए मैनेजर ने पहले दिन क्या किया']);
  assert.equal(tooSimilar('a b c d', 'x y z w'), false);
  assert.match(refillInstruction({language: 'Hindi', count: 15}), /Write 15 NEW story topics in Hindi[\s\S]*didWell/);
});

test('a refill keeps the unused topics first, adds the new ones, and moves used ones to history', () => {
  const r = refilledQueue({topicIdeas: ['a', 'b', 'c', 'd'], topicCursor: 3}, ['n1', 'n2']);
  assert.deepEqual(r, {topicIdeas: ['d', 'n1', 'n2'], topicCursor: 0, used: ['a', 'b', 'c']});
});

// ---- 6. Learning from the channel ----
const curve = (dropAt = 0.3) => Array.from({length: 20}, (_, i) => { const x = (i + 1) / 20; return [x, x < 0.1 ? 0.85 : x < dropAt ? 0.7 : 0.4]; });
test('viewer drop-off curves become rows for the retention skill and one plain sentence for the script writer', () => {
  const rows = curveRows(curve());
  assert.equal(rows.length, 20);
  assert.deepEqual(rows[0], {position: 5, retention: 85});
  const ins = retentionInsight([{durationSec: 60, retentionCurve: curve(0.3)}, {durationSec: 60, retentionCurve: curve(0.3)}]);
  assert.equal(ins.enough, true);
  assert.match(ins.summary, /biggest drop usually comes around 1[5-9] s, so put a surprise or a new question just before that point/);
  assert.equal(retentionInsight([{durationSec: 60, retentionCurve: [[0.5, 0.5]]}]).enough, false, 'too few points');
  assert.deepEqual(viralRows([{youtubeVideoId: 'abc', title: 'T', views: 120}]), [{channel: 'mine', title: 'T', views: 120, url: 'https://youtu.be/abc'}]);
});

// ---- 7. Daily report ----
test('the daily report is due once a day after its time (default 8:00 PM) in the profile time zone', () => {
  const at = iso => new Date(iso);
  assert.deepEqual(localNow('Asia/Kolkata', at('2026-12-27T03:00:00Z')), {day: '2026-12-27', time: '08:30'});
  // default 20:00 IST = 14:30 UTC
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-26', now: at('2026-12-27T14:00:00Z')}), null, '19:30 is too early');
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-26', now: at('2026-12-27T14:31:00Z')}), '2026-12-27');
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-27', now: at('2026-12-27T16:00:00Z')}), null, 'already sent today');
  // a chosen time
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-26', now: at('2026-12-27T03:31:00Z'), at: '09:00'}), '2026-12-27');
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-26', now: at('2026-12-27T03:31:00Z'), at: 'nonsense'}), null, 'bad time falls back to 20:00');
});

test('a report sent earlier today than the report time does not block it', () => {
  const at = iso => new Date(iso);
  // Sent at 12:16 IST (old 09:00 default), report time now 20:00 → due at 20:00, once.
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-27', sentAt: '2026-12-27T06:46:56Z', now: at('2026-12-27T14:35:00Z'), at: '20:00'}), '2026-12-27');
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-27', sentAt: '2026-12-27T06:46:56Z', now: at('2026-12-27T14:00:00Z'), at: '20:00'}), null, 'not before 20:00');
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-27', lastTime: '20:05', now: at('2026-12-27T15:00:00Z'), at: '20:00'}), null, 'already sent at 20:05');
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-27', lastTime: '20:05', now: at('2026-12-27T16:00:00Z'), at: '21:00'}), '2026-12-27', 'moved later after sending: sent again at the new time');
  assert.equal(reportDue({timezone: 'Asia/Kolkata', lastDay: '2026-12-27', now: at('2026-12-27T16:00:00Z'), at: '20:00'}), null, 'no send time known: once a day');
});

test('report time typed in Telegram or saved from the dashboard', () => {
  for (const [typed, want] of [['8 pm', '20:00'], ['8:30pm', '20:30'], ['8.30 PM', '20:30'], ['20:30', '20:30'], ['12 am', '00:00'], ['12 pm', '12:00'], ['7:05 am', '07:05']]) assert.equal(parseTimeInput(typed), want, typed);
  for (const bad of ['8', '25:00', '13 pm', 'evening', '']) assert.equal(parseTimeInput(bad), null, bad);
  assert.equal(normalizeReportTime('9:00'), '09:00');
  assert.equal(timeLabel('20:00'), '8:00 PM');
  assert.equal(publicSettings({}).reportTime, '20:00');
  assert.equal(publicSettings({reportTime: '07:30'}).reportTime, '07:30');
  assert.ok(COMMANDS.some(c => c.command === 'reporttime'));
});

test('the report says what happened, with changes since yesterday', () => {
  const html = formatDailyReport({profileName: 'Kalyug', made: 2, failed: [{when: '27 Dec, 12:30 pm', why: 'Script QA failed: <x>'}], uploaded: ['रवि की कहानी'], pending: 1, views: 1500, viewsBefore: 1200, subs: 210, subsBefore: 205,
    tokens: [{provider: 'Groq', input: 20000, output: 8000, thinking: 900, calls: 14}], testTokens: {input: 3000, output: 900, calls: 2}, topicsLeft: 4, nextSlots: ['28 Dec, 12:30 pm'], comments: {pending: 3, posted: 5}});
  for (const re of [/Daily report · Kalyug/, /Videos made: <b>2<\/b> · ❌ failed: <b>1<\/b>/, /Script QA failed: &lt;x&gt;/, /Uploaded \/ scheduled: <b>1<\/b>/, /Waiting for your approval: <b>1<\/b> \(send \/pending\)/,
    /Views on your videos: <b>1,500<\/b> \(\+300 since yesterday\)/, /Subscribers: <b>210<\/b> \(\+5 since yesterday\)/, /AI use: <b>20,000<\/b> tokens in \/ <b>8,000<\/b> out over 14 calls/, /Groq: 20,000 in \/ 8,000 out \(\+900 thinking\)/,
    /Test AI tab: 3,000 in/, /Comment replies: 5 posted · 3 waiting for you/, /Topics left in the queue: <b>4<\/b> \(refilling automatically\)/, /Next Autopilot videos: 28 Dec, 12:30 pm/]) assert.match(html, re);
});

test('new Telegram switches: daily report, topic refill and comments, on by default', () => {
  for (const id of ['dailyReport', 'topics', 'comments']) {
    assert.ok(EVENTS.some(e => e.id === id), id);
    assert.equal(shouldSend({enabled: true, chats: [{chatId: '1'}]}, id), true);
    assert.equal(shouldSend({enabled: true, chats: [{chatId: '1'}], events: {[id]: false}}, id), false);
  }
});

// ---- 8. Comment replies ----
const thread = (id, text, {author = 'UCviewer', ownerReplied = false} = {}) => ({snippet: {topLevelComment: {id, snippet: {textOriginal: text, authorDisplayName: 'Asha', authorChannelId: {value: author}, likeCount: 2, publishedAt: '2026-12-27T05:00:00Z'}}}, replies: ownerReplied ? {comments: [{snippet: {authorChannelId: {value: 'UCme'}}}]} : undefined});
test('only new comments from viewers that you have not answered are picked', () => {
  const items = [thread('c1', 'बहुत सही बात कही'), thread('c2', 'my own comment', {author: 'UCme'}), thread('c3', 'already answered', {ownerReplied: true}), thread('c4', 'seen before'), thread('c5', '   ')];
  const out = pickNewComments(items, {ownChannelId: 'UCme', known: new Set(['c4'])});
  assert.deepEqual(out.map(c => c.commentId), ['c1']);
  assert.equal(out[0].author, 'Asha');
});

test('drafts: links removed, empty replies become "needs your attention", unknown ids dropped', () => {
  const d = cleanDrafts({items: [
    {id: 'c1', decision: 'reply', reply: 'धन्यवाद! आपने ऐसा कभी देखा है? https://spam.example'},
    {id: 'c2', decision: 'reply', reply: ''},
    {id: 'c3', decision: 'ignore', reply: ''},
    {id: 'zz', decision: 'reply', reply: 'x'}
  ]}, ['c1', 'c2', 'c3']);
  assert.equal(d.get('c1').reply, 'धन्यवाद! आपने ऐसा कभी देखा है?');
  assert.equal(d.get('c2').decision, 'escalate');
  assert.equal(d.get('c3').decision, 'ignore');
  assert.equal(d.has('zz'), false);
  assert.match(draftInstruction({channelName: 'Kalyug', language: 'Hindi'}), /same language and script the viewer used[\s\S]*Never add links, never promise anything/);
  assert.deepEqual(commentButtons('id1').flat().map(b => b.callback_data), ['c:id1:p', 'c:id1:e', 'c:id1:s']);
  assert.deepEqual(commentButtons('id1', {canPost: false}).flat().map(b => b.callback_data), ['c:id1:e', 'c:id1:s']);
  assert.match(commentMessage({author: 'Asha', videoTitle: 'रवि', text: 'बहुत सही', draft: 'धन्यवाद', decision: 'escalate', reason: 'complaint'}), /⚠️ <b>Needs your attention<\/b> \(complaint\)[\s\S]*Draft reply:\nधन्यवाद/);
});

function harness() {
  const sent = [], calls = [];
  const comments = {k1: {_id: 'k1', seriesId: 'p1', status: 'PENDING', author: 'Asha', text: 'बहुत सही बात', draft: 'धन्यवाद!'}, x1: {_id: 'x1', seriesId: 'p9', status: 'PENDING', author: 'X', text: 't'}};
  const api = async (method, path, body) => {
    calls.push({method, path, body});
    if (method === 'GET' && path.startsWith('/comments/item/')) { const d = comments[path.split('/')[3]]; if (!d) throw new Error('Comment not found.'); return d; }
    if (method === 'POST' && /\/comments\/.+\/post$/.test(path)) return {ok: true, text: comments[path.split('/')[2]].draft};
    if (method === 'POST' && /\/comments\/.+\/draft$/.test(path)) { comments[path.split('/')[2]].draft = body.text; return comments[path.split('/')[2]]; }
    if (method === 'GET' && path === '/reports/p1/daily') return {html: '📊 <b>Daily report · Kalyug</b>'};
    return {ok: true};
  };
  const tg = {send: async (chatId, text, markup) => { sent.push({text, markup}); return {message_id: sent.length}; }, edit: async () => {}, answer: async () => {}};
  const bot = createBot({tg, api, scope: c => (String(c) === '100' ? [{id: 'p1', name: 'Kalyug'}] : [])});
  const press = data => bot.handleUpdate({update_id: 2, callback_query: {id: 'cb', data, message: {chat: {id: 100}, message_id: 7}}});
  const msg = text => bot.handleUpdate({update_id: 1, message: {chat: {id: 100}, text, date: Math.floor(Date.now() / 1000)}});
  return {sent, calls, press, msg, last: () => sent.at(-1)};
}

test('Telegram: post the draft, edit it first, or skip; other profiles are refused', async () => {
  const h = harness();
  await h.press('c:k1:e');
  assert.match(h.last().text, /Send your reply to <b>Asha<\/b>/);
  await h.msg('बहुत धन्यवाद, आपकी बात सही है!');
  assert.deepEqual(h.calls.find(c => c.path === '/comments/k1/draft').body, {text: 'बहुत धन्यवाद, आपकी बात सही है!'});
  assert.match(h.last().text, /Post this reply\?/);
  await h.press(h.last().markup.inline_keyboard[0][0].callback_data);
  assert.ok(h.calls.some(c => c.method === 'POST' && c.path === '/comments/k1/post'));
  assert.match(h.last().text, /Reply posted to <b>Asha<\/b>/);
  await h.press('c:k1:s');
  assert.ok(h.calls.some(c => c.path === '/comments/k1/skip'));
  const n = h.calls.length;
  await h.press('c:x1:p');
  assert.match(h.last().text, /does not control that profile/);
  assert.equal(h.calls.slice(n).some(c => c.method === 'POST'), false);
});

test('/report sends the daily report now', async () => {
  const h = harness();
  await h.msg('/report');
  assert.match(h.last().text, /Daily report · Kalyug/);
  assert.ok(COMMANDS.some(c => c.command === 'report'));
});
