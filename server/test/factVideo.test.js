import test from 'node:test';
import assert from 'node:assert/strict';
import {pexelsCandidates, pixabayCandidates, pickClip, queryLadder, cleanQuery, factSettingsOf, isFactStyle} from '../src/utils/stockClips.js';
import {sceneRule, qaPack, applyQaChecks, isFactProfile} from '../src/utils/storyCraft.js';
import {exampleDirective} from '../src/utils/storyExamples.js';
import {refillInstruction, needsRefill} from '../src/utils/topicQueue.js';
import {buildChannelProfile} from '../src/services/channelProfile.js';

const pexels = {videos: [
  {id: 1, duration: 3, url: 'p1', video_files: [{file_type: 'video/mp4', link: 'short.mp4', width: 1080, height: 1920}]},
  {id: 2, duration: 12, url: 'p2', video_files: [{file_type: 'video/mp4', link: 'land.mp4', width: 1920, height: 1080}, {file_type: 'video/mp4', link: 'tiny.mp4', width: 360, height: 640}]},
  {id: 3, duration: 9, url: 'p3', video_files: [{file_type: 'video/mp4', link: '4k.mp4', width: 2160, height: 3840}, {file_type: 'video/mp4', link: 'hd.mp4', width: 1080, height: 1920}]}
]};

test('stock clips: vertical HD first, too-short and tiny skipped, landscape last', () => {
  const c = pexelsCandidates(pexels, {minSeconds: 4});
  assert.deepEqual(c.map(x => x.url), ['hd.mp4', 'land.mp4']);
  assert.equal(c[0].id, 'pexels:3');
  const pb = pixabayCandidates({hits: [{id: 9, duration: 8, pageURL: 'x', videos: {large: {url: 'L.mp4', width: 1920, height: 1080}, medium: {url: 'M.mp4', width: 1280, height: 720}}}]}, {minSeconds: 4});
  assert.equal(pb[0].url, 'L.mp4'); assert.equal(pb[0].id, 'pixabay:9');
  assert.equal(pickClip(c, new Set(['pexels:3'])).url, 'land.mp4', 'a clip is not used twice in one video');
  assert.equal(pickClip(c, new Set(['pexels:3', 'pexels:2'])), null);
});

test('search phrases are plain English and get shorter when nothing is found', () => {
  assert.equal(cleanQuery('Octopus, underwater (deep sea)!'), 'octopus underwater deep sea');
  assert.deepEqual(queryLadder('honeybee on yellow flower'), ['honeybee on yellow flower', 'honeybee on yellow', 'honeybee on']);
  assert.deepEqual(queryLadder(''), []);
});

test('fact profiles have their own settings, script rules and check', () => {
  const series = {name: 'Science', niche: 'Amazing Science facts', language: 'Hindi', channelProfile: {content: {videoStyle: 'facts', durationSec: 90}, factVideo: {sources: ['pixabay'], aiFallback: false, minClipSeconds: 6}}};
  const p = buildChannelProfile(series);
  assert.equal(p.content.videoStyle, 'facts'); assert.ok(isFactProfile(p)); assert.ok(isFactStyle(p));
  assert.deepEqual(p.factVideo, {sources: ['pixabay'], aiFallback: false, minClipSeconds: 6, preferPortrait: true, aiOnly: false, scriptCheck: 'fact'});
  assert.equal(factSettingsOf({factVideo: {aiOnly: true}}).aiOnly, true, '"AI pictures only"');
  assert.equal(buildChannelProfile({name: 'K'}).content.videoStyle, 'story');
  assert.deepEqual(factSettingsOf({}).sources, ['pexels', 'pixabay']);
  const rule = sceneRule(90, {facts: true});
  assert.match(rule, /4-6 amazing facts/); assert.match(rule, /"stockQuery"/); assert.match(rule, /never invent numbers/);
  assert.doesNotMatch(rule, /at most two numbers/);
  const pack = qaPack(p);
  assert.match(pack.checklist, /every fact is TRUE/);
  const qa = applyQaChecks({checks: {a: 'fail', g: 'weak'}, pass: true, score: 95, notes: ['scene 3: the number is invented']}, pack);
  assert.equal(qa.pass, false); assert.equal(qa.score, 69);
  assert.equal(applyQaChecks({checks: {g: 'weak'}, pass: true, score: 100, notes: ['scene 2: add a stockQuery']}, pack).pass, true);
  assert.equal(exampleDirective(p), '', 'no story examples for fact videos');
  assert.match(refillInstruction({facts: true}), /fact channel/);
  assert.equal(needsRefill({topicIdeas: [], topicHistory: []}, {facts: true}), true, 'a new fact profile gets its first topics');
  assert.equal(needsRefill({topicIdeas: [], topicHistory: []}, {}), false);
});

import {revisionInstruction, applyRevision} from '../src/utils/scriptRevision.js';
import {FACT_CHECK_LABELS, FACT_POINTS, FACT_FAIL_POINTS} from '../src/utils/storyCraft.js';
test('fact videos: their own fix rules, search words kept, simple (MoneyPrinterTurbo) check option', () => {
  const f = revisionInstruction({facts: true});
  assert.match(f, /every fact is true and well established/); assert.match(f, /stockQuery/); assert.doesNotMatch(f, /core truth or lesson/);
  assert.match(revisionInstruction({}), /core truth or lesson/);
  const r = applyRevision({scenes: [{sceneNumber: 1, narration: 'a', stockQuery: 'octopus underwater'}]}, {scenes: [{sceneNumber: 1, narration: 'b'}]});
  assert.equal(r.story.scenes[0].stockQuery, 'octopus underwater', 'kept when the fix leaves it out');
  assert.equal(applyRevision({scenes: [{sceneNumber: 1, narration: 'a', stockQuery: 'x'}]}, {scenes: [{sceneNumber: 1, narration: 'b', stockQuery: 'deep sea'}]}).story.scenes[0].stockQuery, 'deep sea');
  assert.equal(factSettingsOf({}).scriptCheck, 'fact');
  assert.equal(factSettingsOf({factVideo: {scriptCheck: 'simple'}}).scriptCheck, 'simple');
  assert.deepEqual(FACT_CHECK_LABELS.map(l => l[0]), FACT_POINTS);
  assert.deepEqual(FACT_CHECK_LABELS.filter(l => l[2]).map(l => l[0]), FACT_FAIL_POINTS);
});
