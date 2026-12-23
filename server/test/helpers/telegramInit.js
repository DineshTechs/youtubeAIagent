// Test helper: signs Telegram mini app initData like Telegram does.
import crypto from 'node:crypto';
export const TOKEN = '123456789:AAEexampleBotTokenForTestsOnly_abcdef';
// Signs initData the way Telegram does (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
export function signInit(fields, token = TOKEN, {withSignature = false} = {}) {
  const p = new URLSearchParams({auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'AAH-test', user: JSON.stringify({id: 385490335, first_name: 'Dinesh', username: 'dg'}), ...fields});
  if (withSignature) p.set('signature', 'c2lnbmF0dXJl');
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  p.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  return p.toString();
}
