import test from 'node:test';
import assert from 'node:assert/strict';
import {KLEIN_4B, KLEIN_9B, SCHNELL, isFlux2, flux2Size, tryBackupModel, splitImageTarget, cloudflareVariants, modelName} from '../src/utils/cloudflareImage.js';
import {targetsFor} from '../src/services/aiTest/aiTestRunner.js';

test('FLUX.2 klein is recognised and sized for vertical video', () => {
  assert.ok(isFlux2(KLEIN_4B) && isFlux2(KLEIN_9B) && !isFlux2(SCHNELL));
  assert.deepEqual(flux2Size('9:16'), {width: 864, height: 1536});
  assert.deepEqual(flux2Size('16:9'), {width: 1536, height: 864});
  assert.deepEqual(flux2Size('1:1'), {width: 1152, height: 1152});
  assert.deepEqual(flux2Size('nonsense'), {width: 864, height: 1536});
  for (const r of ['9:16', '4:5', '16:9', '1:1', '2:3']) { const s = flux2Size(r); assert.ok(s.width % 16 === 0 && s.height % 16 === 0 && s.width <= 1920 && s.height <= 1920, r); }
});

test('FLUX.1 schnell is the backup only for model problems', () => {
  for (const s of [400, 404, 500, 502, undefined]) assert.equal(tryBackupModel(s), true, String(s));
  for (const s of [401, 403, 429]) assert.equal(tryBackupModel(s), false, String(s));
});

test('the Test tab can compare Cloudflare picture models', () => {
  assert.deepEqual(splitImageTarget('cloudflare@flux-1-schnell'), {provider: 'cloudflare', model: SCHNELL});
  assert.deepEqual(splitImageTarget('cloudflare'), {provider: 'cloudflare', model: null});
  assert.deepEqual(splitImageTarget('cloudflare@unknown'), {provider: 'cloudflare', model: null});
  const extra = cloudflareVariants(KLEIN_4B, true);
  assert.deepEqual(extra.map(x => x.id), ['cloudflare@flux-2-klein-9b', 'cloudflare@flux-1-schnell']);
  assert.equal(modelName(KLEIN_4B), 'FLUX.2 klein 4B');
  const options = {image: {order: ['cloudflare', 'pollinations'], providers: [{id: 'cloudflare', name: 'Cloudflare · FLUX.2 klein 4B', configured: true}, {id: 'pollinations', name: 'Pollinations', configured: true}, ...extra]}};
  const each = targetsFor({kind: 'pictures', mode: 'each'}, options).map(t => t.id);
  assert.deepEqual(each, ['cloudflare', 'pollinations', 'cloudflare@flux-2-klein-9b', 'cloudflare@flux-1-schnell']);
  assert.deepEqual(targetsFor({kind: 'pictures', mode: 'one', provider: 'cloudflare@flux-1-schnell'}, options), [{id: 'cloudflare@flux-1-schnell', name: 'Cloudflare · FLUX.1 schnell'}]);
});

import {addCastReference, referencesFor, referencePrompt, REF_MAX} from '../src/utils/cloudflareImage.js';
test('same-looking characters: references come from solo pictures and never the scene itself', () => {
  const refs = new Map();
  const ravi = {name: 'Ravi', look: 'thin man, 40s, grey kurta'}, meera = {name: 'Meera', look: 'woman, 30s, green saree'};
  assert.equal(addCastReference(refs, {sceneNumber: 1, cast: [ravi, meera], file: 's1.png'}), false, 'two people: unclear who is who');
  assert.equal(addCastReference(refs, {sceneNumber: 2, cast: [ravi], file: 's2.png', ok: false}), false, 'picture did not show the scene');
  assert.equal(addCastReference(refs, {sceneNumber: 3, cast: [ravi], file: 's3.png'}), true);
  assert.equal(addCastReference(refs, {sceneNumber: 4, cast: [{name: 'ravi'}], file: 's4.png'}), false, 'first one is kept');
  assert.equal(addCastReference(refs, {sceneNumber: 5, cast: [meera], file: 's5.png'}), true);
  assert.deepEqual(referencesFor(refs, [ravi], 3), [], 'not its own picture');
  assert.deepEqual(referencesFor(refs, [ravi, meera], 6).map(r => r.file), ['s3.png', 's5.png']);
  assert.deepEqual(referencesFor(refs, [{name: 'Stranger'}], 6), []);
  const many = new Map(); for (let i = 0; i < 6; i++) addCastReference(many, {sceneNumber: i + 1, cast: [{name: `P${i}`}], file: `p${i}.png`});
  assert.equal(referencesFor(many, [0, 1, 2, 3, 4, 5].map(i => ({name: `P${i}`})), 9).length, REF_MAX);
});

test('the prompt says which reference shows whom and stays within the limit', () => {
  assert.equal(referencePrompt('a man at a bus stop', []), 'a man at a bus stop');
  const p = referencePrompt('Ravi waits at a rainy bus stop at night', [{name: 'Ravi'}, {name: 'Meera'}], 2000);
  assert.match(p, /image 0 shows Ravi; image 1 shows Meera/);
  assert.match(p, /Scene: Ravi waits at a rainy bus stop at night$/);
  const long = referencePrompt('word '.repeat(1000), [{name: 'Ravi'}], 2000);
  assert.ok(long.length <= 2000, String(long.length));
});
