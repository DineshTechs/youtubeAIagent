// Background music library: your own royalty-free tracks (e.g. from YouTube's
// Audio Library), sorted by mood. Files live in server/storage/music/<mood>/.
// A track is picked by the story's mood; with none for that mood, any track is used;
// with no tracks at all, videos simply have no music.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {MOODS} from '../../utils/engagement.js';

export const MUSIC_DIR = path.resolve('storage', 'music');
// Original tracks that ship with the app (one per mood, made from scratch, no licence
// needed), so every video has suitable music even before you add your own.
export const BUILTIN_MUSIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../assets/music');
export const MUSIC_EXTENSIONS = ['.mp3', '.m4a', '.aac', '.wav', '.ogg'];
export const MAX_TRACK_BYTES = 25 * 1024 * 1024;
const FOLDERS = [...MOODS, 'any'];

export function safeTrackName(name) {
  const base = path.basename(String(name || '')).replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/\s+/g, ' ').trim().slice(0, 100);
  const ext = path.extname(base).toLowerCase();
  if (!base || base.startsWith('.') || !MUSIC_EXTENSIONS.includes(ext)) return null;
  return base;
}
export function safeMood(mood) {
  const m = String(mood || '').toLowerCase().trim();
  return FOLDERS.includes(m) ? m : null;
}

export async function listTracks(dir = MUSIC_DIR, {builtin = false} = {}) {
  const out = [];
  for (const mood of FOLDERS) {
    let names = [];
    try { names = await fs.readdir(path.join(dir, mood)); } catch { continue; }
    for (const name of names) {
      if (!MUSIC_EXTENSIONS.includes(path.extname(name).toLowerCase())) continue;
      try { const st = await fs.stat(path.join(dir, mood, name)); if (st.isFile() && st.size > 1000) out.push({mood, name, bytes: st.size, builtin, path: path.join(dir, mood, name)}); } catch {}
    }
  }
  return out.sort((a, b) => a.mood.localeCompare(b.mood) || a.name.localeCompare(b.name));
}

// Same video → same track (re-renders sound the same); different videos spread over the
// matching tracks. Order: your tracks for this mood → built-in track for this mood →
// your "any" tracks → built-in calm track.
export async function pickTrack(mood, seed = '', dir = MUSIC_DIR, builtinDir = BUILTIN_MUSIC_DIR) {
  const mine = await listTracks(dir);
  const builtin = builtinDir ? await listTracks(builtinDir, {builtin: true}) : [];
  const m = safeMood(mood);
  const n = parseInt(createHash('sha1').update(String(seed)).digest('hex').slice(0, 8), 16);
  const choose = (pool, exactMood) => pool.length ? {...pool[n % pool.length], exactMood} : null;
  return choose(mine.filter(t => t.mood === m), true)
    || choose(builtin.filter(t => t.mood === m), true)
    || choose(mine.filter(t => t.mood === 'any'), false)
    || choose(builtin.filter(t => t.mood === 'calm'), false)
    || choose(mine, false) || choose(builtin, false);
}

export async function saveTrack(mood, name, bytes, dir = MUSIC_DIR) {
  const m = safeMood(mood), n = safeTrackName(name);
  if (!m) throw Object.assign(new Error(`Choose a mood: ${FOLDERS.join(', ')}.`), {status: 400});
  if (!n) throw Object.assign(new Error(`Use an audio file (${MUSIC_EXTENSIONS.join(', ')}).`), {status: 400});
  if (!bytes?.length || bytes.length < 1000) throw Object.assign(new Error('The file is empty.'), {status: 400});
  if (bytes.length > MAX_TRACK_BYTES) throw Object.assign(new Error('The file is larger than 25 MB.'), {status: 413});
  await fs.mkdir(path.join(dir, m), {recursive: true});
  const file = path.join(dir, m, n);
  await fs.writeFile(file, bytes);
  return {mood: m, name: n, bytes: bytes.length, path: file};
}
export async function deleteTrack(mood, name, dir = MUSIC_DIR) {
  const m = safeMood(mood), n = safeTrackName(name);
  if (!m || !n) throw Object.assign(new Error('Track not found.'), {status: 404});
  await fs.rm(path.join(dir, m, n), {force: true});
  return {deleted: true};
}
