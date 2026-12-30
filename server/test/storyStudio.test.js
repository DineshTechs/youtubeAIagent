// Hindi Story Studio (30 Dec 2026): durations, the app's own Hindi checks, JSON validation and
// repair, the full pipeline with a fake AI (concept → outline → write → check with revisions →
// scenes), failures, edits, scene splitting, character looks, exports and Send to video.
import test from 'node:test';
import assert from 'node:assert/strict';
import {wordBudget, countWords, sceneCountFor, clampSeconds, secondsFor} from '../src/services/storyStudio/durations.js';
import {hindiChecks, splitSentences} from '../src/services/storyStudio/hindiChecks.js';
import {ConceptSchema, CriticSchema, ScenesSchema} from '../src/services/storyStudio/schemas.js';
import {opensWithHook, aiJson, runStory, resetFrom, editStory, applyManualEdit, splitIntoScenes, withCharacterLooks, combineQuality, StageError, STAGES} from '../src/services/storyStudio/engine.js';
import {storyJson, storyTxt, storyCsv, fileName} from '../src/services/storyStudio/exporter.js';
import {sendToVideo, sameLanguage} from '../src/services/storyStudio/sendToVideo.js';
import {normalizeStudioSettings} from '../src/services/storyStudio/settings.js';
import {CATEGORIES, TEMPLATES, STRUCTURES} from '../src/services/storyStudio/catalog.js';
import {taskOf} from '../src/services/ai/tokenUsage.js';
import {skillTokenBudget} from '../src/utils/skillTokens.js';

const P1 = 'रवि रोज़ सुबह पाँच बजे उठकर अपनी छोटी सी चाय की दुकान खोलता था। उसकी माँ कहती थी कि मेहनत कभी बेकार नहीं जाती।';
const P2 = 'एक दिन एक बूढ़ा आदमी आया और बोला, "बेटा, मेरे पास पैसे नहीं हैं।" रवि ने मुस्कुराकर उसे चाय दे दी।';
const P3 = 'अगले महीने वही आदमी एक बड़े होटल का मालिक निकला। उसने रवि को अपने होटल में काम दिया।';

test('durations: words for the time, scene count, Hindi word counting', () => {
  assert.deepEqual(wordBudget(60, 135), {seconds: 60, wpm: 135, target: 135, min: 108, max: 149});
  assert.equal(wordBudget(30, 125).target, 63);
  assert.equal(wordBudget(180, 145).target, 435);
  assert.equal(clampSeconds(5), 15); assert.equal(clampSeconds('abc'), 60);
  assert.equal(countWords('रवि ने कहा, "चलो।" फिर वह चला गया।'), 8);
  assert.equal(sceneCountFor(60), 9); assert.equal(sceneCountFor(20), 4); assert.equal(sceneCountFor(600), 24);
  assert.equal(secondsFor(135, 135), 60);
});

test('Hindi checks: clean Devanagari passes; matras, ".", doubled words, repeats, English and length are caught', () => {
  const clean = hindiChecks({paragraphs: [P1, P2, P3], hook: '', language: 'hi', budget: wordBudget(30, 135)});
  assert.equal(clean.errors, 0, JSON.stringify(clean.issues));
  assert.equal(clean.stats.sentences, 6);
  const bad = hindiChecks({paragraphs: ['रवि घर गया. वह थक गया था था।', 'वह घर गया।', 'वह घर गया।', 'ाचानक बारिश हुई। Office में boss ने call किया meeting के लिए urgent।'], language: 'hi', budget: wordBudget(15, 135)});
  const types = bad.issues.map(i => i.type);
  assert.ok(bad.issues.some(i => i.type === 'punctuation' && /।/.test(i.message)), 'a "." ending');
  assert.ok(bad.issues.some(i => i.type === 'repetition' && /था था/.test(i.message)), 'a doubled word');
  assert.ok(bad.issues.some(i => i.type === 'repetition' && /twice in a row/.test(i.message)), 'the same sentence twice in a row');
  assert.ok(bad.issues.some(i => i.type === 'matra'), 'a word starting with a matra');
  assert.ok(types.includes('english'));
  // Natural pairs are fine.
  assert.equal(hindiChecks({paragraphs: ['वह धीरे धीरे चलने लगा।', 'बार बार वही सवाल आया।'], language: 'hi'}).issues.filter(i => i.type === 'repetition').length, 0);
  // The hook may come back at the end (not straight after itself).
  const hook = 'उस दिन एक कप चाय ने सब बदल दिया।';
  assert.equal(hindiChecks({paragraphs: [hook + ' ' + P1, P2, P3 + ' ' + hook], hook, language: 'hi'}).issues.filter(i => i.type === 'repetition').length, 0);
  assert.ok(hindiChecks({paragraphs: ['अ।'.repeat(1) + ' ' + 'बहुत लंबा '.repeat(200)], language: 'hi', budget: wordBudget(30, 135)}).issues.some(i => i.type === 'length' && i.severity === 'error'));
  // Latin-script story marked as not Devanagari.
  assert.ok(hindiChecks({paragraphs: ['Ravi went home. He was tired.'], language: 'hi'}).issues.some(i => i.type === 'script'));
  assert.deepEqual(splitSentences('एक। दो? तीन!'), ['एक।', 'दो?', 'तीन!']);
});

test('JSON schemas accept loose AI types and reject what is missing', () => {
  const ok = ConceptSchema.safeParse({title: 'एक छोटी सी मदद', premise: 'एक गरीब बच्चा...', characters: [{name: 'राहुल', age: '12 years', personality: 'दयालु'}], conflict: 'x', expectedEnding: 'y'});
  assert.ok(ok.success); assert.equal(ok.data.characters[0].age, 12);
  assert.equal(ConceptSchema.safeParse({title: 'x', premise: 'y', characters: [], conflict: 'c', expectedEnding: 'e'}).success, false);
  const c = CriticSchema.safeParse({scores: {grammar: '90', coherence: 88, logic: 85, characters: 90, engagement: 80, hook: 70, pacing: 85, repetition: 90, ending: 80, category: 95, duration: 90}, score: '86/100', issues: [{area: 'hook', problem: 'gives the ending away'}]});
  assert.ok(c.success); assert.equal(c.data.score, 86);
  assert.equal(ScenesSchema.safeParse({scenes: 'nope'}).success, false);
});

const fakeHistory = () => { const rows = []; return {rows, create: async r => { rows.push(r); return r; }}; };
test('aiJson: a malformed answer is sent back once with the problems; two bad answers or an AI error fail cleanly', async () => {
  const H = fakeHistory();
  const asked = [];
  const provider = {lastUsed: 'groq', generateJson: async (instruction) => { asked.push(instruction); return asked.length === 1 ? {title: ''} : {title: 'ठीक', premise: 'p', characters: [{name: 'अ'}], conflict: 'c', expectedEnding: 'e'}; }};
  const out = await aiJson({provider, instruction: 'make', input: {}, label: 'concept', schema: ConceptSchema, storyId: 'x', stage: 'concept', deps: {History: H}});
  assert.equal(out.data.title, 'ठीक');
  assert.match(asked[1], /DID NOT MATCH THE REQUIRED JSON/); assert.match(asked[1], /title: must not be empty/);
  assert.deepEqual(H.rows.map(r => r.ok), [false, true]);
  await assert.rejects(aiJson({provider: {generateJson: async () => 'not json'}, instruction: 'x', input: {}, label: 'concept', schema: ConceptSchema, storyId: 'x', stage: 'concept', deps: {History: fakeHistory()}}), e => e instanceof StageError && /not in the expected form twice/.test(e.message) && /Retry/.test(e.message));
  await assert.rejects(aiJson({provider: {generateJson: async () => { throw new Error('All script providers failed — Groq: 429'); }}, instruction: 'x', input: {}, label: 'write', schema: ConceptSchema, storyId: 'x', stage: 'write', deps: {History: fakeHistory()}}), e => e instanceof StageError && /could not do the write step: All script providers failed/.test(e.message));
});

test('scenes: the app splits the narration so every sentence is spoken once, in order; looks stay the same', () => {
  const paragraphs = [P1, P2, P3, P1.replace('रवि', 'मोहन'), P2.replace('रवि', 'मोहन')];
  const scenes = splitIntoScenes(paragraphs, 60, 135);
  assert.ok(scenes.length >= paragraphs.length && scenes.length <= splitSentences(paragraphs.join(' ')).length, String(scenes.length));
  for (const s of scenes) assert.ok(paragraphs.some(p => p.includes(s.narration)), 'a scene never crosses a paragraph');
  assert.equal(scenes.map(s => s.narration).join(' ').replace(/\s+/g, ' '), paragraphs.join(' ').replace(/\s+/g, ' '));
  assert.ok(scenes.every(s => s.durationSec > 0 && s.words > 0));
  const chars = [{name: 'Ravi', age: 24, gender: 'man', appearance: 'slim, short black hair, thin moustache', clothing: 'white kurta'}];
  const p = withCharacterLooks('Ravi pours tea at a roadside stall at dawn', ['Ravi'], chars);
  assert.match(p, /24-year-old, man, slim, short black hair, thin moustache, wearing white kurta/);
  assert.match(p, /9:16/);
  assert.equal(withCharacterLooks(p, ['Ravi'], chars), p, 'not added twice');
});

test('quality: critic 70%, language 30%, minus the app\'s findings; too long never passes', () => {
  const critic = {score: 90, scores: {grammar: 90, coherence: 90, logic: 90, characters: 92, engagement: 88, hook: 80, pacing: 85, repetition: 90, ending: 90, category: 95, duration: 90}};
  const q = combineQuality({critic, language: {score: 80}, deterministic: {errors: 1, warnings: 2, issues: []}, threshold: 85});
  assert.equal(q.score, Math.round(90 * 0.7 + 80 * 0.3 - 4)); assert.equal(q.pass, false);
  assert.equal(q.grammar, 85); assert.equal(q.continuity, 92);
  const q2 = combineQuality({critic, language: {score: 95}, deterministic: {errors: 1, warnings: 0, issues: [{type: 'length', severity: 'error', message: 'too long'}]}, threshold: 85});
  assert.ok(q2.score >= 85); assert.equal(q2.pass, false); assert.deepEqual(q2.blocking, ['too long']);
});

// ---- The whole pipeline with a fake AI and fake database -----------------------------------
function fakeStore(initial) {
  const doc = {_id: 'aaaaaaaaaaaaaaaaaaaaaaaa', log: [], usage: {calls: 0}, stages: {}, scenes: [], paragraphs: [], characters: [], revisions: 0, status: 'queued', ...initial, saves: 0};
  doc.save = async () => { doc.saves++; return doc; };
  const Story = {
    doc,
    findById: () => { const p = Promise.resolve(doc); p.select = () => ({lean: async () => ({log: doc.log, usage: doc.usage})}); return p; },
    find: () => ({sort: () => ({limit: () => ({select: () => ({lean: async () => [{title: 'पुरानी कहानी', concept: {premise: 'एक पुराना विचार'}}]})})})}),
    updateOne: async () => ({})
  };
  return Story;
}
const one = v => ({lean: async () => v});
const catDeps = {skipSeed: true, Category: {findOne: () => one(CATEGORIES[0])}, Template: {findOne: () => one({...TEMPLATES[0], beats: TEMPLATES[0].beats.map(([key, label, guidance]) => ({key, label, guidance}))})}};
const goodStory = {title: 'एक कप चाय', hook: 'उस दिन एक कप चाय ने सब बदल दिया।', paragraphs: ['उस दिन एक कप चाय ने सब बदल दिया। ' + P1, P2, P3]};
function fakeAI({criticScores = [70, 90], failAt = null, calls}) {
  let critics = 0;
  return {
    lastUsed: 'gemini',
    async generateJson(instruction, input, label) {
      calls.push(label);
      if (failAt && label.includes(failAt)) throw new Error(`${failAt} is down`);
      if (label.includes('concept')) return {title: 'एक कप चाय', premise: 'एक चायवाला एक अजनबी की मदद करता है।', characters: [{name: 'Ravi', age: 24, gender: 'man', appearance: 'slim, short black hair', clothing: 'white kurta'}], conflict: 'पैसे नहीं', emotionalImpact: 'उम्मीद', expectedEnding: 'इनाम', structureKey: 'classic'};
      if (label.includes('outline')) return {hook: goodStory.hook, spine: {onceUponATime: 'रवि', everyDay: 'चाय', oneDay: 'अजनबी', becauseOfThat: 'मुफ़्त चाय', becauseOfThatAgain: 'पैसे कम', untilFinally: 'होटल', everSinceThen: 'नई नौकरी'}, promises: [{setup: 'माँ की बात', payoff: 'मेहनत रंग लाई'}], beats: [{key: 'hook', label: 'Hook', summary: 'चाय'}, {key: 'problem', label: 'Problem', summary: 'पैसे नहीं'}, {key: 'lesson', label: 'Lesson', summary: 'मदद'}]};
      if (label.includes('write') || label.includes('revise')) return goodStory;
      if (label.includes('critic')) { const s = criticScores[Math.min(critics++, criticScores.length - 1)]; return {scores: {grammar: s, coherence: s, logic: s, characters: s, engagement: s, hook: s, pacing: s, repetition: s, ending: s, category: s, duration: s}, score: s, issues: s < 85 ? [{area: 'hook', where: 'उस दिन', problem: 'weak', fix: 'stronger'}] : []}; }
      if (label.includes('language')) return {score: 95, issues: []};
      if (label.includes('scene')) return {scenes: input.scenes.map(s => ({sceneNumber: s.sceneNumber, charactersPresent: ['Ravi'], location: 'tea stall', visualDescription: 'Ravi at his stall', imagePrompt: `Ravi at his roadside tea stall, scene ${s.sceneNumber}`, cameraAngle: 'medium shot', mood: 'warm', background: 'street'}))};
      throw new Error('unexpected ' + label);
    }
  };
}
const SETTINGS = normalizeStudioSettings({threshold: 85, maxRevisions: 3});
const baseStory = {categoryKey: 'moral', templateKey: 'moral', language: 'hi', style: 'simple', durationSec: 30, wpm: 135, endingStyle: 'auto', idea: 'चायवाला'};
const depsFor = (Story, ai) => ({...catDeps, Story, settings: SETTINGS, History: fakeHistory(), Validation: fakeHistory(), getStageProvider: async () => ai});

test('pipeline: concept → outline → write → check (revised until it passes) → scenes, all in Hindi', async () => {
  const Story = fakeStore(baseStory), calls = [];
  const deps = depsFor(Story, fakeAI({criticScores: [70, 90], calls}));
  const s = await runStory(Story.doc._id, deps);
  assert.equal(s.status, 'ready', s.error);
  assert.deepEqual(STAGES.map(k => s.stages[k].status), ['done', 'done', 'done', 'done', 'done']);
  assert.equal(s.title, 'एक कप चाय');
  assert.equal(s.characters[0].name, 'Ravi');
  assert.equal(s.revisions, 1, 'one revision lifted it over the bar');
  assert.ok(s.quality.score >= 85 && s.quality.pass);
  assert.ok(s.scenes.length >= 4 && s.scenes.every(c => /white kurta/.test(c.imagePrompt)), 'Ravi looks the same in every scene');
  assert.equal(s.scenes.map(c => c.narration).join(' '), s.paragraphs.join(' '));
  assert.ok(calls.every(l => l.startsWith('Story Studio ')), 'labels mark Story Studio for token use');
  assert.equal(taskOf(calls[0]), 'Story Studio');
  assert.equal(deps.Validation.rows.length, 2);
});

test('pipeline: never more than 3 revisions; below the bar it is marked "needs review" and keeps the best version', async () => {
  const Story = fakeStore(baseStory), calls = [];
  const s = await runStory(Story.doc._id, depsFor(Story, fakeAI({criticScores: [70, 60, 72, 71], calls})));
  assert.equal(s.status, 'needs-review');
  assert.equal(calls.filter(l => l.includes('revise')).length, 3);
  assert.equal(s.quality.score, Math.round(72 * 0.7 + 95 * 0.3), 'the best of the versions');
  assert.ok(s.log.some(l => /Kept the earlier version/.test(l.message)));
});

test('pipeline: a failing AI stops at that stage with a useful error; Retry continues from there', async () => {
  const Story = fakeStore(baseStory), calls = [];
  const s = await runStory(Story.doc._id, depsFor(Story, fakeAI({failAt: 'write', calls})));
  assert.equal(s.status, 'failed');
  assert.equal(s.stages.concept.status, 'done'); assert.equal(s.stages.write.status, 'failed');
  assert.match(s.error, /could not do the write \(story generation\) step: write is down/);
  const before = calls.length;
  resetFrom(s, 'write');
  const again = await runStory(Story.doc._id, depsFor(Story, fakeAI({criticScores: [92], calls})));
  assert.equal(again.status, 'ready');
  assert.ok(!calls.slice(before).some(l => l.includes('concept') || l.includes('outline')), 'the done stages are not run again');
});

test('edits: rewrite a paragraph, improve the hook, change the ending, a scene; text edits mark checks and scenes out of date', async () => {
  const Story = fakeStore(baseStory), calls = [];
  await runStory(Story.doc._id, depsFor(Story, fakeAI({criticScores: [92], calls})));
  const ai = {lastUsed: 'groq', generateJson: async (i, input, label) => {
    calls.push(label);
    if (label.includes('rewrite paragraph')) return {paragraph: 'नया पैराग्राफ़ यहाँ है।'};
    if (label.includes('improve hook')) return {hook: 'एक अजनबी, एक कप चाय।', firstParagraph: 'एक अजनबी, एक कप चाय। ' + P1};
    if (label.includes('change ending')) return {paragraphs: ['अंत बदल गया।']};
    if (label.includes('scene 2')) return {scenes: [{sceneNumber: 2, charactersPresent: ['Ravi'], visualDescription: 'new', imagePrompt: 'Ravi smiling, close-up'}]};
    throw new Error(label);
  }};
  const deps = depsFor(Story, ai);
  let s = await editStory(Story.doc._id, {action: 'rewrite-paragraph', index: 1}, deps);
  assert.equal(s.paragraphs[1], 'नया पैराग्राफ़ यहाँ है।'); assert.equal(s.validationStale, true); assert.equal(s.scenesStale, true);
  s = await editStory(Story.doc._id, {action: 'improve-hook'}, deps);
  assert.equal(s.hook, 'एक अजनबी, एक कप चाय।'); assert.match(s.paragraphs[0], /^एक अजनबी/);
  s = await editStory(Story.doc._id, {action: 'change-ending', endingStyle: 'happy'}, deps);
  assert.equal(s.paragraphs.at(-1), 'अंत बदल गया।'); assert.equal(s.endingStyle, 'happy');
  s = await editStory(Story.doc._id, {action: 'regenerate-scene', sceneNumber: 2}, deps);
  assert.match(s.scenes[1].imagePrompt, /Ravi smiling, close-up/); assert.match(s.scenes[1].imagePrompt, /white kurta/);
  await assert.rejects(editStory(Story.doc._id, {action: 'rewrite-paragraph', index: 99}, deps), /Pick a paragraph/);
  await assert.rejects(editStory(Story.doc._id, {action: 'nope'}, deps), /Unknown action/);
  const doc = Story.doc; doc.validationStale = false; doc.scenesStale = false;
  applyManualEdit(doc, {title: 'नया नाम'});
  assert.equal(doc.validationStale, false, 'a new title alone does not need new checks');
  applyManualEdit(doc, {paragraphs: ['पहला।', 'दूसरा।']});
  assert.equal(doc.script, 'पहला।\n\nदूसरा।'); assert.equal(doc.scenesStale, true);
  assert.throws(() => applyManualEdit(doc, {paragraphs: ['  ']}), /at least one paragraph/);
});

test('exports: JSON in the documented shape, TXT, CSV with BOM and safe cells (Hindi kept)', () => {
  const s = {title: 'एक कप चाय', categoryKey: 'emotional', language: 'hi', durationSec: 60, script: 'एक। दो।', paragraphs: ['एक। दो।'], hook: 'एक।', concept: {premise: 'एक गरीब बच्चा...'}, characters: [{name: 'राहुल', age: 12, personality: 'दयालु'}], outline: {beats: [{key: 'hook', summary: 'h'}]},
    quality: {score: 92, grammar: 95, coherence: 94, engagement: 90, continuity: 93}, scenes: [{sceneNumber: 1, narration: 'एक, "दो"', durationSec: 8, visualDescription: 'v', imagePrompt: '=HYPERLINK("x")'}]};
  const j = storyJson(s);
  for (const k of ['title', 'category', 'language', 'duration_seconds', 'premise', 'characters', 'structure_beats', 'script', 'quality', 'scenes']) assert.ok(k in j, k);
  assert.equal(j.characters[0].name, 'राहुल'); assert.equal(j.scenes[0].scene_number, 1); assert.equal(j.quality.continuity, 93);
  assert.match(storyTxt(s), /^एक कप चाय\n\nएक। दो।/);
  const csv = storyCsv(s);
  assert.ok(csv.startsWith('\uFEFFscene_number,narration'));
  assert.match(csv, /"एक, ""दो"""/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/, 'formula cells are made safe');
  assert.equal(fileName(s, 'csv'), 'एक कप चाय.csv');
});

test('Send to video: copies the story into the video pipeline as a resumed video; language must match unless forced', async () => {
  const studio = {_id: 'bbbbbbbbbbbbbbbbbbbbbbbb', status: 'ready', title: 'एक कप चाय', language: 'hi', hook: 'h', script: 's', durationSec: 60, quality: {score: 91}, concept: {premise: 'p'}, characters: [], log: [], scenes: [{sceneNumber: 1, narration: 'n', durationSec: 5, imagePrompt: 'img'}], save: async () => {}};
  const made = {};
  const deps = {
    Studio: {findById: async () => studio},
    Series: {findOne: async () => ({_id: 'cccccccccccccccccccccccc', name: 'Kalyug', language: 'Hindi', channelProfile: {language: 'Hindi'}})},
    Story: {create: async d => (made.story = {...d, _id: 'dddddddddddddddddddddddd'})},
    Video: {create: async d => (made.video = {...d, _id: 'eeeeeeeeeeeeeeeeeeeeeeee'})},
    GenerationJob: {updateOne: async (q, u) => (made.jobUpdate = u)},
    enqueue: async p => (made.job = {...p, _id: 'ffffffffffffffffffffffff'}),
    getAISettings: async () => ({activeProvider: 'groq'})
  };
  const out = await sendToVideo(studio._id, {seriesId: 'cccccccccccccccccccccccc'}, deps);
  assert.equal(out.videoId, 'eeeeeeeeeeeeeeeeeeeeeeee');
  assert.equal(made.job.resumeVideoId, 'eeeeeeeeeeeeeeeeeeeeeeee');
  assert.equal(made.story.scenes[0].visualPrompt, 'img');
  assert.equal(made.story.pipelineData.source, 'story-studio');
  assert.equal(made.video.status, 'ASSETS_GENERATING');
  assert.equal(String(studio.sentToVideo.videoId), 'eeeeeeeeeeeeeeeeeeeeeeee');
  assert.equal(sameLanguage('hi', 'Hindi'), true); assert.equal(sameLanguage('hi', 'English'), false);
  const english = {...deps, Series: {findOne: async () => ({_id: 'c', name: 'Facts EN', channelProfile: {language: 'English'}, language: 'English'})}};
  await assert.rejects(sendToVideo(studio._id, {seriesId: 'c'}, english), e => e.code === 'LANGUAGE_MISMATCH');
  await assert.rejects(sendToVideo(studio._id, {seriesId: 'c'}, {...deps, Studio: {findById: async () => ({...studio, scenesStale: true})}}), /Rebuild the scenes/);
});

test('catalog and settings: 20 categories, 6 structures, templates; stage AIs and limits are validated', () => {
  assert.equal(CATEGORIES.length, 20);
  assert.equal(new Set(CATEGORIES.map(c => c.key)).size, 20);
  assert.equal(STRUCTURES.length, 6);
  for (const c of CATEGORIES) assert.ok(STRUCTURES.some(s => s.key === c.structureKey), c.key);
  for (const c of CATEGORIES) if (c.templateKey) assert.ok(TEMPLATES.some(t => t.key === c.templateKey), c.key);
  const s = normalizeStudioSettings({threshold: 120, maxRevisions: 9, wpm: 20, stages: {write: {provider: 'deepseek', model: 'deepseek-flash'}, critic: {provider: 'nope'}}});
  assert.equal(s.threshold, 100); assert.equal(s.maxRevisions, 3); assert.equal(s.wpm, 80);
  assert.deepEqual(s.stages.write, {provider: 'deepseek', model: 'deepseek-flash', fallback: true});
  assert.deepEqual(s.stages.critic, {provider: 'auto', model: '', fallback: true});
  assert.equal(skillTokenBudget('Story Studio write (story generation)'), 8000);
  assert.equal(skillTokenBudget('Story Studio scenes'), 6000);
});

import {CLASSICS, classicByKey, classicsFor, referenceClassic} from '../src/services/storyStudio/classics.js';
import {conceptInstruction, outlineInstruction, criticInstruction} from '../src/services/storyStudio/prompts.js';
import {OutlineSchema} from '../src/services/storyStudio/schemas.js';
test('30 Dec: classic library: complete spines, public-domain sources, used to adapt or as a reference', () => {
  assert.ok(CLASSICS.length >= 30);
  assert.equal(new Set(CLASSICS.map(c => c.key)).size, CLASSICS.length);
  for (const c of CLASSICS) {
    for (const k of ['onceUponATime', 'everyDay', 'oneDay', 'becauseOfThat', 'becauseOfThatAgain', 'untilFinally', 'everSinceThen']) assert.ok(c.spine[k]?.length > 10, `${c.key}.${k}`);
    assert.ok(['Panchatantra', 'Jataka', 'Hitopadesha', 'Vikram-Betaal', 'Akbar-Birbal', 'Tenali Raman', 'Aesop'].includes(c.source), c.key);
    for (const cat of c.categories) assert.ok(CATEGORIES.some(x => x.key === cat), `${c.key}: ${cat}`);
    assert.ok(c.moral && /[\u0900-\u097F]/.test(c.titleHi));
  }
  assert.ok(classicsFor('panchatantra').length >= 10 && classicsFor('akbarBirbal').length >= 4);
  assert.equal(referenceClassic('horror', 'x'), null);
  assert.equal(referenceClassic('moral', 'abc').key, referenceClassic('moral', 'abc').key, 'stable for one story');
  const budget = wordBudget(60, 135), category = CATEGORIES[0];
  const adapt = conceptInstruction({category, budget, structures: STRUCTURES, recent: [], language: 'hi', mode: 'adapt', classic: classicByKey('lionHare'), setting: 'modern'});
  assert.match(adapt, /ADAPT THIS CLASSIC \(Panchatantra, public domain\): "The Lion and the Clever Hare"/);
  assert.match(adapt, /today's everyday India/); assert.match(adapt, /never copy a published retelling/);
  const ref = conceptInstruction({category, budget, structures: STRUCTURES, recent: [], language: 'hi', mode: 'original', classic: classicByKey('goldenEggs')});
  assert.match(ref, /For reference only/); assert.match(ref, /Do NOT retell it/);
  assert.match(outlineInstruction({language: 'hi', beats: [{key: 'a', label: 'A', guidance: 'g'}]}), /"spine".*everSinceThen/s);
  assert.match(criticInstruction({language: 'hi', category, budget, words: 100}), /completeness \(the story feels finished/);
  assert.equal(OutlineSchema.safeParse({hook: 'h', beats: [{summary: 'a'}, {summary: 'b'}, {summary: 'c'}]}).success, false, 'the spine is required');
});

test('30 Dec: every area must reach the minimum; a long hook is an error; long sentences are split into shorter scenes', () => {
  const critic = {score: 92, scores: {grammar: 95, coherence: 90, logic: 72, characters: 95, engagement: 92, hook: 90, pacing: 90, repetition: 95, ending: 90, completeness: 70, category: 95, duration: 95}};
  const q = combineQuality({critic, language: {score: 95}, deterministic: {errors: 0, warnings: 0, issues: []}, threshold: 85, minArea: 80});
  assert.ok(q.score >= 85); assert.equal(q.pass, false); assert.deepEqual(q.weakAreas, ['logic', 'completeness']);
  const long = 'राहुल हर रात माँ के हाथ का खाना बिना छुए फेंक देता था, यह सोचकर कि उसे पसंद नहीं—जबकि सच यह था कि वह उस खाने को कभी ठीक से देख ही नहीं पाता था।';
  assert.ok(hindiChecks({paragraphs: [long], hook: long, language: 'hi'}).issues.some(i => i.type === 'hook' && i.severity === 'error'));
  const scenes = splitIntoScenes([long, P1, P2, P3], 60, 135);
  assert.ok(scenes.every(s => s.words <= 22), JSON.stringify(scenes.map(s => s.words)));
  assert.equal(scenes.map(s => s.narration).join(' ').replace(/\s+/g, ''), [long, P1, P2, P3].join(' ').replace(/\s+/g, ''));
  assert.equal(normalizeStudioSettings({}).minArea, 80);
});

test('30 Dec (Munna review): hook opens the narration, time jumps start a scene, every person gets a look, no excused wrongdoing', async () => {
  // The hook is put back when a revision drops it, and the app check flags a text that does not open with it.
  const hook = 'चाँदनी रात में मुन्ना का गाना सब बिगाड़ देता है।';
  assert.equal(opensWithHook(hook, ['बसंती गाँव के किनारे नदी है।']), false);
  assert.equal(opensWithHook(hook, [hook + ' बसंती गाँव के किनारे नदी है।']), true);
  assert.ok(hindiChecks({paragraphs: ['बसंती गाँव के किनारे नदी है।', P1], hook, language: 'hi'}).issues.some(i => i.type === 'hook' && /does not open with the hook/.test(i.message)));
  const Story = fakeStore(baseStory), calls = [];
  const ai = fakeAI({criticScores: [92], calls});
  const write = ai.generateJson.bind(ai);
  ai.generateJson = async (i, input, label) => (label.includes('write') ? {...goodStory, paragraphs: ['बसंती गाँव के किनारे नदी है। ठाकुर की बाड़ी है।', P2, P3]} : write(i, input, label));
  let s = await runStory(Story.doc._id, depsFor(Story, ai));
  assert.ok(s.paragraphs[0].startsWith(goodStory.hook), 'the hook was put back at the start');
  // A time jump starts a new scene.
  const scenes = splitIntoScenes(['मुन्ना ज़ोर से गाता है। ठाकुर जाग जाता है। मुन्ना भागता है, हाथ खाली और पीठ लाल। अगली रात मुन्ना नदी किनारे बैठा गाता है। बबलू हँसता है।'], 30, 135);
  assert.ok(scenes.some(c => c.narration.startsWith('अगली रात')), JSON.stringify(scenes.map(c => c.narration)));
  // Someone in the pictures with no profile gets one; another spelling of a known name does not.
  const Story2 = fakeStore(baseStory), calls2 = [];
  const ai2 = fakeAI({criticScores: [92], calls: calls2});
  const base2 = ai2.generateJson.bind(ai2);
  ai2.generateJson = async (i, input, label) => {
    if (label.includes('write')) return {...goodStory, paragraphs: [goodStory.paragraphs[0], 'ठाकुर ने डंडा उठाया।', P3]};
    if (label.includes('scene')) return {scenes: input.scenes.map(c => ({sceneNumber: c.sceneNumber, charactersPresent: c.sceneNumber === 2 ? ['ठाकुर', 'Ravi', 'रवि'] : ['Ravi'], visualDescription: 'v', imagePrompt: 'p'}))};
    if (label.includes('characters')) return {characters: [{name: 'ठाकुर', age: 60, gender: 'man', appearance: 'grey moustache, heavy build', clothing: 'white dhoti-kurta'}]};
    return base2(i, input, label);
  };
  s = await runStory(Story2.doc._id, depsFor(Story2, ai2));
  assert.equal(s.status, 'ready', s.error);
  assert.deepEqual(s.characters.map(c => c.name), ['Ravi', 'ठाकुर'], 'रवि is not added: it is not in the story text');
  assert.ok(s.scenes.some(c => /grey moustache, heavy build/.test(c.imagePrompt)));
  // The rules reach the AI.
  const adapt = conceptInstruction({category: CATEGORIES[0], budget: wordBudget(90, 135), structures: STRUCTURES, recent: [], language: 'hi', mode: 'adapt', classic: classicByKey('donkeySinger'), setting: 'modern'});
  assert.match(adapt, /never excused or rewarded for wrongdoing/); assert.match(adapt, /List EVERY person/);
  const critic = criticInstruction({language: 'hi', category: CATEGORIES[0], budget: wordBudget(90, 135), words: 200});
  assert.match(critic, /who holds what object/); assert.match(critic, /"weakest"/);
});
