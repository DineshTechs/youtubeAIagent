import test from 'node:test';
import assert from 'node:assert/strict';
import {LEAD_IN_SECONDS, engagementSettings, motionFilter, onScreenHook, defaultCta, overlayAss} from '../src/utils/engagement.js';
import {judgeOpening} from '../src/services/media/narrationCheck.js';

test('a short pause comes before the first word', () => {
  assert.ok(LEAD_IN_SECONDS >= 0.3 && LEAD_IN_SECONDS <= 0.6);
});

test('engagement extras are on by default and can be turned off', () => {
  assert.deepEqual(engagementSettings(undefined), {motion: true, hookTitle: true, progressBar: true, endCta: true, ctaText: '', strongHook: true, loopEnding: true, learnFromAnalytics: true, targetSeconds: 40, storyParts: 1, twoShots: true, music: true, musicVolume: 25, sfx: true, wordCaptions: true, brandColor: '#E60033'});
  assert.equal(engagementSettings({targetSeconds: 500, storyParts: 9, brandColor: 'nope', musicVolume: -3}).targetSeconds, 90);
  assert.equal(engagementSettings({storyParts: 9}).storyParts, 5);
  assert.equal(engagementSettings({brandColor: 'nope'}).brandColor, '#E60033');
  const off = engagementSettings({motion: false, hookTitle: false, progressBar: false, endCta: false, ctaText: '  Hi   there '});
  assert.equal(off.motion || off.hookTitle || off.progressBar || off.endCta, false);
  assert.equal(off.ctaText, 'Hi there');
});

test('consecutive scenes move differently and output keeps the frame size', () => {
  const f = [0, 1, 2, 3].map(i => motionFilter(i, {width: 1080, height: 1920, fps: 30, duration: 5}));
  assert.equal(new Set(f).size, 4);
  for (const x of f) assert.match(x, /zoompan=.*s=1080x1920:fps=30/);
  assert.equal(motionFilter(4, {width: 1080, height: 1920, fps: 30, duration: 5}), f[0]);
});

test('on-screen hook uses the first hook sentence, else the title, and stays short', () => {
  assert.equal(onScreenHook({hook: 'क्या आप जानते हैं? यह कहानी बहुत पुरानी है।', title: 'T'}), 'क्या आप जानते हैं?');
  assert.equal(onScreenHook({hook: 'x'.repeat(120), title: 'Short title'}), 'Short title');
  assert.ok(onScreenHook({hook: 'word '.repeat(40), title: 'y'.repeat(100)}).length <= 71);
});

test('follow reminder default follows the language', () => {
  assert.match(defaultCta('Hindi'), /फ़ॉलो/);
  assert.match(defaultCta('English'), /Follow/);
});

test('overlay places hook at the start and reminder at the end, away from top captions', () => {
  const ass = overlayAss({hookText: 'क्या {आप} जानते हैं?', hookEnd: 3, ctaText: 'Follow', total: 40, captionsAt: 'bottom'});
  assert.match(ass, /Dialogue: 0,0:00:00\.10,0:00:03\.00,Hook/);
  assert.match(ass, /Dialogue: 0,0:00:37\.00,0:00:39\.95,Cta/);
  assert.ok(!ass.includes('{आप}'), 'braces from the text are removed');
  assert.match(ass, /Style: Hook,[^\n]*,8,/);
  assert.match(overlayAss({hookText: 'x', captionsAt: 'top'}), /Style: Hook,[^\n]*,5,/);
  assert.ok(!overlayAss({hookText: '', ctaText: 'Follow', total: 40}).includes('Hook,,'));
  assert.equal(overlayAss({hookText: '', ctaText: 'Follow', total: 5}), '');
});

test('opening check notices a clipped first word', () => {
  const scenes = [{narration: 'क्या आपने कभी सोचा है कि राजा ने ऐसा क्यों किया?'}, {narration: 'राजा की कहानी आगे बढ़ती है।'}];
  const ok = judgeOpening({scenes, transcript: 'क्या आपने कभी सोचा है कि राजा ने ऐसा क्यों किया'});
  assert.equal(ok.complete, true); assert.ok(!ok.warnings.some(w => w.includes('first word')));
  const clipped = judgeOpening({scenes, transcript: 'या आपने कभी सोचा है कि राजा ने ऐसा क्यों किया'});
  assert.ok(clipped.warnings.some(w => w.includes('क्या')), JSON.stringify(clipped));
  const wrong = judgeOpening({scenes, transcript: 'बिल्कुल अलग बात जो यहाँ नहीं है राजा ने ऐसा क्यों किया'});
  assert.ok(wrong.warnings.some(w => w.includes('first word')) || wrong.complete === false);
});


test('title card never repeats the spoken first line when captions are on', async () => {
  const spoken = 'क्या आप जानते हैं? राजा ने महल क्यों छोड़ा।';
  assert.equal(onScreenHook({hook: 'क्या आप जानते हैं?', title: 'राजा का रहस्य #shorts', spoken, captionsOn: true}), 'राजा का रहस्य');
  assert.equal(onScreenHook({hook: 'क्या आप जानते हैं?', title: 'क्या आप जानते हैं', spoken, captionsOn: true}), '');
  assert.equal(onScreenHook({hook: 'क्या आप जानते हैं?', title: 'T', spoken, captionsOn: false}), 'क्या आप जानते हैं?');
});

test('the opening line is said once, not twice', async () => {
  const {removeRepeatedOpening, applyOpeningHook} = await import('../src/utils/openingRetention.js');
  assert.equal(removeRepeatedOpening('क्या आप जानते हैं? क्या आप जानते हैं कि राजा ने महल छोड़ा था।').text, 'क्या आप जानते हैं कि राजा ने महल छोड़ा था।');
  assert.equal(removeRepeatedOpening('क्या आप जानते हैं कि राजा ने महल छोड़ा? क्या आप जानते हैं? फिर क्या हुआ।').text, 'क्या आप जानते हैं कि राजा ने महल छोड़ा? फिर क्या हुआ।');
  const untouched = 'राजा ने महल छोड़ा। फिर रानी आई।';
  assert.equal(removeRepeatedOpening(untouched).text, untouched);
  const story = {hook: 'क्या आप जानते हैं?', scenes: [{sceneNumber: 1, narration: 'क्या आप जानते हैं कि इस किले में एक राज़ छिपा है।', visualPrompt: 'fort'}]};
  applyOpeningHook(story, 'Hindi');
  assert.equal(story.scenes[0].narration, 'क्या आप जानते हैं कि इस किले में एक राज़ छिपा है।');
  const story2 = {hook: 'इस किले में एक राज़ छिपा है।', scenes: [{sceneNumber: 1, narration: 'सैकड़ों साल से कोई नहीं जान पाया।', visualPrompt: 'fort'}]};
  applyOpeningHook(story2, 'Hindi');
  assert.equal(story2.scenes[0].narration, 'इस किले में एक राज़ छिपा है। सैकड़ों साल से कोई नहीं जान पाया।');
});

test('same-looking scene pictures are spotted, different ones are not', async () => {
  const {imageFingerprint, fingerprintDistance, NEAR_DUPLICATE_DISTANCE, variationPrompt} = await import('../src/utils/imageSimilarity.js');
  const {spawnSync} = await import('node:child_process');
  const os = await import('node:os'); const path = await import('node:path'); const fs = await import('node:fs/promises');
  const ff = (await import('ffmpeg-static')).default || 'ffmpeg';
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dup-'));
  const make = (name, src) => spawnSync(ff, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', src, '-frames:v', '1', path.join(dir, name)]);
  make('a.png', 'testsrc2=s=576x1024'); make('b.png', 'testsrc2=s=576x1024,eq=brightness=0.05'); make('c.png', 'mandelbrot=s=576x1024');
  const [a, b, c] = await Promise.all(['a', 'b', 'c'].map(n => imageFingerprint(path.join(dir, `${n}.png`))));
  assert.ok(fingerprintDistance(a, b) <= NEAR_DUPLICATE_DISTANCE, 'a slightly brighter copy counts as the same picture');
  assert.ok(fingerprintDistance(a, c) > NEAR_DUPLICATE_DISTANCE, 'a different picture does not');
  assert.match(variationPrompt('A king in a palace.', 1), /^Wide shot.*A king in a palace\.$/);
  await fs.rm(dir, {recursive: true, force: true});
});
