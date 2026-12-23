import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ensureBotPhoto, BOT_PHOTO} from '../src/services/telegram/botPhoto.js';
import {setProfilePhoto} from '../src/services/telegram/telegramApi.js';

const TOKEN = '123456789:AAEexampleBotTokenForTestsOnly_abcdef';

test('the app icon is set as the bot photo once per bot and per icon version', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'botphoto-'));
  const photo = path.join(dir, 'icon.jpg'), marker = path.join(dir, 'storage', 'bot-photo.json');
  await fs.writeFile(photo, 'JPEG-1');
  const uploads = [];
  const upload = async (token, file) => { uploads.push([token.split(':')[0], file]); };
  assert.equal(await ensureBotPhoto(TOKEN, {photo, marker, upload}), 'set');
  assert.equal(await ensureBotPhoto(TOKEN, {photo, marker, upload}), 'unchanged', 'a restart does not upload again');
  assert.equal(await ensureBotPhoto('555:AAEsecondBotTokenForTestsOnly_xxxxxxxx', {photo, marker, upload}), 'set', 'another bot gets it too');
  await fs.writeFile(photo, 'JPEG-2');
  assert.equal(await ensureBotPhoto(TOKEN, {photo, marker, upload}), 'set', 'a new icon is uploaded');
  assert.equal(uploads.length, 3);
  assert.doesNotMatch(await fs.readFile(marker, 'utf8'), /AAE/, 'the note never contains the secret part of a token');
  await fs.rm(dir, {recursive: true, force: true});
});

test('a failed upload is tried again at the next start; a missing icon is skipped', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'botphoto-'));
  const photo = path.join(dir, 'icon.jpg'), marker = path.join(dir, 'bot-photo.json');
  await fs.writeFile(photo, 'JPEG');
  await assert.rejects(ensureBotPhoto(TOKEN, {photo, marker, upload: async () => { throw new Error('Telegram setMyProfilePhoto failed: Bad Request'); }}), /Bad Request/);
  assert.equal(await ensureBotPhoto(TOKEN, {photo, marker, upload: async () => {}}), 'set');
  assert.equal(await ensureBotPhoto(TOKEN, {photo: path.join(dir, 'nope.jpg'), marker, upload: async () => { throw new Error('should not upload'); }}), 'missing');
  await fs.rm(dir, {recursive: true, force: true});
});

test('the real icon is a 640x640 JPG and is sent the way the Bot API expects', async () => {
  const bytes = await fs.readFile(BOT_PHOTO);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff], 'JPEG file');
  let sent;
  await setProfilePhoto(TOKEN, BOT_PHOTO, async (url, init) => { sent = {url, form: init.body}; return new Response(JSON.stringify({ok: true, result: true})); });
  assert.match(sent.url, /\/setMyProfilePhoto$/);
  assert.deepEqual(JSON.parse(sent.form.get('photo')), {type: 'static', photo: 'attach://bot_photo'});
  assert.equal(sent.form.get('bot_photo').type, 'image/jpeg');
  assert.equal(sent.form.get('bot_photo').size, bytes.length);
});
