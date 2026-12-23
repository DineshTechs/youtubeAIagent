import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanCharacterInput, charactersForScene, characterDirectives, ensureClosingLine} from '../src/utils/characterRules.js';
import {buildSceneImagePrompt} from '../src/utils/imagePrompt.js';
import {profileDirectives} from '../src/services/channelProfile.js';

const chanakya = {name: 'Chanakya', aliases: 'चाणक्य, Kautilya', role: 'main', presence: 'always', narration: 'first', personality: 'sharp, calm strategist and teacher', voiceProfile: 'calm, deep, measured', closingLine: 'यही है चाणक्य नीति।', appearance: 'lean Indian scholar in his 50s, shaved head with a long untied shikha, sandalwood tilak, off-white dhoti and saffron angavastram', active: true};
const chandragupta = {name: 'Chandragupta', role: 'supporting', presence: 'mentioned', appearance: 'young Indian prince with long black hair', active: true};

test('character input is checked: name and an English look are required', () => {
  assert.match(cleanCharacterInput({}).error, /name/);
  assert.match(cleanCharacterInput({name: 'Chanakya'}).error, /looks/);
  assert.match(cleanCharacterInput({name: 'Chanakya', appearance: 'दुबले विद्वान'}).error, /English/);
  const {value} = cleanCharacterInput({name: ' Chanakya ', appearance: 'lean scholar', role: 'supporting', narration: 'first', presence: 'weird'});
  assert.equal(value.name, 'Chanakya'); assert.equal(value.narration, 'none'); assert.equal(value.presence, 'always');
});

test('"always" characters are in every picture, others only when mentioned', () => {
  assert.deepEqual(charactersForScene([chandragupta, chanakya], {visualPrompt: 'a quiet forest at dawn'}).map(c => c.name), ['Chanakya']);
  assert.deepEqual(charactersForScene([chandragupta, chanakya], {visualPrompt: 'Chanakya teaches Chandragupta'}).map(c => c.name), ['Chanakya', 'Chandragupta']);
  assert.deepEqual(charactersForScene([{...chanakya, presence: 'mentioned'}], {narration: 'चाणक्य ने कहा'}).map(c => c.name), ['Chanakya']);
  assert.deepEqual(charactersForScene([{...chanakya, presence: 'mentioned'}], {narration: 'राजा ने कहा'}), []);
});

test('the look goes into the image prompt, in English, near the start', () => {
  const p = buildSceneImagePrompt({scene: {sceneNumber: 1, visualPrompt: 'Chanakya points at a map of the kingdom in a lamp-lit hall'}, characters: charactersForScene([chanakya], {}), promptStyle: 'flux'});
  assert.match(p, /untied shikha/); assert.ok(p.indexOf('untied shikha') < 400);
});

test('script writer is told who narrates, the voice, and to name the character in visuals', () => {
  const d = profileDirectives({characters: [chanakya, chandragupta]});
  assert.match(d, /main character of this channel: Chanakya/); assert.match(d, /first person as Chanakya/); assert.match(d, /calm, deep, measured/);
  assert.match(d, /supporting character: Chandragupta/); assert.match(d, /write the name "Chanakya" in that scene's visualPrompt/);
  assert.equal(characterDirectives([]), '');
});

test('closing line is added once at the end, nothing is removed', () => {
  const story = {scenes: [{narration: 'पहला।'}, {narration: 'धैर्य रखो, समय बदलेगा'}]};
  assert.deepEqual(ensureClosingLine(story, [chanakya]), {added: true, line: 'यही है चाणक्य नीति।'});
  assert.equal(story.scenes[1].narration, 'धैर्य रखो, समय बदलेगा। यही है चाणक्य नीति।');
  assert.equal(ensureClosingLine(story, [chanakya]).added, false);
  assert.equal(ensureClosingLine({scenes: [{narration: 'x'}]}, [chandragupta]).added, false);
});

test('a sign-off already in the script is not added again (the "यही है चाणक्य नीति" twice bug)', async () => {
  const {scriptShape} = await import('../src/utils/scriptShape.js');
  const {applyOpeningHook} = await import('../src/utils/openingRetention.js');
  const story = {hook: 'मुसीबत में दोस्त की परीक्षा होती है', scenes: [
    {narration: 'मुसीबत में दोस्त'},
    {narration: 'मैं चाणक्य हूँ और आज मैं आपको एक महत्वपूर्ण बात बताना चाहता हूँ। दोस्ती एक ऐसा रिश्ता है जो जीवन में बहुत महत्वपूर्ण होता है।'},
    {narration: 'लेकिन क्या आप जानते हैं कि दोस्त की परीक्षा मुसीबत में होती है? जब हम मुसीबत में होते हैं तो हमारे दोस्त कैसे हमारी मदद करते हैं?'},
    {narration: 'यही है चाणक्य नीति।'},
    {narration: 'मुसीबत में दोस्त की परीक्षा होती है।'}]};
  const shape = scriptShape(story, {targetSeconds: 45, language: 'Hindi'});
  assert.equal(shape.ok, false);
  assert.ok(shape.problems.some(p => p.includes('scene 1 has only 3 words')), shape.problems.join(' | '));
  // 61 words is under the 45 s limit but enough to explain an idea: length is a maximum, not a target.
  assert.ok(!shape.problems.some(p => p.includes('spoken words')), shape.problems.join(' | '));
  assert.equal(ensureClosingLine(story, [chanakya]).added, false, 'already said in scene 4');
  applyOpeningHook(story, 'Hindi');
  assert.equal(story.scenes[0].narration, 'मुसीबत में दोस्त की परीक्षा होती है');
  assert.match(profileDirectives({characters: [chanakya]}), /Do not write the sign-off/);
  assert.match(profileDirectives({scriptFeedback: ['scene 1 has only 3 words']}), /previous draft .* rejected because: scene 1 has only 3 words/);
  const good = {scenes: Array.from({length: 5}, (_, i) => ({narration: `यह दृश्य ${i + 1} है जिसमें चाणक्य एक लंबी और साफ़ बात कहते हैं ताकि सुनने वाला पूरी सीख समझ सके और उसे याद रखे।`}))};
  // 120 words (~52 s): fine for a 60 s maximum; for a 45 s maximum it is over the limit (rewritten once, never cut).
  assert.equal(scriptShape(good, {targetSeconds: 60, language: 'Hindi'}).ok, true);
  assert.match(scriptShape(good, {targetSeconds: 45, language: 'Hindi'}).problems.join(' '), /longer than the 45-second limit/);
});
