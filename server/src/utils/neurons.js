// Cloudflare Workers AI "neurons" (27 Dec 2026). Cloudflare does not return them per call,
// so they are worked out from its published rates (developers.cloudflare.com/workers-ai/platform/pricing):
//   flux-2-klein-4b  26.05 per output 512x512 tile, 5.37 per input (reference) tile
//   flux-2-klein-9b  1363.64 for the first MP, 181.82 per extra MP and per input MP
//   flux-1-schnell   4.80 per 512x512 tile + 9.60 per step
//   whisper-large-v3-turbo 46.63 per audio minute
//   text models: per million input / output tokens
// Free: 10,000 neurons a day per Cloudflare account (resets 00:00 UTC = 5:30 AM IST);
// after that $0.011 per 1,000 neurons.
export const FREE_NEURONS_PER_DAY = 10000;
export const USD_PER_1000_NEURONS = 0.011;
const tiles = (w, h) => Math.ceil(Math.max(1, w) / 512) * Math.ceil(Math.max(1, h) / 512);
const short = m => String(m || '').split('/').pop().toLowerCase();

export function imageNeurons(model, {width = 1024, height = 1024, refs = 0} = {}) {
  const m = short(model);
  if (m.includes('flux-2-klein-4b')) return tiles(width, height) * 26.05 + refs * 5.37;
  if (m.includes('flux-2-klein-9b')) { const mp = (width * height) / 1048576; return 1363.64 + Math.max(0, Math.ceil(mp - 1)) * 181.82 + refs * 181.82; }
  if (m.includes('flux-1-schnell')) return tiles(width, height) * 4.80 + 8 * 9.60;
  return 0;
}
const TEXT_RATES = {'llama-3.3-70b-instruct-fp8-fast': [26668, 204805], 'llama-4-scout-17b-16e-instruct': [24545, 77273], 'gpt-oss-120b': [31818, 68182]};
export function textNeurons(model, input = 0, output = 0) {
  const r = TEXT_RATES[short(model)];
  return r ? (input * r[0] + output * r[1]) / 1e6 : 0;
}
export const whisperNeurons = seconds => Math.max(0, Number(seconds) || 0) / 60 * 46.63;
export const neuronUsd = n => (Number(n) || 0) * USD_PER_1000_NEURONS / 1000;
// Start of today's free allowance (00:00 UTC).
export const neuronDayStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
