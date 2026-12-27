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
// (bad token, no permission, daily allowance used up), which schnell would hit too.
export const tryBackupModel = status => ![401, 403, 429].includes(Number(status));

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
