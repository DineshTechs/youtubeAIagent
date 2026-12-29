// 26 Dec 2026: DeepSeek as a script AI, and waiting out Groq's per-minute limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compatibleProvider, _setSleep, RATE_LIMIT_WAITS} from '../src/services/ai/openAICompatibleProvider.js';
import {TEXT_CATALOG, COMPATIBLE_PROVIDERS} from '../src/services/ai/textKeys.js';
import {aiEvents} from '../src/services/ai/aiEvents.js';

const args = {series: {name: 'K', premise: 'x'}, channelProfile: {language: 'Hindi'}, topic: 't', durationSec: 60};
const STORY = '{"title":"t","scenes":[{"sceneNumber":1,"narration":"मनोज ने सब गँवा दिया"}]}';
const ok = content => () => new Response(JSON.stringify({usage: {prompt_tokens: 10, completion_tokens: 20}, choices: [{finish_reason: 'stop', message: {content}}]}), {status: 200});
const limited = message => () => new Response(JSON.stringify({error: {message, type: 'tokens', code: 'rate_limit_exceeded'}}), {status: 429});
async function run(replies, fn) {
  const bodies = [], waits = [], real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { bodies.push(JSON.parse(init.body)); return replies.shift()(); };
  _setSleep(async ms => { waits.push(ms); });
  try { return {result: await fn(), bodies, waits}; } catch (error) { return {error, bodies, waits}; }
  finally { globalThis.fetch = real; _setSleep(ms => new Promise(r => setTimeout(r, ms))); }
}
const groq = () => compatibleProvider({name: 'Groq', apiKey: 'k', baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b'});
const tpm = (used, requested, secs) => `Rate limit reached for model \`openai/gpt-oss-120b\` in organization org_1 service tier on_demand on tokens per minute (TPM): Limit 8000, Used ${used}, Requested ${requested}. Please try again in ${secs}s. Need more tokens? Upgrade to Dev Tier today.`;

test('DeepSeek is a script AI with its OpenAI-style address and cheap model', () => {
  const d = TEXT_CATALOG.deepseek;
  assert.equal(d.baseUrl, 'https://api.deepseek.com');
  assert.equal(d.model, 'deepseek-flash');
  assert.equal(d.envKey, 'DEEPSEEK_API_KEY');
  assert.equal(d.free, false, 'paid: used only once added to the order');
  assert.ok(COMPATIBLE_PROVIDERS.includes('deepseek'));
});

test('DeepSeek: short thinking for scripts, thinking off for other calls and for a cut-off retry', async () => {
  const ds = () => compatibleProvider({name: 'DeepSeek', apiKey: 'k', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash'});
  const cut = () => new Response(JSON.stringify({usage: {}, choices: [{finish_reason: 'length', message: {content: '{"title":"t","searchPhrase":"मे'}}]}), {status: 200});
  const {result, bodies} = await run([cut, ok(STORY), ok('{"pass":true,"score":90,"notes":[]}')], async () => {
    const story = await ds().generateStory(args);
    await ds().qualityCheck({story, series: {}});
    return story;
  });
  assert.equal(result.scenes.length, 1);
  assert.deepEqual(bodies[0].thinking, {type: 'enabled'});
  assert.equal(bodies[0].reasoning_effort, 'low');
  assert.equal(bodies[0].max_tokens, 12000);
  assert.deepEqual(bodies[1].thinking, {type: 'disabled'});
  // 28 Dec 2026: the quality check thinks too (it has to catch the writer's mistakes).
  assert.deepEqual(bodies[2].thinking, {type: 'enabled'});
  assert.equal(bodies[2].max_tokens, 5000);
});

test('Groq at its per-minute limit: waits as long as it says, then succeeds', async () => {
  const seen = []; const on = e => seen.push(e.message); aiEvents.on('progress', on);
  const {result, waits} = await run([limited(tpm(6500, 4000, '19.4')), ok(STORY)], () => groq().generateStory(args));
  aiEvents.off('progress', on);
  assert.equal(result.scenes.length, 1);
  assert.deepEqual(waits, [19900]);
  assert.ok(seen.some(m => /Groq is at its per-minute limit; waiting 20s and trying again \(1 of 2\)/.test(m)));
});

test('a second refusal waits at least 30 s; a request bigger than the limit gets a smaller answer allowance', async () => {
  const {result, bodies, waits} = await run([limited(tpm(0, 9466, '1.2')), limited(tpm(2000, 8800, '2')), ok(STORY)], () => groq().generateStory(args));
  assert.equal(result.scenes.length, 1);
  assert.deepEqual(waits, [RATE_LIMIT_WAITS.firstMinMs, RATE_LIMIT_WAITS.secondMinMs]);
  assert.equal(bodies[0].max_tokens, 6000);
  assert.equal(bodies[1].max_tokens, 6000 - 1466 - 300);
  assert.equal(bodies[2].max_tokens, 4234 - 800 - 300);
});

test('a daily limit is not waited out; still limited after two waits says so', async () => {
  const daily = await run([limited('Rate limit reached for model on tokens per day (TPD): Limit 200000, Used 199000, Requested 4000. Please try again in 7m12s.')], () => groq().generateStory(args));
  assert.deepEqual(daily.waits, []);
  assert.match(daily.error.message, /Groq's daily limit is used up; trying the next AI/);
  const still = await run([limited(tpm(7000, 4000, '5')), limited(tpm(7000, 4000, '5')), limited(tpm(7000, 4000, '5'))], () => groq().generateStory(args));
  assert.equal(still.waits.length, 2);
  assert.match(still.error.message, /still at its per-minute limit after waiting twice/);
});

test('error messages carry the AI\'s own words, not cut-off JSON', async () => {
  const {error} = await run([() => new Response(JSON.stringify({message: 'Payment required to access this resource. Visit your billing tab.', type: 'payment_required_error'}), {status: 402})], () => compatibleProvider({name: 'Cerebras', apiKey: 'k', baseUrl: 'https://api.cerebras.ai/v1', model: 'gpt-oss-120b'}).generateStory(args));
  assert.match(error.message, /request failed \(402\): Payment required to access this resource/);
});

import {applyQaChecks, storyChecklist as qaList, QA_JSON} from '../src/utils/storyCraft.js';
test('28 Dec: Groq gpt-oss checks scripts with high reasoning, answers every point, and cannot pass a failed point', async () => {
  const answer = JSON.stringify({checks: {a: 'ok', b: 'ok', c: 'ok', d: 'ok', e: 'ok', f: 'ok', g: 'ok', h: 'weak', i: 'fail', j: 'ok', k: 'ok', l: 'ok', m: 'fail'}, pass: true, score: 100, notes: ['scene 8: the mother died in scene 6 but Arjun visits माँ‑बाप every Sunday']});
  const {result, bodies} = await run([ok(answer)], () => groq().qualityCheck({story: {scenes: [{sceneNumber: 1, narration: 'x'}]}, series: {}}));
  assert.equal(bodies[0].reasoning_effort, 'high');
  assert.equal(bodies[0].max_tokens, 5000);
  const prompt = bodies[0].messages[1].content;
  assert.match(prompt, /decide each point \(a\)-\(s\) one by one/);
  assert.match(prompt, /"checks":\{"a":"ok"/);
  assert.doesNotMatch(prompt, /"score":100/, 'no example score to copy');
  assert.equal(result.pass, false, 'marked (i) and (m) as failed');
  assert.equal(result.score, 65, '100 - 2x15 - 5');
  assert.match(qaList(), /\(m\) everything is CONSISTENT/);
  assert.match(qaList(), /\(i\), \(m\), \(n\), \(o\) or \(p\) fails/);
  assert.match(QA_JSON, /"m":"ok"/);
});

test('verdicts decide pass and score; old-style answers are left alone', () => {
  assert.deepEqual(applyQaChecks({pass: true, score: 100, notes: []}), {pass: true, score: 100, notes: []});
  const allOk = applyQaChecks({checks: Object.fromEntries('abcdefghijklm'.split('').map(k => [k, 'ok'])), pass: true, score: 100, notes: []});
  assert.equal(allOk.pass, true); assert.equal(allOk.score, 100);
  const weak = applyQaChecks({checks: {j: 'weak', k: 'Weak'}, pass: true, score: 100, notes: ['scene 1: vague hook', 'scene 3: four numbers']});
  assert.equal(weak.pass, true); assert.equal(weak.score, 90, 'notes cost points');
  const lowOwn = applyQaChecks({checks: {j: 'weak'}, pass: true, score: 80, notes: ['x']});
  assert.equal(lowOwn.score, 80, 'the lower of the two scores');
  const failNoNote = applyQaChecks({checks: {m: 'FAIL'}, pass: true, score: 95, notes: []});
  assert.equal(failNoNote.pass, false); assert.ok(failNoNote.score <= 69); assert.match(failNoNote.notes[0], /\(m\)/);
  const cFail = applyQaChecks({checks: {c: 'fail'}, pass: true, score: 90, notes: ['no concrete detail']});
  assert.equal(cFail.pass, true, '(c) alone does not fail'); assert.equal(cFail.score, 85);
  assert.equal(applyQaChecks({checks: {b: 'ok'}, pass: false, score: 40, notes: ['unsafe']}).pass, false, 'the AI can still fail it for safety');
});

// 29 Dec 2026: the Test tab's quality check failed with Groq's "Failed to validate JSON" right after a per-minute wait.
const rejected = generation => () => new Response(JSON.stringify({error: {message: "Failed to validate JSON. Please adjust your prompt. See 'failed_generation' for more details.", type: 'invalid_request_error', code: 'json_validate_failed', ...(generation !== undefined ? {failed_generation: generation} : {})}}), {status: 400});
const QA_OK = JSON.stringify({checks: {a: 'ok'}, pass: true, score: 92, notes: ['scene 2: small thing']});
test('a JSON answer Groq refused is repaired from what the model wrote', async () => {
  const {result, bodies} = await run([rejected(QA_OK.replace('}', '},').replace(',,', ','))], () => groq().qualityCheck({story: {scenes: [{sceneNumber: 1, narration: 'x'}]}, series: {}}));
  assert.equal(bodies.length, 1, 'no second request');
  assert.equal(result.score, 92);
});
test('after a per-minute wait, a refused JSON answer gets the text-mode try instead of failing', async () => {
  const {result, bodies} = await run([limited('Rate limit reached for model in organization on tokens per minute (TPM): Limit 8000, Used 7000, Requested 3000. Please try again in 1s.'), rejected(), ok(QA_OK)], () => groq().qualityCheck({story: {scenes: [{sceneNumber: 1, narration: 'x'}]}, series: {}}));
  assert.equal(bodies.length, 3);
  assert.equal(bodies[2].response_format, undefined, 'third call is text mode');
  assert.equal(result.pass, true);
});

test('29 Dec: YouTube Skills answers keep their bigger output limits over the 2600 Settings limit', async () => {
  const { outputCap } = await import('../src/services/ai/openAICompatibleProvider.js');
  assert.equal(outputCap('https://api.deepseek.com', 'DeepSeek yt-script', 2600), 5000);
  assert.equal(outputCap('https://api.deepseek.com', 'DeepSeek yt-package', 2600), 6000);
  assert.equal(outputCap('https://api.deepseek.com', 'DeepSeek seo', 2600), 2600, 'other tasks keep the Settings limit');
  assert.equal(outputCap('https://api.sarvam.ai', 'Sarvam yt-package', 2600), 4096, 'Sarvam plan limit still applies');
});
