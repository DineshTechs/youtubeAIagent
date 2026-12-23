import test from 'node:test';
import assert from 'node:assert/strict';
import {contentSecurityPolicy, securityHeaders, isMiniAppPage} from '../src/security/httpSecurity.js';

const headersFor = p => {
  const set = {};
  securityHeaders({production: true})({path: p, secure: true}, {setHeader: (k, v) => { set[k] = v; }}, () => {});
  return set;
};

test('the mini app page may load Telegram\'s script and be shown inside Telegram', () => {
  assert.equal(isMiniAppPage('/tg/'), true);
  assert.equal(isMiniAppPage('/tgx'), false);
  const csp = contentSecurityPolicy('/tg/app.js');
  assert.match(csp, /script-src 'self' https:\/\/telegram\.org;/);
  assert.match(csp, /frame-ancestors https:\/\/web\.telegram\.org https:\/\/\*\.telegram\.org;/);
  assert.equal(headersFor('/tg/')['X-Frame-Options'], undefined);
});

test('the dashboard and API stay as strict as before', () => {
  for (const p of ['/app/', '/api/videos', '/storage/x.mp4']) {
    assert.match(contentSecurityPolicy(p), /script-src 'self';/);
    assert.match(contentSecurityPolicy(p), /frame-ancestors 'none'/);
    assert.equal(headersFor(p)['X-Frame-Options'], 'DENY');
  }
});
