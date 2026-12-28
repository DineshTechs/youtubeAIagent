// Stock video clips for fact videos (28 Dec 2026): search Pexels / Pixabay with the scene's
// English search phrase, download the best-fitting clip and save a still frame of it.
// The still frame is the scene's "picture" everywhere else in the app (dashboard, Telegram,
// thumbnails, picture checks); the clip is what the video shows.
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import ffmpegStatic from 'ffmpeg-static';
import {env} from '../../config/env.js';
import {aiProgress} from '../ai/aiEvents.js';
import {pexelsCandidates, pixabayCandidates, pickClip, queryLadder} from '../../utils/stockClips.js';

const ffmpegPath = env.ffmpegPath || ffmpegStatic || 'ffmpeg';
const MAX_BYTES = 60 * 1024 * 1024;

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, {stdio: ['ignore', 'ignore', 'pipe']});
    let err = ''; child.stderr.on('data', d => { err += d; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}): ${err.slice(-300)}`)));
  });
}

export async function searchStock(source, query, opts, fetchImpl = fetch) {
  if (source === 'pexels') {
    if (!env.pexelsKey) return {skipped: 'no Pexels key'};
    const r = await fetchImpl(`https://api.pexels.com/v1/videos/search?query=${encodeURIComponent(query)}&per_page=20${opts.preferPortrait ? '&orientation=portrait' : ''}`, {headers: {Authorization: env.pexelsKey}});
    if (!r.ok) throw Object.assign(new Error(`Pexels search failed (${r.status})`), {status: r.status});
    return {candidates: pexelsCandidates(await r.json(), opts)};
  }
  if (source === 'pixabay') {
    if (!env.pixabayKey) return {skipped: 'no Pixabay key'};
    const r = await fetchImpl(`https://pixabay.com/api/videos/?key=${encodeURIComponent(env.pixabayKey)}&q=${encodeURIComponent(query)}&per_page=30&safesearch=true`);
    if (!r.ok) throw Object.assign(new Error(`Pixabay search failed (${r.status})`), {status: r.status});
    return {candidates: pixabayCandidates(await r.json(), opts)};
  }
  return {skipped: `unknown source ${source}`};
}

async function download(url, file, fetchImpl = fetch) {
  const r = await fetchImpl(url);
  if (!r.ok) throw new Error(`clip download failed (${r.status})`);
  const len = Number(r.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw new Error(`clip too large (${Math.round(len / 1048576)} MB)`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 10000) throw new Error('clip download was empty');
  await fs.writeFile(file, buf);
}

// Finds and saves a clip for one scene. Returns {clipFile, stillFile, clip, query} or throws
// when no source has a fitting clip (the caller can then make an AI picture instead).
export async function stockClipForScene({query, clipFile, stillFile, used = new Set(), settings, fetchImpl = fetch}) {
  const tried = [];
  for (const q of queryLadder(query)) {
    for (const source of settings.sources) {
      let res;
      try { res = await searchStock(source, q, {minSeconds: settings.minClipSeconds, preferPortrait: settings.preferPortrait}, fetchImpl); }
      catch (e) { tried.push(`${source} "${q}": ${e.message}`); continue; }
      if (res.skipped) { tried.push(`${source}: ${res.skipped}`); continue; }
      const clip = pickClip(res.candidates, used);
      if (!clip) { tried.push(`${source} "${q}": no fitting clip`); continue; }
      try {
        await download(clip.url, clipFile, fetchImpl);
        await runFfmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-ss', String(Math.min(1, clip.duration / 3)), '-i', clipFile, '-frames:v', '1', '-q:v', '3', stillFile]);
      } catch (e) { tried.push(`${source} "${q}": ${e.message}`); continue; }
      used.add(clip.id);
      aiProgress(`Stock clip from ${source === 'pexels' ? 'Pexels' : 'Pixabay'} for "${q}" (${clip.width}x${clip.height}, ${clip.duration}s).`, {provider: source});
      return {clipFile, stillFile, clip, query: q};
    }
  }
  throw new Error(`No stock clip found for "${query}" (${[...new Set(tried)].join('; ').slice(0, 400)})`);
}
