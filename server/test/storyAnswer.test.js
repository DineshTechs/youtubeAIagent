// 26 Dec 2026: Sarvam answered quickly but "returned a script with no scenes".
import test from 'node:test';
import assert from 'node:assert/strict';
import {storyFromAnswer, compatibleProvider} from '../src/services/ai/openAICompatibleProvider.js';

test('scenes are found when nested, renamed, or with the spoken text under another key', () => {
  assert.equal(storyFromAnswer({title: 't', scenes: [{narration: 'एक'}]}).story.scenes.length, 1);
  const nested = storyFromAnswer({story: {title: 'कहानी', hook: 'h', Scenes: [{scene_number: 1, text: 'पहला दृश्य'}, {voiceover: 'दूसरा'}]}});
  assert.equal(nested.ok, true);
  assert.equal(nested.story.title, 'कहानी');
  assert.deepEqual(nested.story.scenes.map(s => [s.sceneNumber, s.narration]), [[1, 'पहला दृश्य'], [2, 'दूसरा']]);
  assert.deepEqual(storyFromAnswer([{narration: 'a'}, 'b']).story.scenes.map(s => s.narration), ['a', 'b']);
  const empty = storyFromAnswer({title: 'only a title'});
  assert.equal(empty.ok, false);
  assert.match(empty.preview, /only a title/);
});

test('no scenes in JSON mode: asked once more in text mode; if still none, the error shows the answer', async () => {
  const realFetch = globalThis.fetch;
  const bodies = [];
  const answers = ['{"title":"t","hook":"h"}', 'Here you go: {"title":"t","scenes":[{"sceneNumber":1,"narration":"रवि की नौकरी चली गई।"}]}'];
  globalThis.fetch = async (url, init) => { bodies.push(JSON.parse(init.body)); return new Response(JSON.stringify({choices: [{message: {content: answers.shift()}}]}), {status: 200}); };
  try {
    const p = compatibleProvider({name: 'Sarvam AI', apiKey: 'k', baseUrl: 'https://api.sarvam.ai/v1', model: 'sarvam-105b'});
    const args = {series: {name: 'Kalyug', premise: 'x'}, channelProfile: {language: 'Hindi'}, topic: 't', durationSec: 60};
    const story = await p.generateStory(args);
    assert.equal(story.scenes[0].narration, 'रवि की नौकरी चली गई।');
    assert.ok(bodies[0].response_format, 'first try in JSON mode');
    assert.equal(bodies[1].response_format, undefined, 'second try in text mode');
    answers.push('{"answer":"I cannot help"}', 'still nothing useful');
    await assert.rejects(p.generateStory(args), /no scenes \(answer began: .*I cannot help|no scenes \(answer began: still nothing useful/);
  } finally { globalThis.fetch = realFetch; }
});
