import test from 'node:test';
import assert from 'node:assert/strict';
import {genderVoice, providerKnowsGender} from '../src/utils/voiceGender.js';
import {autopilotProblems} from '../src/services/autopilot/autopilotRules.js';

test('a backup provider keeps the profile\'s narrator gender', () => {
  assert.equal(genderVoice('google', 'male', 'Hindi'), 'hi-IN-Wavenet-B');
  assert.equal(genderVoice('google', 'female', 'Hindi'), 'hi-IN-Wavenet-A');
  assert.equal(genderVoice('azure', 'male', 'English'), 'en-IN-PrabhatNeural');
  assert.equal(genderVoice('groq', 'male', 'Hindi'), 'daniel');
  assert.equal(genderVoice('google', '', 'Hindi'), '');
  assert.equal(genderVoice('aiawaaz', 'male', 'Hindi'), '');
  assert.ok(providerKnowsGender('google')); assert.ok(!providerKnowsGender('elevenlabs'));
});

test('Autopilot holds a video spoken by a backup voice it could not match', () => {
  const base = {status: 'AWAITING_APPROVAL', qa: {pass: true, score: 90, checks: []}, renderPath: '/x.mp4'};
  const settings = {minQaScore: 70, checkNarration: true, blockStaleImages: false};
  assert.deepEqual(autopilotProblems(base, settings), []);
  const unmatched = {...base, narrationVoice: {backup: true, genderKept: false, provider: 'google', providerName: 'Google Cloud TTS', voice: 'hi-IN-Wavenet-A', mainProvider: 'AI Awaaz (MCP)', mainError: 'AI Awaaz (MCP): AI Awaaz V3 comes with the ₹1,499 plan and above.'}};
  const p = autopilotProblems(unmatched, settings);
  assert.equal(p.length, 1); assert.match(p[0], /backup Google Cloud TTS .* AI Awaaz \(MCP\) failed: AI Awaaz V3 comes with/);
  assert.deepEqual(autopilotProblems({...base, narrationVoice: {...unmatched.narrationVoice, genderKept: true}}, settings), []);
});
