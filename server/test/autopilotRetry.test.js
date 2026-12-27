// 27 Dec 2026: "🔁 Try again" from Telegram for an Autopilot video that could not be made.
import test from 'node:test';
import assert from 'node:assert/strict';
import {retryPlan, failedSlotButtons, retryableRuns} from '../src/services/autopilot/autopilotRules.js';
import {createBot, COMMANDS} from '../src/services/telegram/botCommands.js';
import {mentionsHookRepeat} from '../src/utils/openingRetention.js';

test('what a retry does: continue a failed video, or make a new one when the script failed', () => {
  assert.deepEqual(retryPlan({status: 'FAILED'}, null), {ok: true, how: 'new'});
  assert.deepEqual(retryPlan({status: 'FAILED', videoId: 'v1'}, {status: 'FAILED'}), {ok: true, how: 'continue'});
  assert.deepEqual(retryPlan({status: 'FAILED', videoId: 'v1'}, {status: 'CANCELLED'}), {ok: true, how: 'continue'});
  assert.match(retryPlan({status: 'GENERATING'}).why, /generating, not failed/);
  assert.match(retryPlan({status: 'FAILED', videoId: 'v1'}, {status: 'AWAITING_APPROVAL'}).why, /awaiting approval; open the video instead/);
  assert.equal(retryPlan(null).ok, false);
});

test('a failed slot message gets "Try again" (and the video when there is one)', () => {
  assert.deepEqual(failedSlotButtons('r1'), [[{text: '🔁 Try again', callback_data: 'y:r1'}]]);
  assert.deepEqual(failedSlotButtons('r1', 'v1')[1], [{text: '🎞 Open video', callback_data: 'o:v1'}]);
});

test('/retry lists failed slots of the last two days, newest first', () => {
  const now = new Date('2026-12-27T06:00:00Z');
  const runs = [
    {_id: 'a', status: 'FAILED', slotAt: '2026-12-26T07:00:00Z'},
    {_id: 'b', status: 'FAILED', slotAt: '2026-12-27T07:00:00Z'},
    {_id: 'c', status: 'SKIPPED', slotAt: '2026-12-26T14:00:00Z'},
    {_id: 'd', status: 'FAILED', slotAt: '2026-12-24T07:00:00Z'}
  ];
  assert.deepEqual(retryableRuns(runs, now).map(r => r._id), ['b', 'a']);
});

test('"Repetition in opening hook" counts as a repeated hook (it did not match "repeat")', () => {
  assert.equal(mentionsHookRepeat(['f) Repetition in opening hook']), true);
  assert.equal(mentionsHookRepeat(['Core truth not stated as a single plain sentence', 'Truth repeated in multiple scenes']), false);
});

function harness() {
  const sent = [], calls = [];
  const runs = {
    f1: {_id: 'f1', seriesId: 'p1', status: 'FAILED', error: 'Generation failed after 2 attempts: Script QA failed: f) Repetition in opening hook', slotAt: new Date(Date.now() - 3600e3).toISOString()},
    g1: {_id: 'g1', seriesId: 'p1', status: 'GENERATING', slotAt: new Date().toISOString()},
    x1: {_id: 'x1', seriesId: 'p9', status: 'FAILED', slotAt: new Date().toISOString()}
  };
  const api = async (method, path, body) => {
    calls.push({method, path, body});
    if (method === 'GET' && path.startsWith('/autopilot/runs/')) { const r = runs[path.split('/')[3]]; if (!r) throw new Error('Autopilot slot not found.'); return r; }
    if (method === 'GET' && path === '/autopilot/p1') return {settings: {timezone: 'Asia/Kolkata'}, runs: Object.values(runs).filter(r => r.seriesId === 'p1')};
    if (method === 'POST' && /\/autopilot\/runs\/.+\/retry$/.test(path)) return {ok: true, how: 'new', jobId: 'j9'};
    return {ok: true};
  };
  const tg = {send: async (chatId, text, markup) => { sent.push({chatId, text, markup}); return {message_id: sent.length}; }, edit: async () => {}, answer: async () => {}};
  const bot = createBot({tg, api, scope: c => (String(c) === '100' ? [{id: 'p1', name: 'Kalyug'}] : [])});
  const press = data => bot.handleUpdate({update_id: 2, callback_query: {id: 'cb', data, message: {chat: {id: 100}, message_id: 7}}});
  const msg = text => bot.handleUpdate({update_id: 1, message: {chat: {id: 100}, text, date: Math.floor(Date.now() / 1000)}});
  const last = () => sent.at(-1);
  return {sent, calls, press, msg, last};
}

test('"Try again" asks first, then retries that slot', async () => {
  const h = harness();
  await h.press('y:f1');
  assert.match(h.last().text, /Try this Autopilot video again\?[\s\S]*Repetition in opening hook[\s\S]*A new script is written/);
  assert.equal(h.calls.some(c => c.method === 'POST'), false, 'nothing starts before you confirm');
  await h.press(h.last().markup.inline_keyboard[0][0].callback_data);
  assert.ok(h.calls.some(c => c.method === 'POST' && c.path === '/autopilot/runs/f1/retry'));
  assert.match(h.last().text, /Making the video again/);
});

test('a slot that is not failed, or of another chat, is not retried', async () => {
  const h = harness();
  await h.press('Y:g1');
  assert.match(h.last().text, /already generating/);
  await h.press('Y:x1');
  assert.match(h.last().text, /does not control that profile/);
  assert.equal(h.calls.some(c => c.method === 'POST'), false);
});

test('/retry lists the failed slots with a button each', async () => {
  const h = harness();
  await h.msg('/retry');
  assert.match(h.last().text, /Failed Autopilot videos[\s\S]*Repetition in opening hook[\s\S]*Tap one to try it again/);
  assert.deepEqual(h.last().markup.inline_keyboard.map(r => r[0].callback_data), ['y:f1']);
  assert.ok(COMMANDS.some(c => c.command === 'retry'));
});
