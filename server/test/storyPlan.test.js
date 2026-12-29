import test from 'node:test';
import assert from 'node:assert/strict';
import {planInstruction, plansFrom, planProblems, planDirective, makeStoryPlan, normalizePlan, PLAN_LABEL, PLAN_REVIEW_LABEL, PLAN_FIX_LABEL} from '../src/utils/storyPlan.js';
import {exampleDirective, HINDI_STORY_EXAMPLES} from '../src/utils/storyExamples.js';
import {sceneRule} from '../src/utils/storyCraft.js';
import {profileDirectives} from '../src/services/channelProfile.js';
import {reviewerOrder, createFallbackProvider} from '../src/services/ai/textChain.js';
import {planMessage, planButtons, planWaitMinutes, planApprovalOn} from '../src/utils/planApprovalText.js';
import {EVENTS} from '../src/services/telegram/telegramFormat.js';

const good = () => ({title: 'हाँ की कीमत', hook: 'दफ़्तर का सबसे अच्छा आदमी, घर का सबसे बुरा पिता', hookQuestion: 'How can the nicest man at work be a bad father?',
  characters: [{name: 'Suresh', role: 'clerk', fate: 'alive', untilScene: 9}, {name: 'Vikas', role: 'colleague', fate: 'alive'}, {name: 'Pinky', role: 'daughter', fate: 'alive'}],
  mistake: 'never says no out of fear', breakMoment: 'boss calls on the show night; he says yes in front of his daughter', sting: 'the empty front-row seat in the photo', contrast: 'Vikas says no politely', consequence: 'misses daughter\'s show, loses promotion', lesson: 'Who says yes to everyone says no to family', viewerAction: 'say one kind no each day', numbers: [],
  beats: [['hook', []], ['setup', ['Suresh']], ['cause', ['Suresh']], ['contrast', ['Vikas']], ['turn', ['Suresh', 'Pinky']], ['why', ['Suresh']], ['consequence', ['Suresh', 'Vikas']], ['truth', []], ['action', []]].map(([purpose, present], i) => ({scene: i + 1, purpose, event: `event ${i + 1}`, present}))});

test('the plan instruction asks for two plans with fates, a causing mistake, beats and few numbers', () => {
  const t = planInstruction({language: 'Hindi', maxSeconds: 90});
  assert.match(t, /make TWO story plans|TWO different story plans/);
  assert.match(t, /CAUSED by "mistake"/);
  assert.match(t, /never "present" in a later beat/);
  assert.match(t, /8-9 beats/);
  assert.match(t, /at most two numbers/);
});

test('the app finds plan logic mistakes by itself', () => {
  assert.deepEqual(planProblems(normalizePlan(good()), {maxSeconds: 90}), []);
  const dead = good(); dead.characters.push({name: 'Maa', role: 'mother', fate: 'died', untilScene: 6}); dead.beats[7].present = ['Maa'];
  assert.ok(planProblems(normalizePlan(dead), {maxSeconds: 90}).some(p => /scene 8: Maa has died in scene 6 but is present again/.test(p)));
  const bad = good(); bad.hook = 'एक बहुत लंबा हुक जो दस से ज़्यादा शब्दों में बात कहता है और रुकता ही नहीं'; bad.mistake = ''; bad.numbers = ['1', '2', '3']; bad.beats = bad.beats.filter(b => b.purpose !== 'consequence'); bad.beats[1].present = ['Ghost'];
  const p = planProblems(normalizePlan(bad), {maxSeconds: 90}).join(' | ');
  for (const re of [/hook is \d+ words/, /"mistake" is missing/, /3 numbers/, /no "consequence" beat/, /"Ghost" is not in "characters"/]) assert.match(p, re);
  assert.deepEqual(plansFrom({plans: [good(), {beats: []}]}).length, 1);
});

test('two plans, a reviewer picks and lists problems, the writer fixes, the writer gets the plan', async () => {
  const calls = [];
  const second = good(); second.hook = 'दूसरा हुक';
  const writer = {generateJson: async (_i, input, label) => { calls.push(['writer', label]); if (label === PLAN_LABEL) return {plans: [good(), second]}; if (label === PLAN_FIX_LABEL) { assert.deepEqual(input.problems, ['scene 5: show the daughter waiting']); return {plan: {...input.plan, beats: input.plan.beats.map(b => b.scene === 5 ? {...b, event: 'daughter waits on stage'} : b)}}; } }};
  const reviewer = {generateJson: async (_i, input, label) => { calls.push(['reviewer', label]); assert.equal(input.plans.length, 2); return {scores: [6, 9], best: 1, why: 'clearer cause', problems: ['scene 5: show the daughter waiting']}; }};
  const r = await makeStoryPlan({writer, reviewer: () => reviewer, topic: 't', language: 'Hindi', maxSeconds: 90});
  assert.deepEqual(calls, [['writer', PLAN_LABEL], ['reviewer', PLAN_REVIEW_LABEL], ['writer', PLAN_FIX_LABEL]]);
  assert.equal(r.best, 1); assert.equal(r.plan.hook, 'दूसरा हुक'); assert.equal(r.fixed, true); assert.deepEqual(r.scores, [6, 9]);
  assert.equal(r.plan.beats[4].event, 'daughter waits on stage');
  const d = planDirective(r.plan);
  assert.match(d, /APPROVED STORY PLAN/); assert.match(d, /scene 5 \[turn\]: daughter waits on stage/); assert.match(d, /Use the hook exactly: "दूसरा हुक"/);
  assert.match(profileDirectives({storyPlan: r.plan, language: 'Hindi', content: {}}), /APPROVED STORY PLAN/);
  // A reviewer that fails: the app's own checks decide, no fix needed.
  const r2 = await makeStoryPlan({writer: {generateJson: async () => ({plans: [good()]})}, reviewer: {generateJson: async () => { throw new Error('402'); }}, topic: 't', maxSeconds: 90});
  assert.equal(r2.fixed, false); assert.deepEqual(r2.problems, []);
  await assert.rejects(makeStoryPlan({writer: {generateJson: async () => ({})}, topic: 't'}), /came back empty/);
});

test('the writer gets fewer rules with a plan, and two example scripts in Hindi', () => {
  assert.match(sceneRule(90, {planned: true}), /one scene per beat of the approved story plan/);
  assert.doesNotMatch(sceneRule(90, {planned: true}), /tell it in this order/);
  assert.match(sceneRule(90), /tell it in this order/);
  assert.match(exampleDirective({language: 'Hindi'}), /STYLE EXAMPLES.*never reuse their stories/s);
  assert.equal(exampleDirective({language: 'English'}), '');
  for (const e of HINDI_STORY_EXAMPLES) { assert.equal(e.scenes[0], e.hook); assert.ok(e.hook.split(/\s+/).length <= 9, e.hook); assert.ok(e.scenes.length === 9); }
});

test('a different AI reviews: the writer goes last', async () => {
  const E = id => ({id, name: id, make: () => ({generateJson: async () => ({by: id}), qualityCheck: async () => ({pass: true, by: id})})});
  assert.deepEqual(reviewerOrder([E('groq'), E('gemini')], 'groq').map(e => e.id), ['gemini', 'groq']);
  assert.deepEqual(reviewerOrder([E('groq')], 'groq').map(e => e.id), ['groq']);
  assert.deepEqual(reviewerOrder([E('groq'), E('gemini')], 'groq', E('deepseek')).map(e => e.id), ['deepseek', 'gemini', 'groq']);
  const chain = createFallbackProvider([E('groq'), E('gemini')], {progress: () => {}});
  await chain.generateJson('x', {}, 'story plan');
  assert.equal(chain.lastUsed, 'groq');
  assert.equal((await chain.reviewer().qualityCheck({})).by, 'gemini');
});

test('Telegram plan approval: message, buttons, wait time, switch', () => {
  const m = planMessage({plan: normalizePlan(good()), round: 2, waitMin: 20, review: {scores: [6, 9], fixed: true}});
  assert.match(m, /Story plan \(new plan 2\)<\/b>/); assert.match(m, /<b>Mistake<\/b>: never says no/); assert.match(m, /within 20 minutes it is used/);
  assert.deepEqual(planButtons('j1').flat().map(b => b.callback_data), ['g:j1:a', 'g:j1:n', 'g:j1:s']);
  assert.equal(planWaitMinutes({telegram: {}}), 20); assert.equal(planWaitMinutes({telegram: {planWaitMinutes: 500}}), 180);
  assert.equal(planApprovalOn({telegram: {enabled: true, commandsEnabled: true, approvePlans: true, chats: [{chatId: 1}]}}), true);
  assert.equal(planApprovalOn({telegram: {enabled: true, commandsEnabled: false, approvePlans: true, chats: [{chatId: 1}]}}), false);
  assert.ok(EVENTS.some(e => e.id === 'storyPlan'));
});

test('29 Dec: the quality check can have its own order, separate from writing', async () => {
  const E = id => ({id, name: id, make: () => ({generateJson: async () => ({by: id}), qualityCheck: async () => ({pass: true, by: id})})});
  const chain = createFallbackProvider([E('groq'), E('gemini')], {progress: () => {}, reviewerEntries: [E('deepseek'), E('groq')]});
  await chain.generateJson('x', {}, 'story generation');
  assert.equal(chain.lastUsed, 'groq', 'the writer is the writing order');
  assert.equal((await chain.reviewer().qualityCheck({})).by, 'deepseek', 'the check uses its own list');
});

import {storyChecklist as checklist29, HOOK_RULE as HOOK29, STORY_SHAPE as SHAPE29, NARRATION_RULE as NARR29, STORY_MUSTS as MUSTS29, applyQaChecks as apply29, qaPack as pack29} from '../src/utils/storyCraft.js';
import {planProblems as problems29, planDirective as directive29, normalizePlan as norm29} from '../src/utils/storyPlan.js';
test('29 Dec: hook hides the ending, the break moment is shown, one lesson, a sting, one voice, a sharp last line', () => {
  assert.match(HOOK29, /must NOT give away how the story ends/);
  assert.match(SHAPE29, /SHOW the exact moment the mistake turns into the loss/);
  assert.match(SHAPE29, /ONE specific painful detail/);
  assert.match(NARR29, /ONE voice/);
  assert.match(MUSTS29, /sharp callback/);
  assert.match(MUSTS29, /ONE lesson/);
  const c = checklist29();
  for (const k of ['n', 'o', 'p', 'q', 'r', 's']) assert.ok(c.includes(`(${k})`), k);
  const pack = pack29({});
  assert.deepEqual(pack.proofPoints, ['i', 'n', 'o', 'p']);
  assert.match(pack.json, /"proof":/);
  // A hook that tells the ending fails, even with a 100 from the AI.
  const ok = Object.fromEntries(pack.points.map(k => [k, 'ok']));
  const r = apply29({checks: {...ok, n: 'fail'}, pass: true, score: 100, notes: []}, pack);
  assert.equal(r.pass, false);
  // "none" as proof for (p) fails (p) whatever the verdict said.
  const r2 = apply29({checks: ok, proof: {p: 'none'}, pass: true, score: 100, notes: []}, pack);
  assert.equal(r2.checks.p, 'fail'); assert.equal(r2.pass, false);
  // The plan carries the break moment and the sting to the writer.
  const plan = norm29({hook: 'h', hookQuestion: 'q', mistake: 'm', breakMoment: 'he hints about the money, Mohan goes quiet', consequence: 'c', sting: 'new bike in a photo', lesson: 'l', beats: [{scene: 1, purpose: 'hook', event: 'e'}]});
  assert.ok(!problems29(plan).some(p => /breakMoment|sting/.test(p)));
  assert.match(directive29(plan), /Show this moment as a scene.*he hints about the money/);
  assert.match(directive29(plan), /Painful detail to include: new bike in a photo/);
});

test('29 Dec: bigger room for DeepSeek scripts and Gemini checks; Groq has no picture model now', async () => {
  const {outputCap, visionModelFor} = await import('../src/services/ai/openAICompatibleProvider.js');
  assert.equal(outputCap('https://api.deepseek.com', 'DeepSeek story generation', 2600), 12000);
  assert.equal(outputCap('https://api.deepseek.com', 'DeepSeek story generation text mode', 2600), 6000);
  assert.equal(outputCap('https://api.groq.com/openai/v1', 'Groq story generation', 2600), 6000);
  assert.equal(visionModelFor('Groq', {}), '');
  assert.equal(visionModelFor('Groq', {GROQ_VISION_MODEL: 'some/new-vision'}), 'some/new-vision');
});
