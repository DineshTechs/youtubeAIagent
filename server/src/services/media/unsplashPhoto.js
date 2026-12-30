// A real photo for one scene from Unsplash (31 Dec 2026). Searches with the scene's English
// search words (shorter versions if nothing fits), tells Unsplash the photo is used (their
// API rule) and saves it sized for 9:16. Throws when nothing fits, so the caller can make an
// AI picture instead.
import fs from 'node:fs/promises';
import {env} from '../../config/env.js';
import {aiProgress} from '../ai/aiEvents.js';
import {queryLadder} from '../../utils/stockClips.js';
import {pickPhoto} from '../../utils/unsplash.js';

const API = 'https://api.unsplash.com';
const headers = () => ({Authorization: `Client-ID ${env.unsplashKey}`, 'Accept-Version': 'v1'});

export async function searchPhotos(query, fetchImpl = fetch) {
  if (!env.unsplashKey) return {skipped: 'no Unsplash key'};
  const q = new URLSearchParams({query, per_page: '15', orientation: 'portrait', content_filter: 'high'});
  const r = await fetchImpl(`${API}/search/photos?${q}`, {headers: headers()});
  if (r.status === 403 || r.status === 429) throw Object.assign(new Error('Unsplash hourly limit reached (50 searches an hour for a new key)'), {status: r.status});
  if (r.status === 401) throw Object.assign(new Error('Unsplash rejected the key (check it in Settings → API keys)'), {status: 401});
  if (!r.ok) throw Object.assign(new Error(`Unsplash search failed (${r.status})`), {status: r.status});
  return {answer: await r.json()};
}

export async function unsplashPhotoForScene({query, file, used = new Set(), fetchImpl = fetch}) {
  const tried = [];
  for (const q of queryLadder(query)) {
    let res;
    try { res = await searchPhotos(q, fetchImpl); }
    catch (e) { tried.push(`"${q}": ${e.message}`); if (e.status === 401 || e.status === 403 || e.status === 429) break; continue; }
    if (res.skipped) { tried.push(res.skipped); break; }
    const photo = pickPhoto(res.answer, used);
    if (!photo) { tried.push(`"${q}": no fitting photo`); continue; }
    try {
      // Unsplash's rule: report each use of a photo to its download endpoint.
      if (photo.downloadLocation) await fetchImpl(photo.downloadLocation, {headers: headers()}).catch(() => {});
      const r = await fetchImpl(photo.url);
      if (!r.ok) throw new Error(`photo download failed (${r.status})`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 10000) throw new Error('photo download was empty');
      await fs.writeFile(file, buf);
    } catch (e) { tried.push(`"${q}": ${e.message}`); continue; }
    used.add(photo.id);
    aiProgress(`Real photo from Unsplash for "${q}" by ${photo.author || 'an Unsplash photographer'}.`, {provider: 'unsplash'});
    return {file, photo, query: q};
  }
  throw new Error(`No Unsplash photo for "${query}" (${[...new Set(tried)].join('; ').slice(0, 300)})`);
}
