import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {signInit} from './helpers/telegramInit.js';

const TOKEN = '123456789:AAEexampleBotTokenForTestsOnly_abcdef';
const OTHER = '987654321:AAEanotherBotTokenForTestsOnly_zyxwvu';
const MINE = 'a'.repeat(24), THEIRS = 'b'.repeat(24);
const V_MINE = 'c'.repeat(24), V_THEIRS = 'd'.repeat(24), JOB_MINE = 'e'.repeat(24), JOB_THEIRS = 'f'.repeat(24);

// The media route only serves files inside ./storage, so the test runs in a temporary folder.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'miniapp-'));
const cwd = process.cwd();
process.chdir(dir);
fs.mkdirSync('storage/videos/x', {recursive: true});
fs.writeFileSync('storage/videos/x/final.mp4', 'MP4DATA');
const {createMiniAppRouter} = await import('../src/routes/miniAppRoutes.js');
process.chdir(cwd);
const VIDEO_FILE = path.join(dir, 'storage/videos/x/final.mp4');

const calls = [];
const chain = value => ({select() { return this; }, populate() { return this; }, lean: async () => value});
const videos = {[V_MINE]: {_id: V_MINE, seriesId: MINE, title: 'Mine', status: 'AWAITING_APPROVAL', renderPath: VIDEO_FILE, media: {scenes: []}}, [V_THEIRS]: {_id: V_THEIRS, seriesId: THEIRS, title: 'Theirs', status: 'AWAITING_APPROVAL'}};
const jobs = {[JOB_MINE]: {_id: JOB_MINE, payload: {seriesId: MINE}}, [JOB_THEIRS]: {_id: JOB_THEIRS, payload: {seriesId: THEIRS}}};
const api = async (method, p, body) => {
  calls.push([method, p, body]);
  if (p === '/agent/active') return [
    {_id: JOB_MINE, seriesId: MINE, profileName: 'Kalyug', status: 'RUNNING', step: 'SCRIPT_GENERATING', progress: 12, cancelRequested: false, createdAt: new Date().toISOString(), video: null},
    {_id: JOB_THEIRS, seriesId: THEIRS, profileName: 'Secret', status: 'RUNNING', step: 'VIDEO_RENDERING', progress: 80, video: {_id: V_THEIRS, title: 'Theirs', status: 'VIDEO_RENDERING'}}];
  if (p.startsWith('/videos?seriesId=')) return [{...videos[V_MINE], qa: {score: 95}, durationSec: 61.2, narrationVoice: {backup: true, providerName: 'Google Cloud TTS', mainError: 'AI Awaaz (MCP): terminated'}, autoDeleteAt: '2026-12-30T00:00:00Z'}];
  if (p.startsWith('/autopilot/') && method === 'GET') return {settings: {enabled: true, times: ['12:30', '19:30'], days: [0, 1, 2, 3, 4, 5, 6], timezone: 'Asia/Kolkata'}, nextSlots: ['2026-12-24T07:00:00Z'], youtube: {ready: true, problems: []}, runs: [{slotAt: '2026-12-23T07:00:00Z', status: 'SCHEDULED', log: [{message: 'Uploaded'}]}]};
  return {ok: true};
};
const app = express();
app.use(express.json());
app.use('/api/tg', createMiniAppRouter({
  profiles: async () => [{id: MINE, name: 'Kalyug', token: TOKEN, chats: ['385490335']}, {id: THEIRS, name: 'Secret', token: OTHER, chats: ['385490335']}],
  api,
  models: {Video: {findById: id => chain(videos[id] || null)}, GenerationJob: {findById: id => chain(jobs[id] || null)}}
}));
const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
const base = `http://127.0.0.1:${server.address().port}/api/tg`;
test.after(() => { server.close(); fs.rmSync(dir, {recursive: true, force: true}); });

const INIT = signInit({});
const call = (p, {method = 'GET', body, init = INIT} = {}) => fetch(base + p, {method, headers: {'X-Telegram-Init-Data': init, ...(body ? {'Content-Type': 'application/json'} : {})}, body: body ? JSON.stringify(body) : undefined})
  .then(async r => ({status: r.status, body: await r.json().catch(() => null)}));

test('without a valid Telegram signature nothing is shown or changed', async () => {
  calls.length = 0;
  for (const [p, method] of [['/me'], ['/status'], ['/videos'], [`/videos/${V_MINE}/approve`, 'POST'], [`/jobs/${JOB_MINE}/stop`, 'POST'], ['/new', 'POST'], [`/autopilot/${MINE}`, 'POST']]) {
    const r = await call(p, {method, init: 'user=%7B%22id%22%3A385490335%7D&hash=' + '0'.repeat(64)});
    assert.equal(r.status, 401, p);
  }
  assert.equal(calls.length, 0);
});

test('a session signed by your bot sees only that bot\'s profile', async () => {
  const me = await call('/me');
  assert.deepEqual(me.body.profiles, [{id: MINE, name: 'Kalyug'}]);
  const st = await call('/status');
  assert.equal(st.body.jobs.length, 1);
  assert.equal(st.body.jobs[0].step, 'writing the script');
  assert.equal((await call(`/videos?profile=${THEIRS}`)).status, 403);
});

test('video list gives working preview links and the reasons it waits', async () => {
  const r = await call(`/videos?profile=${MINE}`);
  const v = r.body.videos[0];
  assert.equal(v.canApprove, true);
  assert.match(v.notes.join(' '), /backup Google Cloud TTS \(AI Awaaz \(MCP\): terminated\)/);
  const file = await fetch(`http://127.0.0.1:${server.address().port}${v.videoUrl}`);
  assert.equal(file.status, 200);
  assert.equal(await file.text(), 'MP4DATA');
  const bad = await fetch(`http://127.0.0.1:${server.address().port}${v.videoUrl.replace(/t=[^&]+/, 't=1.abc')}`);
  assert.equal(bad.status, 403);
});

test('approve marks the review then approves; another profile\'s video is not touched', async () => {
  calls.length = 0;
  assert.equal((await call(`/videos/${V_MINE}/approve`, {method: 'POST'})).status, 200);
  assert.deepEqual(calls.map(c => c[1]), [`/videos/${V_MINE}/visual-review`, `/videos/${V_MINE}/approve`]);
  calls.length = 0;
  assert.equal((await call(`/videos/${V_THEIRS}/approve`, {method: 'POST'})).status, 404);
  assert.equal((await call(`/videos/${V_THEIRS}/delete`, {method: 'POST'})).status, 404);
  assert.equal(calls.length, 0);
  await call(`/videos/${V_MINE}/delete`, {method: 'POST'});
  assert.deepEqual(calls.at(-1).slice(0, 2), ['DELETE', `/videos/${V_MINE}`]);
});

test('stop, new video and the Autopilot switch go to the same API as the dashboard', async () => {
  calls.length = 0;
  assert.equal((await call(`/jobs/${JOB_THEIRS}/stop`, {method: 'POST'})).status, 404);
  assert.equal((await call(`/jobs/${JOB_MINE}/stop`, {method: 'POST'})).status, 200);
  assert.deepEqual(calls.at(-1).slice(0, 2), ['POST', `/agent/cancel/${JOB_MINE}`]);
  assert.equal((await call('/new', {method: 'POST', body: {profileId: THEIRS}})).status, 403);
  await call('/new', {method: 'POST', body: {profileId: MINE, topic: ' क्रोध पर काबू '}});
  assert.deepEqual(calls.at(-1), ['POST', '/agent/generate', {seriesId: MINE, topic: 'क्रोध पर काबू'}]);
  assert.equal((await call(`/autopilot/${MINE}`, {method: 'POST', body: {enabled: 'yes'}})).status, 400);
  await call(`/autopilot/${MINE}`, {method: 'POST', body: {enabled: false}});
  assert.deepEqual(calls.at(-1), ['POST', `/autopilot/${MINE}/enabled`, {enabled: false}]);
  const ap = await call(`/autopilot/${MINE}`);
  assert.equal(ap.body.enabled, true);
  assert.deepEqual(ap.body.times, ['12:30', '19:30']);
  assert.equal(ap.body.runs[0].note, 'Uploaded');
});
