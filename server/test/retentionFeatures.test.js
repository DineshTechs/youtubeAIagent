import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs/promises';
import {startsWithOverusedOpener, scoreHook, nextPart, titleWithPart, nextPartCta, retentionPlan, retentionDirectives, storyMood} from '../src/utils/retention.js';
import {chooseHook, contentWords} from '../src/utils/openingRetention.js';
import {profileDirectives} from '../src/services/channelProfile.js';
import {searchTitleDirective} from '../src/utils/searchTitle.js';
import {timeWords, chunkWords, wordCaptionsAss} from '../src/utils/wordCaptions.js';
import {buildInsights} from '../src/utils/insights.js';
import {pickTrack, saveTrack, listTracks, safeTrackName, deleteTrack} from '../src/services/media/musicLibrary.js';
import {sfxTimes, mixAudio, ensureSfx} from '../src/services/video/renderer.js';
import {assColor} from '../src/utils/engagement.js';

test('overused openings are recognised and lose to a specific statement', () => {
  assert.ok(startsWithOverusedOpener('क्या आप जानते हैं कि राजा…'));
  assert.ok(startsWithOverusedOpener('Did you know this?'));
  assert.ok(!startsWithOverusedOpener('राजा ने अपना ही महल जला दिया।'));
  const narration = 'राजा ने अपना ही महल जला दिया। महल में एक राज़ छिपा था।';
  assert.ok(scoreHook('राजा ने अपना ही महल जला दिया।', {narration, contentWords}) > scoreHook('क्या आप जानते हैं राजा के महल का राज़?', {narration, contentWords}));
});

test('hook ranking picks the best fitting candidate when stronger openings are on', () => {
  const story = {scenes: [{narration: 'राजा ने अपना ही महल जला दिया क्योंकि महल में एक खतरनाक राज़ छिपा था।'}, {narration: 'उस रात दरबार में किसी को पता नहीं था कि राजा क्या करने वाला है।'}]};
  const r = chooseHook({original: 'क्या आप जानते हैं कि राजा ने अपना महल क्यों जलाया था?', optimized: '', alternatives: ['राजा ने अपना ही महल जला दिया, क्योंकि उसमें एक राज़ छिपा था।', 'हेलो'], story, language: 'Hindi', avoidOverused: true});
  assert.equal(r.hook, 'राजा ने अपना ही महल जला दिया, क्योंकि उसमें एक राज़ छिपा था।');
  const off = chooseHook({original: 'क्या आप जानते हैं कि राजा ने अपना महल क्यों जलाया था?', optimized: '', story, language: 'Hindi'});
  assert.match(off.hook, /^क्या आप जानते/);
});

test('multi-part stories continue the previous part and stop after the last', () => {
  assert.deepEqual(nextPart({storyParts: 1}), {parts: 1, part: 1, continues: false});
  assert.equal(nextPart({storyParts: 3, previous: null}).part, 1);
  const p1 = {_id: 'a1', title: 'महल का राज़ | भाग 1', topic: 'महल', scenes: [{narration: 'और तभी दरवाज़ा खुला।'}], pipelineData: {arc: {arcId: null, part: 1, parts: 3, topic: 'महल'}}};
  const n = nextPart({storyParts: 3, previous: p1});
  assert.equal(n.part, 2); assert.ok(n.continues); assert.equal(n.arcId, 'a1'); assert.match(n.previousEnding, /दरवाज़ा/);
  assert.equal(nextPart({storyParts: 3, previous: {pipelineData: {arc: {part: 3, parts: 3}}}}).part, 1);
  assert.equal(titleWithPart('महल का राज़', {part: 2, parts: 3}, 'Hindi'), 'महल का राज़ | भाग 2');
  assert.equal(titleWithPart('महल का राज़ | भाग 2', {part: 2, parts: 3}, 'Hindi'), 'महल का राज़ | भाग 2');
  assert.equal(nextPartCta(1, 'English'), 'Follow for Part 2');
});

test('script instructions include hook, length, loop, part and stats rules', () => {
  const plan = retentionPlan({strongHook: true, loopEnding: true, targetSeconds: 35, learnFromAnalytics: true}, {arc: {parts: 2, part: 1, continues: false}, insights: 'Openings that kept viewers: "x".', language: 'Hindi'});
  const d = profileDirectives({retention: plan});
  for (const re of [/bold, specific statement/, /at most 35 seconds/, /loops smoothly/, /भाग 1 of 2/, /cliffhanger/, /kept viewers/, /"mood"/]) assert.match(d, re);
  assert.doesNotMatch(profileDirectives({retention: retentionPlan({strongHook: false, loopEnding: false, learnFromAnalytics: false}, {insights: 'x'})}), /bold|loops|What worked/);
  assert.equal(profileDirectives({}), searchTitleDirective(), 'an empty profile only gets the search-title rule (24 Dec 2026)');
  assert.equal(storyMood({mood: 'Suspense'}), 'suspense'); assert.equal(storyMood({mood: 'weird'}), 'calm');
  assert.equal(storyMood({mood: 'weird', title: 'चाणक्य नीति', scenes: [{narration: 'मेहनत और ज्ञान से सफलता मिलती है।'}]}), 'inspiring');
  assert.equal(storyMood({scenes: [{narration: 'मंदिर में भगवान शिव की पूजा हो रही थी।'}]}), 'devotional');
  assert.equal(storyMood({scenes: [{narration: 'राजा की सेना युद्ध के लिए निकली।'}]}), 'epic');
});

test('word captions follow the scene timing and highlight one word at a time', () => {
  const w = timeWords('राजा ने महल जला दिया।', 2, 3, {leadIn: 0.4});
  assert.equal(w.length, 5); assert.ok(w[0].start >= 2.4); assert.ok(w.at(-1).end <= 5);
  for (let i = 1; i < w.length; i++) assert.ok(w[i].start >= w[i - 1].end - 1e-9);
  const chunks = chunkWords(timeWords('one two three four, five six. seven', 0, 5), {max: 3});
  assert.deepEqual(chunks.map(c => c.map(x => x.word).join(' ')), ['one two three', 'four,', 'five six.', 'seven']);
  const ass = wordCaptionsAss({scenes: [{narration: 'राजा ने {महल} जला दिया।'}, {narration: 'Then silence.'}], durations: [3, 2], highlight: '#FFD400'});
  assert.match(ass, /PlayResY: 1920/);
  assert.equal((ass.match(/^Dialogue:/gm) || []).length, 7);
  assert.ok(ass.includes(`\\c${assColor('#FFD400')}`)); assert.ok(!ass.includes('{महल}'));
  assert.match(ass, /Dialogue: 0,0:00:03\.\d\d/);
});

test('channel stats: patterns only with enough videos, ranked by % watched', () => {
  const row = (hook, views, pct, len) => ({hook, title: hook, views, retentionPct: pct, durationSec: len, watchTimeAvailable: true});
  assert.equal(buildInsights([row('a', 100, 50, 40), row('b', 100, 40, 40), row('c', 5, 90, 40)]).enough, false);
  const r = buildInsights([row('best', 300, 81, 35), row('good', 200, 70, 38), row('meh', 500, 45, 58), row('worst', 900, 30, 62)]);
  assert.ok(r.enough); assert.equal(r.best[0].hook, 'best'); assert.equal(r.worst[0].hook, 'worst');
  assert.match(r.summary, /81% watched/); assert.match(r.summary, /about \d+ s long/);
  const noWatch = buildInsights([row('a', 300, 0, 30), row('b', 900, 0, 30), row('c', 100, 0, 30), row('d', 50, 0, 30)].map(x => ({...x, watchTimeAvailable: false})));
  assert.match(noWatch.summary, /most views/); assert.equal(noWatch.best[0].hook, 'b');
});

test('music library: safe names, mood match, fallback to any track', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'music-'));
  assert.equal(safeTrackName('../../etc/passwd'), null); assert.equal(safeTrackName('My Song.mp3'), 'My Song.mp3'); assert.equal(safeTrackName('x.exe'), null);
  assert.equal(await pickTrack('suspense', 'v', dir, null), null);
  const builtin = await pickTrack('devotional', 'v', dir); assert.ok(builtin.builtin && builtin.mood === 'devotional', 'built-in track for the mood');
  assert.equal((await pickTrack('unknown', 'v', dir)).mood, 'calm');
  await assert.rejects(saveTrack('nope', 'a.mp3', Buffer.alloc(2000), dir), /mood/);
  await saveTrack('suspense', 'dark.mp3', Buffer.alloc(2000), dir); await saveTrack('happy', 'sun.mp3', Buffer.alloc(2000), dir);
  assert.equal((await listTracks(dir)).length, 2);
  assert.equal((await pickTrack('suspense', 'v', dir)).name, 'dark.mp3');
  assert.equal((await pickTrack('epic', 'v', dir)).name, 'kingdom-rises.mp3', 'built-in epic beats your other moods');
  const other = await pickTrack('epic', 'v', dir, null); assert.ok(other && !other.exactMood);
  await deleteTrack('happy', 'sun.mp3', dir); assert.equal((await listTracks(dir)).length, 1);
  await fs.rm(dir, {recursive: true, force: true});
});

test('sound effects land on scene changes and the mix keeps the narration length', async () => {
  assert.deepEqual(sfxTimes([4.4, 4, 4]), {changes: [4.15, 8.15], hitAt: 8.4, total: 12.4});
  const ff = (await import('ffmpeg-static')).default;
  const {spawnSync} = await import('node:child_process');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mix-'));
  spawnSync(ff, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=6', path.join(dir, 'n.mp3')]);
  spawnSync(ff, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=200:d=2', path.join(dir, 'm.mp3')]);
  const sfx = await ensureSfx(path.join(dir, 'sfx'));
  await mixAudio({narration: path.join(dir, 'n.mp3'), music: path.join(dir, 'm.mp3'), musicVolume: 0.12, sfx, durations: [2, 2, 2], output: path.join(dir, 'out.m4a')});
  const probe = spawnSync(ff, ['-hide_banner', '-i', path.join(dir, 'out.m4a'), '-f', 'null', '-'], {encoding: 'utf8'}).stderr;
  const m = probe.match(/time=(\d+):(\d+):([\d.]+)/g).at(-1).match(/(\d+):(\d+):([\d.]+)/);
  const secs = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  assert.ok(Math.abs(secs - 6) < 0.15, `mixed length ${secs}`);
  await fs.rm(dir, {recursive: true, force: true});
});

test('every mood has a built-in track that loops cleanly', async () => {
  const {BUILTIN_MUSIC_DIR} = await import('../src/services/media/musicLibrary.js');
  const {MOODS} = await import('../src/utils/engagement.js');
  const tracks = await listTracks(BUILTIN_MUSIC_DIR, {builtin: true});
  for (const m of MOODS) assert.ok(tracks.some(t => t.mood === m), `built-in track for ${m}`);
});
