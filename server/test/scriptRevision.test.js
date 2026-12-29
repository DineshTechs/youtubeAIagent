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

import {polishScript, POLISH_LABEL, revisionInstruction as ri2} from '../src/utils/scriptRevision.js';
import {storyChecklist as sc2, STORY_SHAPE as SS2, NARRATION_RULE as NR2, HOOK_RULE as HR2} from '../src/utils/storyCraft.js';

test('28 Dec: the story must prove its lesson, hook must make viewers curious, few numbers, a consequence', () => {
  const c = sc2();
  assert.match(c, /\(i\) the lesson FOLLOWS FROM THE STORY/);
  assert.match(c, /Set "pass" to false if \(b\), \(d\), \(e\), \(f\), \(g\), \(i\), \(m\), \(n\), \(o\) or \(p\) fails/);
  assert.match(c, /\(j\), \(k\), \(l\), \(q\), \(r\) or \(s\) is weak, write a note/);
  assert.match(c, /give 100 only when there are no notes/);
  assert.match(SS2, /CAUSED by the choice, habit or mistake the lesson is about/);
  assert.match(SS2, /\(5\) what it cost them/);
  assert.match(NR2, /at most two numbers/);
  assert.match(HR2, /makes the viewer want to know what happened/);
  assert.match(ri2({polish: true}), /passed its quality check, but the reviewer asked/);
  assert.match(ri2({}), /failed its quality check/);
});

const POLISH_LINES = ['राजेश के पास पैसे थे, फिर भी उसका सपना टूट गया, और इसकी वजह कोई और नहीं बल्कि वह खुद था।',
  'दृश्य दो में राजेश एक छोटे शहर का डिज़ाइनर था, जो हर शाम दोस्तों से कहता कि अगले साल अपना स्टूडियो खोलेगा।',
  'उसका दोस्त अमन उसी समय से छोटे छोटे काम लेने लगा, क्योंकि उसे पता था कि ग्राहक धीरे धीरे बनते हैं।',
  'राजेश हर बार यही सोचता रहा कि अभी सही समय नहीं आया, क्योंकि उसे डर था कि लोग उसकी गलती पर हँसेंगे।',
  'फिर अचानक कंपनी ने छंटनी कर दी, और अमन के पास पहले से ग्राहक थे जबकि राजेश के पास कोई नहीं था।',
  'छह महीने बाद उसकी आधी से ज़्यादा बचत किराए में चली गई, और स्टूडियो सिर्फ़ एक सपना रह गया।',
  'कड़वा सच यह है कि सही समय का इंतज़ार करने वालों का समय कभी नहीं आता, इसलिए आज ही पहला छोटा कदम उठाइए।'];
const passedStory = () => ({title: 'T', hook: 'राजेश के पास पैसे थे, फिर भी सपना टूटा', scenes: POLISH_LINES.map((narration, i) => ({sceneNumber: i + 1, narration, visualPrompt: `scene ${i + 1}`}))});
test('a passed script with notes is improved and kept only if it passes again', async () => {
  const story = passedStory();
  let label = '';
  const provider = {generateJson: async (_i, input, l) => { label = l; return {hook: input.hook, scenes: input.scenes.map(s => ({...s, narration: s.narration.replace('दृश्य दो', 'हिस्से दो')}))}; }};
  const after = [];
  const ok = await polishScript({provider, story, qa: {pass: true, score: 85, notes: ['scene 1: hook is vague']}, language: 'Hindi', maxSeconds: 90,
    after: s => after.push(s.title), check: async (_s, focus) => { assert.match(focus, /hook is vague/); return {pass: true, score: 95, notes: []}; }});
  assert.equal(ok.polished, true); assert.equal(ok.qa.score, 95); assert.equal(label, POLISH_LABEL); assert.deepEqual(after, ['T']);
  assert.match(ok.story.scenes[1].narration, /हिस्से दो/); assert.match(story.scenes[1].narration, /दृश्य दो/, 'original untouched');
  const kept = await polishScript({provider, story, qa: {pass: true, score: 85, notes: ['x']}, language: 'Hindi', maxSeconds: 90, check: async () => ({pass: false, score: 60, notes: ['new problem']})});
  assert.equal(kept.polished, false); assert.equal(kept.story, story); assert.equal(kept.qa.score, 85); assert.match(kept.why, /passed script is kept/);
  const none = await polishScript({provider, story, qa: {pass: true, score: 100, notes: []}, check: async () => { throw new Error('should not run'); }});
  assert.equal(none.polished, false);
  const failed = await polishScript({provider, story, qa: {pass: false, notes: ['x']}, check: async () => { throw new Error('should not run'); }});
  assert.equal(failed.polished, false, 'failed scripts go to the fix rounds, not here');
  const broken = await polishScript({provider: {generateJson: async () => { throw new Error('rate limit'); }}, story, qa: {pass: true, notes: ['x']}, language: 'Hindi', maxSeconds: 90, check: async () => ({pass: true})});
  assert.equal(broken.polished, false); assert.equal(broken.story, story);
});
