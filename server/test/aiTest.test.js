// Test tab runner (26 Dec 2026), with fake AIs: every stage runs, nothing is saved,
// "each AI one by one" gives one result per AI, one run at a time, Stop works.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createAiTestRunner, targetsFor} from '../src/services/aiTest/aiTestRunner.js';
import {aiEvents, aiProgress} from '../src/services/ai/aiEvents.js';
import {recordTokens} from '../src/services/ai/tokenUsage.js';

const VOCAB = 'राम सीता गाँव शहर पैसा दोस्त नौकरी परिवार माँ पिता भाई बहन सपना मेहनत समय रिश्ता सच झूठ दर्द खुशी रास्ता दुकान घर बाज़ार'.split(' ');
const hindi = (n, seed = 0) => Array.from({length: n}, (_, i) => `${VOCAB[(i * 7 + seed * 5) % VOCAB.length]}${(i + seed * 3) % 9}`).join(' ');
const story = (who) => ({
  title: `${who} की कहानी`, hook: 'कोई आपको बचाने नहीं आएगा।', topic: 'सच', searchPhrase: '',
  scenes: Array.from({length: 6}, (_, i) => ({sceneNumber: i + 1, durationSec: 9, narration: `${who} दृश्य ${i + 1}: ${hindi(20, i + 1)}।`, visualPrompt: 'A young Indian man sitting alone in a small rented room at night'}))
});
const options = {
  text: {order: ['gemini', 'groq'], providers: [{id: 'gemini', name: 'Gemini', configured: true}, {id: 'groq', name: 'Groq', configured: true}, {id: 'sarvam', name: 'Sarvam AI', configured: true}, {id: 'nvidia', name: 'NVIDIA', configured: false}]},
  image: {order: ['cloudflare'], providers: [{id: 'cloudflare', name: 'Cloudflare', configured: true}, {id: 'gemini', name: 'Gemini Image', configured: false}]},
  tts: {order: ['aiawaaz', 'groq'], providers: [{id: 'aiawaaz', name: 'AI Awaaz', configured: true}, {id: 'groq', name: 'Groq Orpheus', configured: true}]}
};
const plan = {visualStyle: 'cinematic', cast: [{name: 'Ravi', look: '28-year-old Indian man, slim, blue checked shirt'}], scenes: Array.from({length: 6}, (_, i) => ({sceneNumber: i + 1, narrationMeaning: 'Ravi is alone', keyIdea: 'alone', people: ['Ravi'], subject: 'Ravi', action: 'sitting alone', setting: 'small room at night', visualPrompt: 'Ravi, a 28-year-old Indian man in a blue checked shirt, sits alone in a small rented room at night'}))};

function fakeDeps(dir, {calls = [], storyFor = id => story(id), qaPass = true, matchScores = [8], ttsFail = []} = {}) {
  const textProvider = async id => ({
    generateStory: async () => { calls.push(`story:${id}`); aiProgress(`${id} writing`); return storyFor(id); },
    qualityCheck: async () => ({pass: qaPass, score: qaPass ? 88 : 40, notes: qaPass ? [] : ['no takeaway']}),
    generateJson: async (instr, input, label) => { calls.push(`json:${label}`); return plan; },
    checkImageMatch: async () => ({score: matchScores.length > 1 ? matchScores.shift() : matchScores[0], shows: 'a man in a room', missing: ''})
  });
  const store = new AsyncLocalStorage();
  return {
    storageDir: dir, ffmpegPath: 'ffmpeg',
    loadProfile: async () => ({series: {_id: 'p1', name: 'Kalyug', language: 'Hindi', premise: 'x', niche: 'Life harsh truth stories'}, channelProfile: {language: 'Hindi', content: {durationSec: 60, primaryFormat: 'Shorts', hookStyle: 'Curiosity'}, audience: {description: 'adults'}, characters: [], narration: {gender: 'male'}, visual: {aspectRatio: '9:16'}}, characters: [], engStory: {targetSeconds: 60}, recentStories: [], episodeNumber: 5}),
    options: async () => options,
    textProvider,
    chooseTopic: async () => ({topic: 'कोई आपको बचाने नहीं आएगा — दुकानदार की कहानी', source: 'topic-queue', advanceQueue: true}),
    optimizeForGeneration: async () => ({successCount: 9, totalSkills: 11, skippedCount: 2, failedCount: 0, applied: {title: 'नया शीर्षक', hook: ''}, script: {hooks: []}}),
    aiSettings: async () => ({visualDirector: {}}),
    mediaSettings: async () => ({imageModel: 'flux', imageModels: {}, imageSize: '1K'}),
    mediaChain: async type => (type === 'image' ? [{id: 'cloudflare', name: 'Cloudflare'}] : [{id: 'aiawaaz', name: 'AI Awaaz'}, {id: 'groq', name: 'Groq Orpheus'}]),
    mediaOverride: store,
    generateImage: async (prompt, file) => { calls.push(`image:${path.basename(file)}`); const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=270x480', '-frames:v', '1', file]); if (r.status) throw new Error('ffmpeg'); return file; },
    lastImageProvider: () => 'cloudflare',
    inspectImageText: async () => ({suspicious: false}),
    generateSpeech: async (text, file) => { const p = store.getStore()?.ttsProvider; calls.push(`tts:${p}`); if (ttsFail.includes(p)) throw new Error(`${p} has no characters left`); await fs.writeFile(file, 'audio'); return file; },
    currentSpeechVoice: async () => ({voice: store.getStore()?.ttsProvider === 'groq' ? 'daniel' : 'arjun'}),
    audioDuration: async () => 12.3
  };
}
const until = async (runner, id) => { for (let i = 0; i < 200; i++) { const r = runner.get(id); if (r.status !== 'running') return r; await new Promise(res => setTimeout(res, 20)); } throw new Error('test did not finish'); };
const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'aitest-'));

test('targets: your order, one AI, or each AI one by one', () => {
  assert.deepEqual(targetsFor({kind: 'script', mode: 'order'}, options), [{id: 'order', name: 'Your order (Gemini → Groq)'}]);
  assert.deepEqual(targetsFor({kind: 'script', mode: 'one', provider: 'sarvam'}, options), [{id: 'sarvam', name: 'Sarvam AI'}]);
  assert.throws(() => targetsFor({kind: 'script', mode: 'one', provider: 'nvidia'}, options), /not set up/);
  assert.deepEqual(targetsFor({kind: 'script', mode: 'each'}, options).map(t => t.id), ['gemini', 'groq', 'sarvam'], 'your order first, then the other set-up AIs; not the ones without a key');
  assert.deepEqual(targetsFor({kind: 'voice', mode: 'each'}, options).map(t => t.id), ['aiawaaz', 'groq']);
  assert.throws(() => targetsFor({kind: 'pictures', mode: 'one', provider: ''}, options), /Pick the AI/);
});

test('a script test runs every stage and returns the script; the topic queue is not moved', async () => {
  const dir = await tmp(); const calls = [];
  const runner = createAiTestRunner(fakeDeps(dir, {calls}));
  const started = await runner.start({kind: 'script', seriesId: 'p1', mode: 'order'});
  const run = await until(runner, started.id);
  assert.equal(run.status, 'done');
  const item = run.items[0];
  assert.deepEqual(item.stages.map(s => s.name), ['Topic', 'Story plan', 'Script', 'Length check', 'Junk check', 'YouTube Skills (11)', 'Opening hook', 'Ending and title', 'Quality check']);
  assert.match(item.stages[0].detail, /queue is not moved/);
  assert.equal(item.output.title, 'नया शीर्षक', 'the YouTube Skills title is applied, like a real video');
  assert.equal(item.output.scenes.length, 6);
  assert.equal(item.output.qa.pass, true);
  assert.equal('story' in item.output, false, 'the full internal story is not sent to the page');
  assert.ok(item.log.some(l => l.message === 'order writing'), "the AI's own progress messages are shown for the test");
  await fs.rm(dir, {recursive: true, force: true});
});

test('each AI one by one: one result per AI; a failed quality check is shown, not hidden', async () => {
  const dir = await tmp(); const calls = [];
  const runner = createAiTestRunner(fakeDeps(dir, {calls, qaPass: false}));
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'each', skills: false})).id);
  assert.deepEqual(run.items.map(i => i.target.id), ['gemini', 'groq', 'sarvam']);
  assert.deepEqual(calls.filter(c => c.startsWith('story:')), ['story:gemini', 'story:groq', 'story:sarvam'], 'one after another');
  assert.ok(run.items.every(i => i.status === 'warning' && i.output.scenes.length === 6));
  assert.equal(run.items[0].stages.find(s => s.name.startsWith('YouTube')).status, 'skipped');
  assert.match(run.items[0].stages.at(-1).detail, /would throw this script away/);
  await fs.rm(dir, {recursive: true, force: true});
});

test('a junk script stops that AI at the junk check, like a real video', async () => {
  const dir = await tmp();
  const runner = createAiTestRunner(fakeDeps(dir, {storyFor: () => ({title: 't', hook: 'h', scenes: [{sceneNumber: 1, narration: 'बस'}]})}));
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'one', provider: 'groq'})).id);
  assert.equal(run.items[0].status, 'failed');
  assert.match(run.items[0].error, /would stop here, before pictures/);
  await fs.rm(dir, {recursive: true, force: true});
});

test('pictures: one plan with the cast, pictures, text check and picture check; a weak picture is remade once', async () => {
  const dir = await tmp(); const calls = [];
  const runner = createAiTestRunner(fakeDeps(dir, {calls, matchScores: [3, 7, 8]}));
  const run = await until(runner, (await runner.start({kind: 'pictures', seriesId: 'p1', mode: 'order', scenes: 2})).id);
  assert.equal(run.status, 'done');
  const out = run.items[0].output;
  assert.deepEqual(out.cast.map(c => c.name), ['Ravi']);
  assert.equal(out.pictures.length, 2);
  assert.equal(out.pictures[0].match.score, 3);
  assert.equal(out.pictures[0].remade.match.score, 7);
  assert.equal(out.pictures[0].remade.kept, true);
  assert.match(out.pictures[0].prompt, /blue checked shirt/, "the person's fixed look is in the picture prompt");
  const file = runner.filePath(run.id, out.pictures[0].file);
  assert.ok((await fs.stat(file)).size > 0);
  assert.equal(runner.filePath(run.id, '../../etc/passwd'), null, 'only the run’s own files');
  assert.equal(calls.filter(c => c.startsWith('json:visual director')).length, 1);
  await fs.rm(dir, {recursive: true, force: true});
});

test('voice: your order falls back to the next voice; one voice AI reads it alone', async () => {
  const dir = await tmp(); const calls = [];
  const runner = createAiTestRunner(fakeDeps(dir, {calls, ttsFail: ['aiawaaz']}));
  let run = await until(runner, (await runner.start({kind: 'voice', seriesId: 'p1', mode: 'order', text: 'नमस्ते, यह एक जाँच है।'})).id);
  assert.equal(run.items[0].output.provider, 'Groq Orpheus');
  assert.equal(run.items[0].output.voice, 'daniel');
  assert.match(run.items[0].stages[0].detail, /AI Awaaz failed/);
  run = await until(runner, (await runner.start({kind: 'voice', seriesId: 'p1', mode: 'one', provider: 'aiawaaz', text: 'नमस्ते'})).id);
  assert.equal(run.items[0].status, 'failed', 'one voice AI: no fallback');
  await fs.rm(dir, {recursive: true, force: true});
});

test('one test at a time; Stop ends it before the next AI; the test’s messages carry its id', async () => {
  const dir = await tmp();
  const deps = fakeDeps(dir);
  let release;
  const slow = new Promise(r => { release = r; });
  deps.textProvider = async id => ({generateStory: async () => { await slow; return story(id); }, qualityCheck: async () => ({pass: true, score: 90, notes: []})});
  const seen = [];
  const workerListener = e => seen.push(e);
  aiEvents.on('progress', workerListener);
  const runner = createAiTestRunner(deps);
  const first = await runner.start({kind: 'script', seriesId: 'p1', mode: 'each', skills: false});
  await assert.rejects(runner.start({kind: 'script', seriesId: 'p1'}), /already running/);
  runner.stop(first.id);
  release();
  const run = await until(runner, first.id);
  aiEvents.off('progress', workerListener);
  assert.equal(run.status, 'stopped');
  assert.ok(run.items.slice(1).every(i => i.status === 'skipped'), 'the other AIs are not tested after Stop');
  aiProgress('outside any test');
  assert.equal(seen.every(e => e.testId === first.id || !e.testId), true);
  await fs.rm(dir, {recursive: true, force: true});
});

test('the tokens of each AI in a test are added up and shown', async () => {
  const dir = await tmp();
  const deps = fakeDeps(dir);
  const base = deps.textProvider;
  deps.textProvider = async id => { const p = await base(id); return {...p, generateStory: async a => { recordTokens({provider: id, model: 'm', label: `${id} story generation`, raw: {usage: {prompt_tokens: 1000, completion_tokens: 400}}}); return p.generateStory(a); }, qualityCheck: async a => { recordTokens({provider: id, label: `${id} quality check`, raw: {usage: {prompt_tokens: 300, completion_tokens: 50}}}); return p.qualityCheck(a); }}; };
  const runner = createAiTestRunner(deps);
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'each', skills: false})).id);
  assert.deepEqual(run.items.map(i => [i.target.id, i.tokens.input, i.tokens.output, i.tokens.calls]), [['gemini', 1300, 450, 2], ['groq', 1300, 450, 2], ['sarvam', 1300, 450, 2]]);
  assert.ok(run.items[0].log.some(l => /Tokens — gemini \(m\), Script: 1,000 in \/ 400 out/.test(l.message)));
  await fs.rm(dir, {recursive: true, force: true});
});

// 26 Dec 2026: the YouTube-skill hook was said twice ("Hook phrase repeated in narration").
const SKILL_HOOK = 'मेहनत का कोई शॉर्टकट नहीं होता, रातों-रात अमीर बनना सपना है';
const storyWith = extra => who => { const s = story(who); extra(s.scenes); return s; };
const skillsWithHook = async () => ({successCount: 7, totalSkills: 11, skippedCount: 4, failedCount: 0, applied: {title: 'नया शीर्षक', hook: SKILL_HOOK}, script: {hooks: []}});

test('a YouTube-skill hook that the next scene already says is not added: the script keeps its own opening', async () => {
  const dir = await tmp();
  const deps = fakeDeps(dir, {storyFor: storyWith(sc => { sc[1].narration += ' मेहनत का कोई शॉर्टकट नहीं होता और रातों-रात अमीर बनना सिर्फ सपना है।'; })});
  deps.optimizeForGeneration = skillsWithHook;
  const runner = createAiTestRunner(deps);
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'order'})).id);
  const hookStage = run.items[0].stages.find(s => s.name === 'Opening hook');
  assert.match(hookStage.detail, /already said later in the script, so the script's own opening is kept/);
  assert.equal(run.items[0].output.scenes[0].narration.includes('शॉर्टकट'), false, 'scene 1 does not say the skill hook');
  assert.equal(run.items[0].output.hook, 'कोई आपको बचाने नहीं आएगा।');
  await fs.rm(dir, {recursive: true, force: true});
});

test('quality check says the hook is said twice: the opening is put back and the whole script is checked again, including its flow', async () => {
  const dir = await tmp(); const checks = [];
  const deps = fakeDeps(dir, {storyFor: storyWith(sc => { sc[2].narration += ' उसने मेहनत छोड़ दी।'; sc[3].narration += ' वह अमीर बनना चाहता था।'; sc[4].narration += ' यह एक सपना था।'; })});
  deps.optimizeForGeneration = skillsWithHook;
  const base = deps.textProvider;
  deps.textProvider = async id => ({...(await base(id)), qualityCheck: async a => { checks.push({focus: a.focus || '', scene1: a.story.scenes[0].narration}); return checks.length === 1 ? {pass: false, score: 78, notes: ['Hook phrase repeated in narration', 'Opening hook repeats later line']} : {pass: true, score: 86, notes: []}; }});
  const runner = createAiTestRunner(deps);
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'order'})).id);
  assert.equal(checks.length, 2);
  assert.ok(checks[0].scene1.startsWith('मेहनत का कोई शॉर्टकट'), 'first check: the skill hook was added to scene 1');
  assert.equal(checks[1].scene1.includes('शॉर्टकट'), false, 'recheck: scene 1 is back as the script wrote it');
  assert.match(checks[1].focus, /still flows.*each scene leads naturally into the next/);
  const qa = run.items[0].stages.find(s => s.name === 'Quality check');
  assert.match(qa.detail, /checked again, including its flow: passed \(score 86\)/);
  assert.equal(run.items[0].output.qa.pass, true);
  await fs.rm(dir, {recursive: true, force: true});
});

test('a quality-check failure for other reasons is not "repaired"', async () => {
  const dir = await tmp(); let n = 0;
  const deps = fakeDeps(dir);
  deps.optimizeForGeneration = skillsWithHook;
  const base = deps.textProvider;
  deps.textProvider = async id => ({...(await base(id)), qualityCheck: async () => { n++; return {pass: false, score: 50, notes: ['no clear takeaway', 'grammar mistakes in scene 4']}; }});
  const runner = createAiTestRunner(deps);
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'order'})).id);
  assert.equal(n, 1);
  assert.equal(run.items[0].output.qa.pass, false);
  await fs.rm(dir, {recursive: true, force: true});
});

// 27 Dec 2026: a failed check gets the same script fixed and checked again, instead of a new story.
test('a failed quality check: the same script is fixed for exactly those problems, then checked again', async () => {
  const dir = await tmp(); const checks = []; const fixes = [];
  const deps = fakeDeps(dir);
  const base = deps.textProvider;
  deps.textProvider = async id => {
    const p = await base(id);
    return {...p,
      generateJson: async (ins, input, label) => { if (label !== 'story generation revision') return p.generateJson ? p.generateJson(ins, input, label) : {}; fixes.push(input.problems); return {hook: input.hook, scenes: input.scenes.map((s, i) => ({...s, narration: i === input.scenes.length - 2 ? `${s.narration} कड़वी सच्चाई यह है कि मुसीबत में ही अपनों की पहचान होती है।` : s.narration}))}; },
      qualityCheck: async a => { checks.push(a.focus || ''); return checks.length === 1 ? {pass: false, score: 45, notes: ['Missing explicit harsh truth statement in one sentence']} : {pass: true, score: 84, notes: []}; }};
  };
  const runner = createAiTestRunner(deps);
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'order', skills: false})).id);
  assert.deepEqual(fixes, [['Missing explicit harsh truth statement in one sentence']]);
  assert.equal(checks.length, 2);
  assert.match(checks[1], /revised to fix: Missing explicit harsh truth/);
  const qa = run.items[0].stages.find(s => s.name === 'Quality check');
  assert.match(qa.detail, /Fix round 1: fixed exactly these problems in the same script and checked it again: passed \(score 84\)/);
  assert.equal(run.items[0].output.qa.pass, true);
  assert.ok(run.items[0].output.scenes.some(s => s.narration.includes('कड़वी सच्चाई यह है')));
  await fs.rm(dir, {recursive: true, force: true});
});

// The user's rule (27 Dec 2026): the hook may come back at the end as the moral.
test('a YouTube-skill hook that only comes back in the last scene (the moral) is used as the opening', async () => {
  const dir = await tmp();
  const deps = fakeDeps(dir, {storyFor: storyWith(sc => { sc[sc.length - 1].narration = 'याद रखिए, मेहनत का कोई शॉर्टकट नहीं होता और रातों-रात अमीर बनना सिर्फ सपना है।'; })});
  deps.optimizeForGeneration = skillsWithHook;
  const runner = createAiTestRunner(deps);
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'order'})).id);
  const hookStage = run.items[0].stages.find(s => s.name === 'Opening hook');
  assert.doesNotMatch(hookStage.detail, /already said later/);
  assert.ok(run.items[0].output.scenes[0].narration.startsWith('मेहनत का कोई शॉर्टकट'), 'skill hook opens scene 1');
  assert.ok(run.items[0].output.scenes.at(-1).narration.includes('रातों-रात अमीर बनना सिर्फ सपना है'), 'moral kept at the end');
  await fs.rm(dir, {recursive: true, force: true});
});

test('two fix rounds: a recheck that finds one more problem gets fixed too', async () => {
  const dir = await tmp(); const checks = []; const fixes = [];
  const deps = fakeDeps(dir);
  const base = deps.textProvider;
  const verdicts = [{pass: false, score: 45, notes: ['Scene 6: missing explicit harsh truth in one sentence']}, {pass: false, score: 70, notes: ['Scene 7: no practical takeaway']}, {pass: true, score: 86, notes: ['Scene 2 could be warmer']}];
  deps.textProvider = async id => {
    const p = await base(id);
    return {...p,
      generateJson: async (ins, input, label) => { if (label !== 'story generation revision') return p.generateJson ? p.generateJson(ins, input, label) : {}; fixes.push(input.problems[0]); return {hook: input.hook, scenes: input.scenes}; },
      qualityCheck: async () => { checks.push(1); return verdicts[checks.length - 1]; }};
  };
  const runner = createAiTestRunner(deps);
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'order', skills: false})).id);
  assert.deepEqual(fixes, ['Scene 6: missing explicit harsh truth in one sentence', 'Scene 7: no practical takeaway']);
  assert.equal(checks.length, 3);
  const qa = run.items[0].stages.find(s => s.name === 'Quality check');
  assert.match(qa.detail, /Fix round 1: [^.]*failed \(score 70\)[\s\S]*Fix round 2: [^.]*passed \(score 86\)/);
  assert.equal(run.items[0].output.qa.pass, true);
  await fs.rm(dir, {recursive: true, force: true});
});

// 27 Dec 2026: a too-short script is expanded (same story, more explanation), not replaced.
test('a too-short script: the same story is expanded first, without writing a new one', async () => {
  const dir = await tmp(); const fixes = []; let written = 0;
  const full = story('रवि');
  const shortStory = () => ({...full, scenes: full.scenes.map(s => ({...s, narration: s.narration.split(' ').slice(0, 10).join(' ') + '।'}))});
  const deps = fakeDeps(dir, {storyFor: () => { written++; return shortStory(); }});
  const base = deps.textProvider;
  deps.textProvider = async id => {
    const p = await base(id);
    return {...p, generateJson: async (ins, input, label) => { if (label !== 'story generation revision') return p.generateJson ? p.generateJson(ins, input, label) : {}; fixes.push(input.problems.join(' ')); return {hook: input.hook, scenes: full.scenes.map(s => ({sceneNumber: s.sceneNumber, narration: s.narration}))}; }};
  };
  const runner = createAiTestRunner(deps);
  const run = await until(runner, (await runner.start({kind: 'script', seriesId: 'p1', mode: 'order', skills: false})).id);
  const len = run.items[0].stages.find(s => s.name === 'Length check');
  assert.match(fixes[0], /too short for a 60-second video: tell the same story more fully and explain why things happen/);
  assert.match(len.detail, /Fixed the same script: fine now/);
  assert.equal(written, 1, 'no new story was written');
  assert.ok(run.items[0].output.words > 100);
  await fs.rm(dir, {recursive: true, force: true});
});
