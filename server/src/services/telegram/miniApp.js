// Telegram mini app: who may open it, and short-lived links for video previews.
//
// Telegram signs every mini app session with the bot's token ("initData"). We check that
// signature for each profile's bot and only accept Telegram users who are one of the chats
// allowed for that profile (Settings → Telegram). No password is used or stored.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
import crypto from 'node:crypto';

export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

function checkString(params, skip) {
  return [...params.entries()].filter(([k]) => !skip.includes(k)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
}

// Returns {user, authDate} when initData was signed with this bot token and is recent, else null.
export function verifyInitData(initData, botToken, {maxAgeSec = INIT_DATA_MAX_AGE_SEC, now = Date.now()} = {}) {
  if (!initData || !botToken || typeof initData !== 'string' || initData.length > 8192) return null;
  let params;
  try { params = new URLSearchParams(initData); } catch { return null; }
  const hash = String(params.get('hash') || '');
  if (!/^[a-f0-9]{64}$/i.test(hash)) return null;
  const secret = hmac('WebAppData', String(botToken));
  const given = Buffer.from(hash, 'hex');
  // Newer Telegram apps also send "signature"; it is part of the signed text for the bot-token check.
  const ok = [['hash'], ['hash', 'signature']].some(skip => {
    const mine = hmac(secret, checkString(params, skip));
    return mine.length === given.length && crypto.timingSafeEqual(mine, given);
  });
  if (!ok) return null;
  const authDate = Number(params.get('auth_date') || 0) * 1000;
  if (!authDate || now - authDate > maxAgeSec * 1000 || authDate - now > 5 * 60 * 1000) return null;
  let user = null;
  try { user = JSON.parse(params.get('user') || 'null'); } catch { user = null; }
  if (!user?.id) return null;
  return {user, authDate};
}

// profiles: [{id, name, token, chats:[chatId strings]}] (tokens already decrypted).
// Gives the Telegram user and the profiles they may use, or null.
export function accessFor(initData, profiles, opts) {
  let user = null;
  const allowed = [];
  const tried = new Map();
  for (const p of profiles || []) {
    if (!p.token) continue;
    if (!tried.has(p.token)) tried.set(p.token, verifyInitData(initData, p.token, opts));
    const v = tried.get(p.token);
    if (!v) continue;
    // A private chat's id is the user's id, so the user must be one of this profile's chats.
    if (!(p.chats || []).map(String).includes(String(v.user.id))) continue;
    user = v.user;
    allowed.push({id: String(p.id), name: p.name});
  }
  return user && allowed.length ? {user: {id: user.id, firstName: user.first_name || '', username: user.username || ''}, profiles: allowed} : null;
}

// Video players cannot send the Telegram signature, so previews use their own link that
// works for 30 minutes and only for that one file. The key is new on every server start.
const MEDIA_KEY = crypto.randomBytes(32);
export const MEDIA_LINK_MS = 30 * 60 * 1000;
export function mediaToken(videoId, kind, now = Date.now()) {
  const exp = Math.floor((now + MEDIA_LINK_MS) / 1000);
  const sig = hmac(MEDIA_KEY, `${videoId}:${kind}:${exp}`).toString('base64url');
  return `${exp}.${sig}`;
}
export function mediaTokenOk(token, videoId, kind, now = Date.now()) {
  const [exp, sig] = String(token || '').split('.');
  if (!/^\d+$/.test(exp || '') || !sig || Number(exp) * 1000 < now) return false;
  const mine = hmac(MEDIA_KEY, `${videoId}:${kind}:${exp}`).toString('base64url');
  return mine.length === sig.length && crypto.timingSafeEqual(Buffer.from(mine), Buffer.from(sig));
}

// Address of the mini app page for the bot's menu button. Telegram only opens https
// addresses, so on a PC without one (http://localhost) no button is set.
export function miniAppUrl(base = process.env.PUBLIC_URL || 'https://aividman.store') {
  const url = String(base).trim().replace(/\/+$/, '');
  return /^https:\/\/[^/\s]+$/i.test(url) ? `${url}/tg/` : '';
}
