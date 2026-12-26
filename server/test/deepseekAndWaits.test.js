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
  assert.equal(bodies[0].max_tokens, 6000);
  assert.deepEqual(bodies[1].thinking, {type: 'disabled'});
  assert.deepEqual(bodies[2].thinking, {type: 'disabled'});
  assert.equal(bodies[2].reasoning_effort, undefined);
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
