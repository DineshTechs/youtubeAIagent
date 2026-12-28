// 26 Dec 2026: Sarvam's thinking used up max_tokens and cut the script off after the title.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compatibleProvider} from '../src/services/ai/openAICompatibleProvider.js';

const args = {series: {name: 'K', premise: 'x'}, channelProfile: {language: 'Hindi'}, topic: 't', durationSec: 60};
const answer = (content, finish = 'stop') => new Response(JSON.stringify({usage: {prompt_tokens: 10, completion_tokens: 1800}, choices: [{finish_reason: finish, message: {content}}]}), {status: 200});
async function withFetch(replies, fn) {
  const bodies = [], real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { bodies.push(JSON.parse(init.body)); return replies.shift()(); };
  try { return {result: await fn(), bodies}; } catch (e) { return {error: e, bodies}; } finally { globalThis.fetch = real; }
}
const sarvam = () => compatibleProvider({name: 'Sarvam AI', apiKey: 'k', baseUrl: 'https://api.sarvam.ai/v1', model: 'sarvam-105b', textSettings: {maxOutputTokens: 1800}});

test('Sarvam scripts get room (plan limit 4096) and short thinking; the retry turns thinking off', async () => {
  const cut = '{"title":"मेहनत का कोई शॉर्टकट नहीं होता","searchPhrase":"मे';
  const {result, bodies} = await withFetch([
    () => answer(cut, 'length'),
    () => answer('{"title":"t","scenes":[{"sceneNumber":1,"narration":"मनोज ने सब गँवा दिया"}]}')
  ], () => sarvam().generateStory(args));
  assert.equal(result.scenes[0].narration, 'मनोज ने सब गँवा दिया');
  assert.deepEqual(bodies.map(b => [b.max_tokens, b.reasoning_effort]), [[4096, 'low'], [4096, null]]);
});

test('a script still cut off says so plainly', async () => {
  const cut = '{"title":"t","searchPhrase":"मे';
  const {error} = await withFetch([() => answer(cut, 'length'), () => answer(cut, 'length')], () => sarvam().generateStory(args));
  assert.match(error.message, /cut off at the output limit \(4096 tokens, thinking included\)/);
});

test('other Sarvam calls run without thinking; other providers get no Sarvam field', async () => {
  const {bodies} = await withFetch([() => answer('{"pass":true,"score":90,"notes":[]}'), () => answer('{"pass":true,"score":90,"notes":[]}')], async () => {
    await sarvam().qualityCheck({story: {scenes: []}, series: {}});
    await compatibleProvider({name: 'Groq', apiKey: 'k', baseUrl: 'https://api.groq.com/openai/v1', model: 'm'}).qualityCheck({story: {scenes: []}, series: {}});
  });
  assert.equal(bodies[0].reasoning_effort, 'low', '28 Dec: the quality check thinks too');
  assert.equal(bodies[1].reasoning_effort, 'low', 'Groq keeps its own low reasoning (high only for gpt-oss quality checks)');
  assert.equal(bodies[1].reasoning_format, 'hidden');
});

test('a cut-off answer in another task is not repeated with the same limit', async () => {
  const {error, bodies} = await withFetch([() => answer('{"tags":["a"', 'length')], () => sarvam().generateJson('x', {}, 'yt-seo'));
  assert.equal(bodies.length, 1);
  assert.match(error.message, /cut off at the output limit/);
});
