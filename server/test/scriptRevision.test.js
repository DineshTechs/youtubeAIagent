// 27 Dec 2026: a failed quality check gets the same script fixed (not a new story), then a recheck.
import test from 'node:test';
import assert from 'node:assert/strict';
import {applyRevision, reviseScript, revisionInstruction, revisionInput, revisionRecheck, REVISION_LABEL} from '../src/utils/scriptRevision.js';
import {sceneRule} from '../src/utils/storyCraft.js';

const LINES = ['रवि के पिता अचानक बीमार पड़े और उन्हें रात में ही शहर के अस्पताल ले जाना पड़ा, क्योंकि गाँव में कोई डॉक्टर नहीं था।', 'उसने सबसे पहले अपने चाचा को फोन किया, जिनकी शादी में उसने पूरे बीस हज़ार रुपये दिए थे, लेकिन घंटी बजती रही।', 'फिर बचपन के दोस्त ने कहा कि वह अभी बहुत व्यस्त है, इसलिए कल शाम तक कुछ नहीं कर पाएगा।', 'तभी पड़ोस की बूढ़ी अम्मा चुपचाप आईं और अपनी जमा पूँजी रवि के हाथ में रखकर बोलीं कि बेटा घबराना मत।', 'उस रात रवि समझ गया कि रिश्ते शब्दों से नहीं, मुश्किल वक्त में दिखाए गए साथ से पहचाने जाते हैं।'];
const told = n => LINES[n - 1];
const STORY = {title: 'मुसीबत में अपना कौन', hook: 'मुसीबत में कौन अपना है?', searchPhrase: 'मुसीबत में अपना', scenes: [1, 2, 3, 4, 5].map(n => ({sceneNumber: n, durationSec: 8, narration: n === 1 ? 'मुसीबत में कौन अपना है? ' + told(n) : told(n), visualPrompt: `scene ${n} picture`, onScreenText: '', characters: ['Ravi']}))};
const PROBLEMS = ['Missing explicit harsh truth statement in one sentence', 'Repetition of hook in narration'];

test('the script AI is told the quality rules up front', () => {
  const r = sceneRule(60);
  assert.match(r, /never repeat or reword it right after it \(not in the next sentence or the next scene\)/);
  assert.match(r, /bringing the hook back at the end as the moral of the story is good and allowed/);
  assert.match(r, /state the core truth or lesson plainly in exactly one sentence/);
  assert.match(r, /end with a practical takeaway/);
});

test('the fix request names the problems and asks to keep the story', () => {
  const ins = revisionInstruction({language: 'Hindi', maxSeconds: 60});
  assert.match(ins, /Fix every listed problem with the smallest changes/);
  assert.match(ins, /Keep everything that already works: the same story/);
  assert.match(ins, /about 138 spoken words at most/);
  const input = revisionInput(STORY, PROBLEMS);
  assert.deepEqual(input.problems, PROBLEMS);
  assert.equal(input.scenes.length, 5);
  assert.match(revisionRecheck(PROBLEMS), /revised to fix: Missing explicit harsh truth/);
});

test('the fixed script keeps title, search phrase and each scene\'s other fields', () => {
  const answer = {hook: 'मुसीबत में कौन अपना है?', scenes: STORY.scenes.map((s, i) => ({sceneNumber: s.sceneNumber, narration: i === 3 ? 'कड़वी सच्चाई यह है कि मुसीबत में वही साथ देता है जिसने कभी कुछ माँगा नहीं।' : s.narration}))};
  const r = applyRevision(STORY, answer);
  assert.equal(r.ok, true);
  assert.equal(r.story.title, STORY.title);
  assert.equal(r.story.searchPhrase, STORY.searchPhrase);
  assert.equal(r.story.scenes[3].narration.startsWith('कड़वी सच्चाई'), true);
  assert.equal(r.story.scenes[3].visualPrompt, 'scene 4 picture', 'picture kept when the AI left it out');
  assert.deepEqual(r.story.scenes[2].characters, ['Ravi']);
  assert.equal(r.story.script.includes('कड़वी सच्चाई'), true);
  assert.equal(applyRevision(STORY, {scenes: []}).ok, false);
  assert.equal(applyRevision(STORY, {scenes: [{sceneNumber: 1, narration: ''}]}).ok, false);
  assert.equal(applyRevision(STORY, {story: {scenes: answer.scenes}}).ok, true, 'nested answer accepted');
});

test('reviseScript asks the AI once; an unusable or failed answer keeps the old script', async () => {
  const calls = [];
  const good = {generateJson: async (ins, input, label) => { calls.push({input, label}); return {hook: STORY.hook, scenes: STORY.scenes.map(s => ({sceneNumber: s.sceneNumber, narration: s.narration}))}; }};
  const r = await reviseScript({provider: good, story: STORY, problems: PROBLEMS, language: 'Hindi', maxSeconds: 60});
  assert.equal(r.revised, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].label, REVISION_LABEL);
  assert.deepEqual(calls[0].input.problems, PROBLEMS);
  const junk = await reviseScript({provider: {generateJson: async () => ({scenes: [{sceneNumber: 1, narration: 'हाँ'}]})}, story: STORY, problems: PROBLEMS, language: 'Hindi', maxSeconds: 60});
  assert.equal(junk.revised, false);
  assert.match(junk.why, /unusable/);
  assert.equal(junk.story, STORY);
  const broke = await reviseScript({provider: {generateJson: async () => { throw new Error('429 busy'); }}, story: STORY, problems: PROBLEMS, language: 'Hindi', maxSeconds: 60});
  assert.match(broke.why, /could not fix it \(429 busy\)/);
  assert.equal((await reviseScript({provider: {}, story: STORY, problems: PROBLEMS})).revised, false);
});
