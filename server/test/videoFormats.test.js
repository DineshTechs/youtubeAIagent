// The four new video formats (30 Dec 2026) plus amazing facts: rules, checks, quiz layout,
// topic labels and the rotating topic queue.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FORMATS, FORMAT_KEYS, formatKeyOf, cleanFormats, topicFormat, labelTopic, isCountdown, formatChecklist} from '../src/utils/videoFormats.js';
import {sceneRule, qaPack, applyQaChecks} from '../src/utils/storyCraft.js';
import {revisionInstruction} from '../src/utils/scriptRevision.js';
import {scriptShape, scriptJunk} from '../src/utils/scriptShape.js';
import {refillInstruction, cleanNewTopics} from '../src/utils/topicQueue.js';
import {factSettingsOf} from '../src/utils/stockClips.js';

test('five formats, each with its own rules and a 7-point check', () => {
  assert.deepEqual(FORMAT_KEYS, ['facts', 'truths', 'money', 'history', 'quiz']);
  for (const k of FORMAT_KEYS) {
    const f = FORMATS[k];
    assert.equal(f.checks.length, 7, k); assert.deepEqual(f.checks.map(c => c[0]), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    assert.ok(f.checks[0][2] && f.checks[4][2], `${k}: truth and grammar always fail a script`);
    assert.match(sceneRule(90, {format: k}), /stockQuery/);
    assert.match(formatChecklist(k), new RegExp(`CHECK THIS ${f.name.toUpperCase()} VIDEO SCRIPT`));
  }
  assert.match(sceneRule(90, {format: 'truths'}), /never invent studies, statistics or "psychologists say"/);
  assert.match(sceneRule(90, {format: 'money'}), /never name a stock, fund, coin, app, bank or company/);
  assert.match(sceneRule(90, {format: 'money'}), /सामान्य जानकारी है/);
  assert.match(sceneRule(90, {format: 'history'}), /legend is a legend/);
  assert.match(sceneRule(90, {format: 'quiz'}), /^exactly 8 scenes/);
  assert.match(sceneRule(90, {format: 'quiz'}), /सोचिए… तीन… दो… एक…/);
  assert.match(sceneRule(90, {format: 'nope'}), /4-6 amazing facts/, 'unknown format = amazing facts');
});

test('the check follows the video\'s format: money safety and respect fail a script', () => {
  const money = qaPack({content: {factFormat: 'money'}});
  assert.equal(money.format, 'money'); assert.ok(money.failPoints.includes('f'));
  assert.equal(applyQaChecks({checks: {f: 'fail'}, pass: true, score: 95, notes: ['names a fund to buy']}, money).pass, false);
  const truths = qaPack({content: {factFormat: 'truths'}});
  assert.ok(truths.failPoints.includes('g'), 'stereotypes fail a harsh-truths script');
  assert.equal(qaPack({}).format, 'facts');
  assert.equal(formatKeyOf({content: {factFormat: 'quiz'}}), 'quiz');
  assert.match(revisionInstruction({format: 'quiz'}), /riddles & quiz video/);
  assert.match(revisionInstruction({format: 'quiz'}), /exactly 8 scenes/);
});

test('quiz scripts: short question scenes and repeated countdowns are fine', () => {
  const q = n => ({narration: `पहेली ${n}: ऐसी कौन सी चीज़ है जो जितनी बढ़ती है उतनी कम दिखती है?`});
  const cd = {narration: 'सोचिए… तीन… दो… एक…'};
  const a = n => ({narration: `जवाब ${n} है अंधेरा, क्योंकि अंधेरा बढ़ने पर हमें कम दिखाई देता है और रोशनी घटती जाती है।`});
  const story = {scenes: [{narration: 'सिर्फ़ दस प्रतिशत लोग तीनों सवालों का सही जवाब दे पाते हैं।'}, q(1), cd, a(1), q(2), cd, a(2), q(3), cd, a(3), {narration: 'आपके कितने जवाब सही हुए? कमेंट में बताइए।'}]};
  assert.ok(isCountdown('सोचिए… तीन… दो… एक…') && isCountdown('Think… three… two… one…') && !isCountdown('सोचिए क्या होगा'));
  const shape = scriptShape(story, {targetSeconds: 90, language: 'Hindi', format: 'quiz'});
  assert.ok(!shape.problems.some(p => /only \d+ word|short notes/.test(p)), JSON.stringify(shape.problems));
  assert.ok(scriptShape(story, {targetSeconds: 90, language: 'Hindi'}).problems.some(p => /only 4 words/.test(p)), 'without the quiz format the countdown would be flagged');
  assert.equal(scriptJunk(story, {targetSeconds: 90, language: 'Hindi', format: 'quiz'}).junk, false);
});

test('topic queue: labelled topics rotate the formats; a profile keeps its formats', () => {
  assert.deepEqual(topicFormat('[money] EMI का जाल: 3 बातें जो बैंक नहीं बताता'), {format: 'money', topic: 'EMI का जाल: 3 बातें जो बैंक नहीं बताता'});
  assert.deepEqual(topicFormat('बिना लेबल वाला विषय'), {format: null, topic: 'बिना लेबल वाला विषय'});
  assert.equal(labelTopic('quiz', '[facts] 3 पहेलियाँ'), '[quiz] 3 पहेलियाँ');
  const ins = refillInstruction({language: 'Hindi', count: 12, formats: ['truths', 'money', 'history', 'quiz']});
  assert.match(ins, /Start EVERY topic with its label/); assert.match(ins, /\[truths\], \[money\], \[history\], \[quiz\]/);
  const got = cleanNewTopics({topics: ['[truths] लोग आपकी इज़्ज़त क्यों नहीं करते — 4 कड़वे सच', '[money] EMI का जाल: 3 बातें जो बैंक नहीं बताता', 'बिना लेबल का एक लंबा सा विषय जो हटना चाहिए', '[space] अंतरिक्ष के बारे में कुछ बातें', '[quiz] 3 पहेलियाँ जो 90% लोग नहीं सुलझा पाते']}, {language: 'Hindi', formats: ['truths', 'money', 'history', 'quiz']});
  assert.deepEqual(got.map(t => topicFormat(t).format), ['truths', 'money', 'quiz']);
  assert.equal(cleanNewTopics({topics: ['ऑक्टोपस के तीन दिल क्यों होते हैं?']}, {language: 'Hindi'}).length, 1, 'one format: no label needed');
  assert.deepEqual(factSettingsOf({factVideo: {formats: ['quiz', 'nope', 'quiz', 'money']}}).formats, ['quiz', 'money']);
  assert.deepEqual(cleanFormats([]), ['facts']);
});

import {ctaFor} from '../src/utils/videoFormats.js';
import {profileDirectives} from '../src/services/channelProfile.js';
test('31 Dec: the ending line follows the video\'s format, not the channel\'s old single line', () => {
  const kalyug = {content: {callToAction: 'ज़िंदगी की ऐसी ही कड़वी सच्चाइयों के लिए चैनल को सब्सक्राइब करें', factFormat: 'facts'}, factVideo: {formats: ['facts', 'truths', 'money', 'history', 'quiz']}};
  assert.equal(ctaFor(kalyug), FORMATS.facts.cta);
  assert.equal(ctaFor({...kalyug, content: {...kalyug.content, factFormat: 'quiz'}}), FORMATS.quiz.cta);
  assert.equal(ctaFor({...kalyug, factVideo: {...kalyug.factVideo, ctas: {facts: 'मेरी अपनी लाइन'}}}), 'मेरी अपनी लाइन');
  assert.equal(ctaFor({content: {callToAction: 'Follow for more', factFormat: 'facts'}, factVideo: {formats: ['facts']}}), 'Follow for more', 'one format: the channel line');
  const d = String(profileDirectives(kalyug));
  assert.match(d, /ऐसे ही रोचक तथ्यों/); assert.doesNotMatch(d, /कड़वी सच्चाइयों/);
  assert.deepEqual(factSettingsOf({factVideo: {ctas: {money: ' पैसे वाली लाइन ', nope: 'x', quiz: ''}}}).ctas, {money: 'पैसे वाली लाइन'});
});

import {queuePick, dropOffFormatTopics} from '../src/utils/topicQueue.js';
test('2 Jan 2027: a [facts] topic is not made on a channel with Amazing Facts switched off', () => {
  const q = ['[facts] हाथी', '[truths] इज़्ज़त', '[money] UPI', '[facts] रीढ़', '[quiz] भारत', 'बिना लेबल'];
  const kalyug = ['truths', 'money', 'history', 'quiz'];
  assert.deepEqual(queuePick(q, 3, kalyug), {topic: '[quiz] भारत', cursor: 4, passedOver: 1});
  assert.deepEqual(queuePick(q, 0, kalyug), {topic: '[truths] इज़्ज़त', cursor: 1, passedOver: 1});
  assert.equal(queuePick(q, 5, kalyug).topic, 'बिना लेबल');
  assert.equal(queuePick(['[facts] a', '[facts] b'], 0, kalyug), null);
  assert.deepEqual(queuePick(q, 3, ['facts']), {topic: '[facts] रीढ़', cursor: 3, passedOver: 0});
  assert.deepEqual(dropOffFormatTopics(q, 3, kalyug), {topicIdeas: ['[truths] इज़्ज़त', '[money] UPI', '[quiz] भारत', 'बिना लेबल'], topicCursor: 2});
});
