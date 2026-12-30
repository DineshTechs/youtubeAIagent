// Unsplash real photos (31 Dec 2026): picking, sizing, the download report, credits and the
// fall-back when nothing fits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pickPhoto, photoUrl, photoCredits, withPhotoCredits} from '../src/utils/unsplash.js';
import {unsplashPhotoForScene} from '../src/services/media/unsplashPhoto.js';
import {env} from '../src/config/env.js';
import {factSettingsOf} from '../src/utils/stockClips.js';

const P = (id, w, h, name = 'Asha Rao') => ({id, width: w, height: h, urls: {raw: `https://images.unsplash.com/photo-${id}?ixid=abc`}, links: {download_location: `https://api.unsplash.com/photos/${id}/download?ixid=abc`, html: `https://unsplash.com/photos/${id}`}, user: {name, links: {html: 'https://unsplash.com/@asha'}}, alt_description: 'india gate at dusk'});

test('picks an unused portrait photo, sized for 9:16 with Unsplash\'s own image URL', () => {
  const ans = {results: [P('small', 600, 900), P('wide', 4000, 2600), P('tall', 3000, 4500)]};
  const p = pickPhoto(ans);
  assert.equal(p.id, 'unsplash:tall'); assert.equal(p.author, 'Asha Rao');
  assert.match(p.url, /^https:\/\/images\.unsplash\.com\/photo-tall\?/); assert.match(p.url, /w=1080/); assert.match(p.url, /h=1920/); assert.match(p.url, /fit=crop/);
  assert.match(p.page, /utm_source=youtube_ai_agent/);
  assert.equal(pickPhoto(ans, new Set(['unsplash:tall'])).id, 'unsplash:wide', 'landscape only when no portrait is left');
  assert.equal(pickPhoto({results: [P('small', 600, 900)]}), null);
  assert.match(photoUrl('https://images.unsplash.com/x?w=10'), /w=1080/);
});

test('credits: "Photos: Unsplash (names)" added once to the description', () => {
  const assets = [{photo: {author: 'Asha Rao'}}, {photo: {author: 'Vikram'}}, {photo: {author: 'Asha Rao'}}, {path: 'ai.png'}];
  assert.equal(photoCredits(assets), '📷 Photos: Unsplash (Asha Rao, Vikram)');
  const d = withPhotoCredits('Line one\n#shorts', assets);
  assert.match(d, /#shorts\n\n📷 Photos: Unsplash \(Asha Rao, Vikram\)$/);
  assert.equal(withPhotoCredits(d, assets), d, 'not added twice');
  assert.equal(withPhotoCredits('x', [{path: 'ai.png'}]), 'x');
  assert.ok(withPhotoCredits('a'.repeat(5000), assets).length <= 5000);
});

test('a scene gets a photo; the use is reported to Unsplash; no key / limit → error for the AI fall-back', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'unsplash-'));
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({url: String(url), auth: opts.headers?.Authorization});
    if (String(url).includes('/search/photos')) return {ok: true, status: 200, json: async () => ({results: String(url).includes('india+gate+night') ? [] : [P('tall', 3000, 4500)]})};
    if (String(url).includes('/download')) return {ok: true, status: 200, json: async () => ({})};
    return {ok: true, status: 200, arrayBuffer: async () => new Uint8Array(20000).buffer};
  };
  const old = env.unsplashKey;
  try {
    env.unsplashKey = 'test-key';
    const used = new Set();
    const got = await unsplashPhotoForScene({query: 'india gate night', file: path.join(dir, 'a.jpg'), used, fetchImpl});
    assert.equal(got.photo.id, 'unsplash:tall'); assert.equal(got.query, 'india gate', 'a shorter search when the full one finds nothing');
    assert.ok(calls.some(c => c.url.includes('/photos/tall/download') && c.auth === 'Client-ID test-key'), 'download endpoint called');
    assert.ok(used.has('unsplash:tall'));
    assert.equal((await fs.stat(got.file)).size, 20000);
    await assert.rejects(unsplashPhotoForScene({query: 'x y', file: path.join(dir, 'b.jpg'), used: new Set(), fetchImpl: async () => ({ok: false, status: 403})}), /hourly limit/);
    env.unsplashKey = '';
    await assert.rejects(unsplashPhotoForScene({query: 'india gate', file: path.join(dir, 'c.jpg'), fetchImpl}), /no Unsplash key/);
  } finally { env.unsplashKey = old; }
  assert.deepEqual(factSettingsOf({}).photoFormats, ['history', 'facts']);
  assert.deepEqual(factSettingsOf({factVideo: {photoFormats: ['quiz', 'nope']}}).photoFormats, ['quiz']);
});
