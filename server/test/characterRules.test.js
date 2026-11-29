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
