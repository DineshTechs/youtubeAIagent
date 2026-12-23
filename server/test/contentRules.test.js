import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanRulesInput, cleanSuggestion, suggestContentRules, contentRulesInstruction} from '../src/services/contentRules.js';

test('the niche is required; the form values are passed on cleaned', () => {
  assert.match(cleanRulesInput({niche: '  '}).error, /niche/);
  const {value} = cleanRulesInput({niche: 'Personal finance\nfor students', language: 'Hindi', targetAge: 'College students', contentFormat: 'Explainer'});
  assert.deepEqual([value.niche, value.language, value.audience, value.format], ['Personal finance for students', 'Hindi', 'College students', 'Explainer']);
});

test('the AI answer is cleaned: bullets, repeats and limits', () => {
  const out = cleanSuggestion({
    rules: ['1. Give one real example with numbers', '- Give one real example with numbers', '• Explain any term in plain words', ...Array.from({length: 20}, (_, i) => `Extra rule ${i}`)],
    avoidTopics: 'guaranteed returns\ncrypto tips\n',
    callToAction: '"Follow karo, roz ek naya money tip"',
    topicIdeas: [{topic: 'SIP kya hota hai'}, 'Emergency fund kitna ho']
  });
  assert.equal(out.rules[0], 'Give one real example with numbers');
  assert.equal(out.rules[1], 'Explain any term in plain words');
  assert.equal(out.rules.length, 10);
  assert.deepEqual(out.avoidTopics, ['guaranteed returns', 'crypto tips']);
  assert.equal(out.callToAction, 'Follow karo, roz ek naya money tip');
  assert.deepEqual(out.topicIdeas, ['SIP kya hota hai', 'Emergency fund kitna ho']);
  assert.throws(() => cleanSuggestion({rules: []}), /usable rules/);
});

test('the prompt forbids a sign-off, a character and another niche', () => {
  const p = contentRulesInstruction();
  assert.match(p, /sign-off/);
  assert.match(p, /character/);
  assert.match(p, /another niche/);
});

test('the script AI gets the profile; a slow AI gives a clear error', async () => {
  let seen;
  const provider = {generateJson: async (instruction, input, label) => { seen = {input, label}; return {rules: ['Use one example', 'Explain the why'], avoidTopics: [], callToAction: 'Follow', topicIdeas: []}; }};
  const out = await suggestContentRules({provider, profile: {niche: 'Space facts', language: 'English'}});
  assert.equal(seen.label, 'content-rules');
  assert.equal(seen.input.niche, 'Space facts');
  assert.equal(out.rules.length, 2);
  const slow = {generateJson: () => new Promise(() => {})};
  await assert.rejects(suggestContentRules({provider: slow, profile: {niche: 'x'}, timeoutMs: 30}), /too long/);
});

