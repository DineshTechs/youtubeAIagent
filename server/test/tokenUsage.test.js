// 26 Dec 2026: input / output tokens of every AI call, wherever it is made.
import test from 'node:test';
import assert from 'node:assert/strict';
import {tokenUsageFrom, taskOf, recordTokens, tokenLine} from '../src/services/ai/tokenUsage.js';
import {aiEvents, progressScope, usageJobScope} from '../src/services/ai/aiEvents.js';
import {compatibleProvider, providerNameFor} from '../src/services/ai/openAICompatibleProvider.js';

test('token counts are read from every API format in use', () => {
  assert.deepEqual(tokenUsageFrom({usage: {prompt_tokens: 1200, completion_tokens: 800, completion_tokens_details: {reasoning_tokens: 300}}}), {input: 1200, output: 800, thinking: 300});
  assert.deepEqual(tokenUsageFrom({usage: {input_tokens: 50, output_tokens: 20}}), {input: 50, output: 20, thinking: 0});
  assert.deepEqual(tokenUsageFrom({usageMetadata: {promptTokenCount: 3000, candidatesTokenCount: 1500, thoughtsTokenCount: 700}}), {input: 3000, output: 1500, thinking: 700});
  assert.equal(tokenUsageFrom({choices: []}), null, 'no usage reported: nothing recorded');
  assert.equal(tokenUsageFrom(null), null);
});

test('each call gets its task, and the job or test it belongs to', async () => {
  assert.equal(taskOf('Gemini story generation'), 'Script');
  assert.equal(taskOf('Groq yt-seo'), 'YouTube Skills');
  assert.equal(taskOf('Sarvam AI quality check'), 'Quality check');
  assert.equal(taskOf('Gemini picture check'), 'Picture check');
  assert.equal(taskOf('Cloudflare Workers AI visual director'), 'Picture plan');
  assert.equal(taskOf('Gemini tts'), 'Voice');
  const seen = [];
  const on = e => seen.push(e);
  aiEvents.on('usage', on);
  await usageJobScope.run('job42', async () => recordTokens({provider: 'Gemini', model: 'gemini-3.8-flash', label: 'Gemini story generation', raw: {usageMetadata: {promptTokenCount: 10, candidatesTokenCount: 5}}}));
  await progressScope.run('t1', async () => recordTokens({provider: 'Groq', label: 'Groq quality check', raw: {usage: {prompt_tokens: 7, completion_tokens: 3}}}));
  recordTokens({provider: 'X', label: 'x', raw: {}});
  aiEvents.off('usage', on);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].jobId, 'job42');
  assert.equal(seen[0].task, 'Script');
  assert.equal(seen[1].testId, 't1');
  assert.equal(tokenLine(seen[0]), 'Tokens — Gemini (gemini-3.8-flash), Script: 10 in / 5 out.');
});

test('OpenAI-compatible providers (Sarvam, Groq…) record what the API reports', async () => {
  assert.equal(providerNameFor('https://api.sarvam.ai/v1'), 'Sarvam AI');
  assert.equal(providerNameFor('https://api.groq.com/openai/v1'), 'Groq');
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({usage: {prompt_tokens: 2100, completion_tokens: 950}, choices: [{message: {content: '{"title":"t","scenes":[{"sceneNumber":1,"narration":"एक"}]}'}}]}), {status: 200});
  const seen = [];
  const on = e => seen.push(e);
  aiEvents.on('usage', on);
  try {
    const p = compatibleProvider({name: 'Sarvam AI', apiKey: 'k', baseUrl: 'https://api.sarvam.ai/v1', model: 'sarvam-105b'});
    await p.generateStory({series: {name: 'K', premise: 'x'}, channelProfile: {language: 'Hindi'}, topic: 't', durationSec: 60});
  } finally { globalThis.fetch = realFetch; aiEvents.off('usage', on); }
  assert.deepEqual(seen.map(e => [e.provider, e.model, e.task, e.input, e.output]), [['Sarvam AI', 'sarvam-105b', 'Script', 2100, 950]]);
});
