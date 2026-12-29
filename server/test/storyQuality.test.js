// 26 Dec 2026: same people in every picture, pictures that match their scene,
// shorter scenes, a faster hook and a stricter story check.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {normalizeVisualPlan, castForScene, isCurrentVisualPlan, buildVisualDirectorInstruction, VISUAL_PLAN_VERSION} from '../src/utils/visualPlan.js';
import {buildSceneImagePrompt} from '../src/utils/imagePrompt.js';
import {matchBrief, parseMatch, matchRetryPrompt, checkScenePicture, MATCH_PASS_SCORE} from '../src/utils/sceneMatch.js';
import {sceneCountFor, sceneRule, HOOK_RULE, storyChecklist} from '../src/utils/storyCraft.js';
import {scoreHook} from '../src/utils/retention.js';
import {visionModelFor, compatibleProvider} from '../src/services/ai/openAICompatibleProvider.js';
import {createFallbackProvider} from '../src/services/ai/textChain.js';

const scenes = [{sceneNumber: 1, narration: 'रवि की नौकरी चली गई।'}, {sceneNumber: 2, narration: 'रिश्तेदारों ने फोन उठाना बंद कर दिया।'}, {sceneNumber: 3, narration: 'बस माँ ने साथ दिया।'}];
const answer = {
  visualStyle: 'cinematic realistic',
  cast: [{name: 'Ravi', look: '28-year-old Indian man, slim, short black hair, light stubble, blue checked shirt'}, {name: 'Mother', look: 'Indian woman in her late 50s, grey hair in a bun, simple green cotton saree'}, {name: 'रवि', look: 'हिंदी में'}],
  scenes: [
    {sceneNumber: 1, narrationMeaning: 'Ravi loses his job', keyIdea: 'sudden job loss', people: ['Ravi'], subject: 'Ravi', action: 'carrying a cardboard box out of an office', setting: 'office lobby in Mumbai', emotion: 'shock', visualPrompt: 'Ravi, a 28-year-old Indian man in a blue checked shirt, walks out of an office lobby holding a cardboard box, shocked face'},
    {sceneNumber: 2, narrationMeaning: 'Relatives stop answering', keyIdea: 'abandoned', people: [], subject: 'Ravi', action: 'looking at his phone ringing out', setting: 'small rented room at night', emotion: 'hurt', visualPrompt: 'Ravi sits on a bed in a small rented room at night, staring at his phone as a call goes unanswered'},
    {sceneNumber: 3, narrationMeaning: 'Only his mother stays', keyIdea: 'mother stands by', people: 'Ravi, Mother', subject: 'mother and son', action: 'mother serving food', setting: 'simple kitchen', emotion: 'warmth', visualPrompt: 'An Indian mother serves hot food to her tired son at a simple kitchen table, warm light'}
  ]
};

test('the picture plan keeps a cast with one fixed look per person', () => {
  const plan = normalizeVisualPlan(answer, scenes);
  assert.equal(plan.version, VISUAL_PLAN_VERSION);
  assert.deepEqual(plan.cast.map(c => c.name), ['Ravi', 'Mother'], 'non-English cast entries are dropped');
  assert.deepEqual(castForScene(plan, 1).map(c => c.name), ['Ravi']);
  assert.deepEqual(castForScene(plan, 2).map(c => c.name), ['Ravi'], 'found by name in the picture description');
  assert.deepEqual(castForScene(plan, 3).map(c => c.name), ['Ravi', 'Mother'], 'people given as text are read too');
  assert.match(buildVisualDirectorInstruction({}, {}), /CAST:/);
  assert.match(buildVisualDirectorInstruction({}, {}), /STORY MOMENTS/);
});

test('existing v5 plans are still used (old videos are not re-planned)', () => {
  const v5 = {version: 5, scenes: [{sceneNumber: 1, visualPrompt: 'A man walking in a market'}]};
  assert.equal(isCurrentVisualPlan(v5, 1), true);
  assert.equal(isCurrentVisualPlan({...v5, version: 4}, 1), false);
  assert.deepEqual(castForScene(v5, 1), []);
});

test('every picture prompt carries the look of the people in that scene', () => {
  const plan = normalizeVisualPlan(answer, scenes);
  for (const promptStyle of ['flux', 'standard']) {
    const p2 = buildSceneImagePrompt({scene: {...scenes[1], visualPrompt: plan.scenes[1].visualPrompt}, index: 1, visualPlan: plan, cast: castForScene(plan, 2), channelProfile: {language: 'Hindi'}, promptStyle});
    assert.match(p2, /blue checked shirt/, promptStyle);
    assert.doesNotMatch(p2, /green cotton saree/, `${promptStyle}: the mother is not in scene 2`);
  }
  const without = buildSceneImagePrompt({scene: {sceneNumber: 1, visualPrompt: 'A man walking'}, index: 0, promptStyle: 'standard'});
  assert.doesNotMatch(without, /exactly this look/, 'no cast: nothing added');
});

test('the picture check: brief, score and the correction prompt', () => {
  const plan = normalizeVisualPlan(answer, scenes);
  const brief = matchBrief({scene: scenes[0], plan: plan.scenes[0], cast: castForScene(plan, 1)});
  assert.match(brief, /cardboard box/);
  assert.match(brief, /blue checked shirt/);
  assert.match(brief, /रवि की नौकरी/);
  assert.deepEqual(parseMatch({score: 3.4, shows: 'a man smiling with a certificate', missing: 'the cardboard box and the office'}), {score: 3, shows: 'a man smiling with a certificate', missing: 'the cardboard box and the office', ok: false});
  assert.equal(parseMatch({score: 8}).ok, true);
  assert.equal(parseMatch({score: 99}).score, 10);
  assert.throws(() => parseMatch({shows: 'x'}), /no score/);
  const retry = matchRetryPrompt('Ravi walks out of an office with a box. '.repeat(80), {missing: 'the cardboard box', shows: 'a certificate'}, {plan: plan.scenes[0], maxChars: 1850});
  assert.ok(retry.length <= 1850);
  assert.ok(retry.startsWith('Show clearly: Ravi, carrying a cardboard box'), retry.slice(0, 80));
  assert.match(retry, /Do not show instead: a certificate/);
  assert.equal(MATCH_PASS_SCORE, 6);
});

test('the picture check sends a small JPEG to the AI and reads its score', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'match-'));
  const png = path.join(dir, 'scene-01.png');
  const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=1080x1920', '-frames:v', '1', png]);
  assert.equal(made.status, 0, String(made.stderr));
  let sent;
  const provider = {checkImageMatch: async (jpeg, instruction, brief) => { sent = {jpeg, instruction, brief}; return {score: 7, shows: 'blue', missing: ''}; }};
  const r = await checkScenePicture({file: png, scene: scenes[0], plan: null, provider, ffmpegPath: 'ffmpeg'});
  assert.equal(r.score, 7);
  assert.deepEqual([...sent.jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG');
  assert.ok(sent.jpeg.length < 60000, `small (${sent.jpeg.length} bytes)`);
  assert.match(sent.instruction, /Score 0-10/);
  await assert.rejects(checkScenePicture({file: png, scene: scenes[0], provider: {}}), /no AI that can look at pictures/);
  assert.deepEqual((await fs.readdir(dir)).sort(), ['scene-01.png'], 'the small copy is removed');
  await fs.rm(dir, {recursive: true, force: true});
});

test('only providers with a picture model offer the picture check; the chain passes over the others', async () => {
  assert.equal(visionModelFor('Groq', {}), '', 'Groq has no picture model now (29 Dec 2026)');
  assert.equal(visionModelFor('Groq', {GROQ_VISION_MODEL: 'off'}), '');
  assert.equal(visionModelFor('Cloudflare Workers AI', {CLOUDFLARE_WORKERS_AI_VISION_MODEL: '@cf/meta/llama-3.2-11b-vision-instruct'}), '@cf/meta/llama-3.2-11b-vision-instruct');
  assert.equal(visionModelFor('NVIDIA', {}), '');
  const nvidia = compatibleProvider({name: 'NVIDIA', apiKey: 'k', baseUrl: 'https://example.invalid/v1', model: 'm'});
  assert.equal(typeof nvidia.checkImageMatch, 'undefined');
  const progress = [];
  const chain = createFallbackProvider([
    {id: 'nvidia', name: 'NVIDIA', make: () => nvidia},
    {id: 'gemini', name: 'Gemini', make: () => ({checkImageMatch: async () => ({score: 9})})}
  ], {progress: (m) => progress.push(m)});
  assert.deepEqual(await chain.checkImageMatch(Buffer.from('x'), 'i', 'b'), {score: 9});
  assert.equal(progress.some(m => /NVIDIA failed/.test(m)), false, 'no "failed" line for a provider that cannot see pictures');
});

test('more, shorter scenes; a hook under 10 words; the story checklist', () => {
  assert.deepEqual(sceneCountFor(60), {min: 6, max: 7});
  assert.deepEqual(sceneCountFor(90), {min: 8, max: 9}, 'never more than 9 scenes; min below max');
  assert.deepEqual(sceneCountFor(30), {min: 4, max: 5});
  assert.match(sceneRule(60), /^6-7 scenes/);
  assert.match(HOOK_RULE, /under 10 words/);
  const list = storyChecklist();
  for (const s of ['turning point', 'said plainly in one sentence', 'concrete detail', 'practical takeaway', 'correct, commonly accepted meaning', 'grammar or wrong-word']) assert.ok(list.includes(s), s);
  const short = 'कोई आपको बचाने नहीं आएगा, खुद उठो।';
  const long = 'अपमान का असली बदला शोर नहीं, सफलता से मिलता है और यही बात सबको समझनी चाहिए आज।';
  assert.ok(scoreHook(short) > scoreHook(long), 'a short hook scores higher than a long one');
});
