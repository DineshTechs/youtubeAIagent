// Cloudflare Workers AI pictures (27 Dec 2026): FLUX.2 [klein] 4B is the default
// (better pictures, cheaper per image); FLUX.1 schnell stays as the backup.
export const KLEIN_4B = '@cf/black-forest-labs/flux-2-klein-4b';
export const KLEIN_9B = '@cf/black-forest-labs/flux-2-klein-9b';
export const SCHNELL = '@cf/black-forest-labs/flux-1-schnell';
export const CLOUDFLARE_IMAGE_MODELS = [KLEIN_4B, KLEIN_9B, SCHNELL];

// FLUX.2 models take multipart form data (prompt, width, height); FLUX.1 takes JSON.
export const isFlux2 = model => /flux-2/i.test(String(model || ''));

// Size for FLUX.2: about 1.3 MP, sides multiples of 16, within 256-1920.
// 9:16 → 864x1536 (6 tiles of 512x512, ≈ $0.0017 on klein 4B); the video is scaled to 1080x1920.
export function flux2Size(aspectRatio = '9:16') {
  const m = /^(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)$/.exec(String(aspectRatio || '').trim());
  const ratio = m && +m[1] > 0 && +m[2] > 0 ? +m[1] / +m[2] : 9 / 16;
  const area = 864 * 1536;
  const r16 = v => Math.max(256, Math.min(1920, Math.round(v / 16) * 16));
  return {width: r16(Math.sqrt(area * ratio)), height: r16(Math.sqrt(area / ratio))};
}

// When FLUX.2 fails, try FLUX.1 schnell — unless the account itself was refused
// (bad token, no permission, daily allowance used up), which schnell would hit too, or the
// safety filter refused the prompt (the worker rewrites the prompt for that).
export const tryBackupModel = (status, message = '') => ![401, 403, 429].includes(Number(status)) && !/NSFW|8007|prompt contains/i.test(String(message));

// Test tab (27 Dec 2026): compare Cloudflare picture models side by side.
// A target id "cloudflare@flux-1-schnell" means Cloudflare with that model.
export const MODEL_NAMES = {[KLEIN_4B]: 'FLUX.2 klein 4B', [KLEIN_9B]: 'FLUX.2 klein 9B', [SCHNELL]: 'FLUX.1 schnell'};
export const modelName = m => MODEL_NAMES[m] || String(m || '').split('/').pop();
export function splitImageTarget(id) {
  const [provider, short] = String(id || '').split('@');
  if (!short) return {provider, model: null};
  return {provider, model: CLOUDFLARE_IMAGE_MODELS.find(m => m.endsWith(`/${short}`)) || null};
}
// Extra Test-tab rows: the Cloudflare models you are not using now.
export function cloudflareVariants(current, configured) {
  return CLOUDFLARE_IMAGE_MODELS.filter(m => m !== current).map(m => ({id: `cloudflare@${m.split('/').pop()}`, name: `Cloudflare · ${modelName(m)}`, configured: Boolean(configured)}));
}

// ---- Same-looking characters (27 Dec 2026) ----
// FLUX.2 accepts up to 4 reference pictures (each smaller than 512x512). The first accepted
// picture in which a cast member appears ALONE becomes that person's reference; later scenes
// with that person send it along, so the face, hair, age and clothes stay the same.
export const REF_MAX = 4;
export const REF_SIDE = 496;
const key = name => String(name || '').trim().toLowerCase();

// refs: Map(name → {name, look, file, sceneNumber}). Returns true when a reference was added.
export function addCastReference(refs, {sceneNumber, cast = [], file, ok = true} = {}) {
  if (!file || ok === false || cast.length !== 1) return false;
  const c = cast[0]; const k = key(c?.name);
  if (!k || refs.has(k)) return false;
  refs.set(k, {name: String(c.name), look: String(c.look || ''), file, sceneNumber: Number(sceneNumber)});
  return true;
}
// References for a scene: its cast members that have one, never the scene's own picture.
export function referencesFor(refs, cast = [], sceneNumber) {
  const out = [];
  for (const c of cast) {
    const r = refs.get(key(c?.name));
    if (r && r.sceneNumber !== Number(sceneNumber) && !out.includes(r)) out.push(r);
  }
  return out.slice(0, REF_MAX);
}
// The prompt says which reference picture shows whom (images are numbered from 0).
export function referencePrompt(prompt, refs = [], limit = 2000) {
  if (!refs.length) return String(prompt || '');
  const who = refs.map((r, i) => `image ${i} shows ${r.name}`).join('; ');
  const head = `Reference pictures: ${who}. Draw ${refs.length > 1 ? 'these people' : 'this person'} with exactly the same face, hair, age, skin tone, body and clothes as in the reference, but in the new pose, place and camera angle described here; do not copy the reference picture's background or framing. Scene: `;
  const room = Math.max(200, limit - head.length);
  const body = String(prompt || '').replace(/\s+/g, ' ').trim();
  return head + (body.length > room ? body.slice(0, body.lastIndexOf(' ', room) > room * 0.7 ? body.lastIndexOf(' ', room) : room) : body);
}
