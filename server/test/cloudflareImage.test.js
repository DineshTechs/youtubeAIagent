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
