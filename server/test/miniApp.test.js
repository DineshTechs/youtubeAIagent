import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyInitData, accessFor, mediaToken, mediaTokenOk, miniAppUrl, MEDIA_LINK_MS} from '../src/services/telegram/miniApp.js';

import {signInit, TOKEN} from './helpers/telegramInit.js';
const OTHER = '987654321:AAEanotherBotTokenForTestsOnly_zyxwvu';

test('a Telegram-signed session from the right bot is accepted', () => {
  const v = verifyInitData(signInit({}), TOKEN);
  assert.equal(v.user.id, 385490335);
  assert.equal(verifyInitData(signInit({}, TOKEN, {withSignature: true}), TOKEN).user.first_name, 'Dinesh', 'newer Telegram apps add "signature"');
});

test('a wrong bot, a changed field, an old or missing signature is refused', () => {
  const good = signInit({});
  assert.equal(verifyInitData(good, OTHER), null, 'signed by another bot');
  const tampered = new URLSearchParams(good); tampered.set('user', JSON.stringify({id: 1, first_name: 'X'}));
  assert.equal(verifyInitData(tampered.toString(), TOKEN), null, 'user changed after signing');
  const old = signInit({auth_date: String(Math.floor(Date.now() / 1000) - 25 * 3600)});
  assert.equal(verifyInitData(old, TOKEN), null, 'older than 24 h');
  const noHash = new URLSearchParams(good); noHash.delete('hash');
  assert.equal(verifyInitData(noHash.toString(), TOKEN), null);
  assert.equal(verifyInitData('', TOKEN), null);
  assert.equal(verifyInitData('x'.repeat(9000), TOKEN), null);
});

test('only profiles of that bot whose chats include the user are opened', () => {
  const profiles = [
    {id: 'p1', name: 'Kalyug', token: TOKEN, chats: ['385490335']},
    {id: 'p2', name: 'Other chat', token: TOKEN, chats: ['-100555']},
    {id: 'p3', name: 'Other bot', token: OTHER, chats: ['385490335']}
  ];
  const a = accessFor(signInit({}), profiles);
  assert.deepEqual(a.profiles, [{id: 'p1', name: 'Kalyug'}]);
  assert.equal(a.user.id, 385490335);
  assert.equal(accessFor(signInit({}), [profiles[1]]), null, 'user is not one of the allowed chats');
  assert.equal(accessFor('garbage', profiles), null);
});

test('preview links work for 30 minutes and only for that video and file', () => {
  const t = mediaToken('v1', 'video');
  assert.equal(mediaTokenOk(t, 'v1', 'video'), true);
  assert.equal(mediaTokenOk(t, 'v2', 'video'), false);
  assert.equal(mediaTokenOk(t, 'v1', 'poster'), false);
  assert.equal(mediaTokenOk(t, 'v1', 'video', Date.now() + MEDIA_LINK_MS + 2000), false);
  assert.equal(mediaTokenOk('123.abc', 'v1', 'video'), false);
  assert.equal(mediaTokenOk(undefined, 'v1', 'video'), false);
});

test('the menu button points to the https mini app page, never to http', () => {
  assert.equal(miniAppUrl('https://aividman.store/'), 'https://aividman.store/tg/');
  assert.equal(miniAppUrl('http://localhost:4000'), '');
  assert.equal(miniAppUrl(''), '');
});
