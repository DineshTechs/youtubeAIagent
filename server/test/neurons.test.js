import test from 'node:test';
import assert from 'node:assert/strict';
import {imageNeurons, textNeurons, whisperNeurons, neuronUsd, neuronDayStart, FREE_NEURONS_PER_DAY} from '../src/utils/neurons.js';
import {recordNeurons, recordTokens, tokenLine, usageSummaryLine} from '../src/services/ai/tokenUsage.js';
import {aiEvents, usageJobScope} from '../src/services/ai/aiEvents.js';
import {usageHtml, formatMessage} from '../src/services/telegram/telegramFormat.js';
import {formatDailyReport} from '../src/utils/dailyReport.js';

test('neurons from Cloudflare rates', () => {
  assert.equal(Math.round(imageNeurons('@cf/black-forest-labs/flux-2-klein-4b', {width: 864, height: 1536})), 156, '6 tiles x 26.05');
  assert.equal(Math.round(imageNeurons('@cf/black-forest-labs/flux-2-klein-4b', {width: 864, height: 1536, refs: 2})), 167);
  assert.equal(Math.round(imageNeurons('@cf/black-forest-labs/flux-2-klein-9b', {width: 864, height: 1536, refs: 1})), 1727);
  assert.equal(Math.round(imageNeurons('@cf/black-forest-labs/flux-1-schnell')), 96);
  assert.equal(imageNeurons('gpt-image-2'), 0);
  assert.equal(Math.round(textNeurons('@cf/openai/gpt-oss-120b', 10000, 2000)), 455);
  assert.equal(textNeurons('llama-3.1-8b', 1000, 1000), 0, 'unknown model: not guessed');
  assert.equal(Math.round(whisperNeurons(90)), 70);
  assert.equal(neuronUsd(1000).toFixed(3), '0.011');
  assert.equal(neuronDayStart(new Date('2026-12-27T20:00:00+05:30')).toISOString(), '2026-12-27T00:00:00.000Z');
  assert.equal(FREE_NEURONS_PER_DAY, 10000);
});

test('neuron-only calls are counted for the job and logged', () => {
  const got = [];
  const on = e => got.push(e); aiEvents.on('usage', on);
  usageJobScope.run('job1', () => {
    recordNeurons({model: '@cf/black-forest-labs/flux-2-klein-4b', label: 'Cloudflare image', neurons: 156.3});
    recordNeurons({neurons: 0});
    recordTokens({provider: 'Cloudflare Workers AI', model: '@cf/openai/gpt-oss-120b', label: 'story generation', raw: {usage: {prompt_tokens: 10000, completion_tokens: 2000}}});
    recordTokens({provider: 'Groq', model: 'openai/gpt-oss-120b', label: 'story generation', raw: {usage: {prompt_tokens: 10000, completion_tokens: 2000}}});
  });
  aiEvents.off('usage', on);
  assert.equal(got.length, 3);
  assert.deepEqual([got[0].jobId, got[0].task, got[0].neurons, got[0].input], ['job1', 'Pictures', 156.3, 0]);
  assert.equal(Math.round(got[1].neurons), 455, 'Cloudflare text AI also in neurons');
  assert.equal(got[2].neurons, 0, 'other AIs: tokens only');
  assert.match(tokenLine(got[0]), /Neurons — Cloudflare Workers AI .*Pictures: ≈156 Cloudflare neurons/);
  assert.match(tokenLine(got[1]), /10,000 in \/ 2,000 out · ≈455 neurons/);
  assert.equal(usageSummaryLine({input: 12000, output: 3000, neurons: 1100.4, calls: 30}), '12,000 tokens in / 3,000 out · ≈1,100 Cloudflare neurons, over 30 AI calls');
});

test('video-ready message and daily report show tokens and neurons', () => {
  const u = {input: 12000, output: 3000, thinking: 0, calls: 30, neurons: 2150};
  assert.match(usageHtml(u), /12,000<\/b> tokens in .*≈2,150<\/b> Cloudflare neurons \(≈\$0\.024\) · 30 calls/);
  assert.match(formatMessage('ready', {title: 'T', usage: u}), /🤖 AI use/);
  assert.doesNotMatch(formatMessage('ready', {title: 'T'}), /AI use/);
  const r = formatDailyReport({made: 2, tokens: [{provider: 'Groq', input: 20000, output: 5000, calls: 20}, {provider: 'Cloudflare Workers AI', input: 0, output: 0, neurons: 3200, calls: 22}],
    perVideo: [{title: 'Video A', input: 10000, output: 2500, neurons: 1600}], cfNeuronsToday: 11200});
  assert.match(r, /AI use: <b>20,000<\/b> tokens in \/ <b>5,000<\/b> out · ⚡ <b>≈3,200<\/b> neurons over 42 calls/);
  assert.match(r, /Cloudflare Workers AI: ≈3,200 neurons/);
  assert.match(r, /🎬 Video A: 10,000 in \/ 2,500 out · ≈1,600 neurons/);
  assert.match(r, /≈11,200<\/b> of 10,000 free neurons — ≈1,200 over, ≈\$0\.013/);
  assert.match(formatDailyReport({cfNeuronsToday: 2500}), /2,500<\/b> of 10,000 free neurons \(25%\)/);
});

import {videoUsageFrom} from '../src/utils/videoUsage.js';
test('one video adds up every run, by task and by AI', () => {
  const u = videoUsageFrom({jobs: [{tokenUsage: {calls: 9}}, {tokenUsage: {calls: 3}}],
    byTask: [{_id: 'Pictures', calls: 10, neurons: 1563.4}, {_id: 'Script', calls: 2, input: 9000, output: 2500, thinking: 400}],
    byProvider: [{_id: {provider: 'Groq', model: 'openai/gpt-oss-120b'}, calls: 2, input: 9000, output: 2500}, {_id: {provider: 'Cloudflare Workers AI', model: '@cf/black-forest-labs/flux-2-klein-4b'}, calls: 10, neurons: 1563.4}]});
  assert.deepEqual(u.totals, {calls: 12, input: 9000, output: 2500, thinking: 400, neurons: 1563});
  assert.equal(u.attempts, 2);
  assert.deepEqual(u.byTask.map(r => r.task), ['Pictures', 'Script']);
  assert.equal(u.byProvider[1].neurons, 1563);
  // Older jobs: only the job totals.
  assert.deepEqual(videoUsageFrom({jobs: [{tokenUsage: {calls: 4, input: 100, output: 50, neurons: 0}}]}).totals, {calls: 4, input: 100, output: 50, thinking: 0, neurons: 0});
  assert.equal(videoUsageFrom({jobs: [{tokenUsage: {}}]}), null);
});
