import test from 'node:test';
import assert from 'node:assert/strict';
import {scriptJunk, scriptShape, lengthLimits} from '../src/utils/scriptShape.js';

const story = narrations => ({scenes: narrations.map((narration, i) => ({sceneNumber: i + 1, narration}))});

test('the 8 Dec 2026 junk script is stopped before pictures are made', () => {
  const r = scriptJunk(story([
    'राज को रक्षो',
    'मै चानक्य हू, विद्या हु कि राज कि रक्षा को किसी को मत बताो समज्व नही है',
    'उदाहरपन, एक बालक ने राज कि रक्षा कि किसे को बताया, वह हार गया विद्या हार गया',
    'राज कि रक्षा को किसे को मत बताो समज्व नही है को वह हार गया विद्या हार गया',
    'राज को रक्षो विद्या हार गया, को वह हार गया विद्या हार गया राज को रक्षो।'
  ]), {targetSeconds: 90, language: 'Hindi'});
  assert.equal(r.junk, true);
  assert.match(r.reasons.join(' '), /विद्या हार गया.*repeated 4 times/);
});

test('a short but sensible script still goes on (4 Dec 2026, 99 words)', () => {
  const r = scriptJunk(story([
    'कभी भी अपनी कमजोरी न दिखाओ',
    'मैं हमेशा कहता हूँ, अपनी कमजोरी को छिपाकर रखना सबसे बड़ा बल है।',
    'एक बार एक युवा शिष्य ने मुझसे पूछा, "मैं अपनी कमजोरी क्यों छिपाऊँ?" मैंने उसे एक कहानी सुनी: एक रथ के चालक ने अपनी गाड़ी को तेज़ी से चलाने के लिए उसे एक गहरी खाई से गुज़ारा, पर गाड़ी टूट गई।',
    'मैंने कहा, "तुम्हारी ताकत वही है, जिसे छिपाना सीखो, तभी तुम अपने लक्ष्यों को सुरक्षित रख पाओगे।"',
    'याद रखो, अपनी कमजोरी दिखाने से तुम अपने शत्रुओं को अवसर दोगे, पर अपनी ताकत को छिपाने से तुम उन्हें पराजित करोगे।'
  ]), {targetSeconds: 90, language: 'Hindi'});
  assert.equal(r.junk, false, r.reasons.join('; '));
});

test('a hook repeated once at the end for a loop is not junk; no scenes is', () => {
  const ok = scriptJunk(story([
    'The king lost his kingdom in one night.',
    'He trusted a minister who praised him every morning and never once disagreed.',
    'That minister sold the city plans to the enemy for a bag of gold.',
    'Sweet words cost nothing, and that is exactly why flatterers use them.',
    'Judge people by what they do when it costs them something. The king lost his kingdom in one night.'
  ]), {targetSeconds: 25, language: 'English'});
  assert.equal(ok.junk, false, ok.reasons.join('; '));
  assert.equal(scriptJunk({scenes: []}).junk, true);
});

test('scriptShape is unchanged by the junk gate', () => {
  assert.equal(scriptShape(story(['a b c d e f']), {targetSeconds: 90, language: 'Hindi'}).expected, 207);
});

test('a normal-length script with a repeated line is not junk (8 Dec 2026, 8:45 pm)', () => {
  const line = 'अपनी शक्ति और साहस को पहचानो।';
  const r = scriptJunk(story([
    'सांप ज़हरीला न हो, फिर भी उसे फुंकार ज़रूर करनी चाहिए। ' + line,
    'एक गाँव में एक सीधा-सादा व्यापारी रहता था, जो कभी किसी से ऊँची आवाज़ में बात नहीं करता था। लोग उसकी इसी नरमी का फ़ायदा उठाने लगे और उधार लेकर पैसा लौटाना भूल जाते।',
    'एक दिन उसने बाज़ार में सबके सामने साफ़ कह दिया कि अब बिना हिसाब के कोई उधार नहीं मिलेगा। उसने किसी को चोट नहीं पहुँचाई, बस अपनी दृढ़ता दिखाई। ' + line,
    'अगले ही महीने सबने अपना कर्ज़ चुका दिया, क्योंकि अब वे जान गए थे कि वह कमज़ोर नहीं है। यही चाणक्य की सीख है: दया अच्छी है, पर दूसरों को यह न लगे कि तुम पर कोई भी हावी हो सकता है।',
    'आज दफ़्तर में, दोस्तों में या परिवार में भी यही नियम काम करता है। विनम्र रहो, पर अपनी सीमा साफ़ बताओ, ताकि कोई तुम्हारी अच्छाई को कमज़ोरी न समझे। ' + line + ' और याद रखो, ' + line
  ]), {targetSeconds: 90, language: 'Hindi'});
  assert.ok(r.words > 120, String(r.words));
  assert.equal(r.junk, false, r.reasons.join('; '));
});

// 23 Dec 2026: the profile's length is a maximum, not a target.
// 27 Dec 2026: still a maximum, but a script aims for 70-90% of it; under 60% it is expanded
// (the same story, more explanation). The junk gate (far too short to use) is unchanged.
let wordSeq = 0;
const hindiWords = n => Array.from({length: n}, () => `शब्द${wordSeq++}`).join(' ');
test('the length is a maximum with an aim of 70-90%; under 60% the same story is expanded', () => {
  const lim = lengthLimits(90, 'Hindi');
  assert.deepEqual([lim.maxWords, lim.minWords, lim.overWords, lim.junkWords], [207, 124, 238, 35]);
  assert.deepEqual(lim.aimSeconds, [63, 81]);
  assert.deepEqual(lim.aimWords, [145, 186]);
  const ok = scriptShape(story([hindiWords(30), hindiWords(40), hindiWords(40), hindiWords(40)]), {targetSeconds: 90, language: 'Hindi'});
  assert.equal(ok.ok, true, ok.problems.join(' | '));   // 150 words, about 65 s: fine
  const short = scriptShape(story([hindiWords(20), hindiWords(30), hindiWords(30), hindiWords(30)]), {targetSeconds: 90, language: 'Hindi'});
  assert.match(short.problems.join(' '), /only 110 spoken words, too short for a 90-second video: tell the same story more fully and explain why things happen \(aim for about 145-186 words, at least 124\)/);
});

test('only a script too short, or clearly over the limit, is sent back', () => {
  const long = scriptShape(story([hindiWords(60), hindiWords(60), hindiWords(60), hindiWords(70)]), {targetSeconds: 90, language: 'Hindi'});
  assert.match(long.problems.join(' '), /250 spoken words is longer than the 90-second limit allows \(about 207 at most\)/);
  const justOver = scriptShape(story([hindiWords(55), hindiWords(55), hindiWords(55), hindiWords(55)]), {targetSeconds: 90, language: 'Hindi'});
  assert.equal(justOver.ok, true, 'a little over (220 of 207) is tolerated, never cut');
});

test('a short limit asks for at least 60% of it; the junk gate is unchanged', () => {
  const lim = lengthLimits(30, 'English');
  assert.equal(lim.minWords, 45);   // 18 s of 2.5 words/s
  assert.equal(lim.junkWords, 19);
  assert.equal(scriptJunk(story([hindiWords(15)]), {targetSeconds: 90, language: 'Hindi'}).junk, true);
  assert.match(scriptJunk(story([hindiWords(15)]), {targetSeconds: 90, language: 'Hindi'}).reasons[0], /far too few to explain anything/);
  assert.equal(scriptJunk(story([hindiWords(30), hindiWords(30)]), {targetSeconds: 90, language: 'Hindi'}).junk, false, '60 words: short, but expanded, not thrown away');
});
