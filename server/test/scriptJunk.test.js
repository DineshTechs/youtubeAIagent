import test from 'node:test';
import assert from 'node:assert/strict';
import {scriptJunk, scriptShape} from '../src/utils/scriptShape.js';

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
  assert.match(r.reasons.join(' '), /only \d+ spoken words/);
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
