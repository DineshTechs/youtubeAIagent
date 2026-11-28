// Spot scene images that look the same, so a video does not show one picture twice.
// Fingerprint = 64-bit difference hash of a 9×8 grey thumbnail (made with ffmpeg).
import {spawn} from 'node:child_process';
import ffmpegStatic from 'ffmpeg-static';
import {env} from '../config/env.js';

const ffmpegPath = env.ffmpegPath || ffmpegStatic || 'ffmpeg';
// Out of 64 bits. Different FLUX pictures are normally 20+ apart; 0–8 means the same shot.
export const NEAR_DUPLICATE_DISTANCE = 8;

export function hashFromPixels(px) {
  const bits = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits.push(px[y * 9 + x] > px[y * 9 + x + 1] ? 1 : 0);
  return bits.join('');
}
export function fingerprintDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}
export function imageFingerprint(file) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=9:8:flags=area,format=gray', '-f', 'rawvideo', '-'], {windowsHide: true});
    const out = []; let err = '';
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', code => { const px = Buffer.concat(out); if (code !== 0 || px.length < 72) return reject(new Error(err.trim() || `ffmpeg exited ${code}`)); resolve(hashFromPixels(px)); });
  });
}
// A different camera set-up for the retry, so the new picture is not the same shot again.
const SHOTS = ['Close-up of the main subject', 'Wide shot showing the whole setting', 'Low-angle medium shot', 'Over-the-shoulder view', 'High-angle view from above'];
export function variationPrompt(prompt, sceneIndex = 0) {
  const shot = SHOTS[((sceneIndex % SHOTS.length) + SHOTS.length) % SHOTS.length];
  return `${shot}, a clearly different composition and camera angle from the previous shots. ${String(prompt || '').trim()}`;
}
