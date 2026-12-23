// Sets each bot's Telegram profile photo to the app icon (server/assets/telegram-bot-photo.jpg).
// Done once per bot and per icon version: storage/telegram/bot-photo.json remembers which icon
// each bot already has, so a restart does not upload it again and a photo you set yourself
// later (BotFather) is left alone until the icon file itself changes.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setProfilePhoto} from './telegramApi.js';

export const BOT_PHOTO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../assets/telegram-bot-photo.jpg');
const MARKER = path.resolve('storage', 'telegram', 'bot-photo.json');
let queue = Promise.resolve();   // one at a time, so two bots never overwrite each other's note

export function ensureBotPhoto(token, {photo = BOT_PHOTO, marker = MARKER, upload = setProfilePhoto} = {}) {
  const run = queue.then(async () => {
    let bytes;
    try { bytes = await fs.readFile(photo); } catch { return 'missing'; }
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    const botId = String(token).split(':')[0];   // the bot's public id, never the secret part
    let done = {};
    try { done = JSON.parse(await fs.readFile(marker, 'utf8')); } catch { done = {}; }
    if (done[botId] === hash) return 'unchanged';
    await upload(token, photo);                     // a failure is retried at the next start
    done[botId] = hash;
    await fs.mkdir(path.dirname(marker), {recursive: true});
    await fs.writeFile(marker, JSON.stringify(done, null, 2));
    return 'set';
  });
  queue = run.catch(() => {});
  return run;
}
