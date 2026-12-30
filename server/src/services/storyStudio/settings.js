// Story Studio settings (30 Dec 2026), kept in AISettings.studio: which AI does each stage
// (and an optional model just for that stage), the quality bar and the narration speed.
import AISettings from '../../models/AISettings.js';
import {COMPATIBLE_PROVIDERS} from '../ai/textKeys.js';
import {DEFAULT_WPM, clampWpm} from './durations.js';

// The script AIs (the same list as services/ai/index.js PROVIDERS, without the mock).
const PROVIDERS = ['gemini', 'groq', 'cerebras', ...COMPATIBLE_PROVIDERS, 'openai'];
export const STAGE_KEYS = ['concept', 'write', 'critic', 'language', 'revise', 'scenes'];
export const STAGE_LABELS = {concept: 'Story concept and outline', write: 'Story writing', critic: 'Story critic', language: 'Hindi language check', revise: 'Story revision', scenes: 'Scene and picture prompts'};
// Checks use the quality-check order by default, so a different AI reviews the writer.
export const REVIEW_STAGES = new Set(['critic', 'language']);
export const DEFAULTS = {threshold: 85, minArea: 80, maxRevisions: 3, wpm: DEFAULT_WPM, stages: Object.fromEntries(STAGE_KEYS.map(k => [k, {provider: 'auto', model: '', fallback: true}]))};

export function normalizeStudioSettings(raw = {}) {
  const out = {threshold: DEFAULTS.threshold, minArea: DEFAULTS.minArea, maxRevisions: DEFAULTS.maxRevisions, wpm: DEFAULTS.wpm, stages: {}};
  const t = Math.round(Number(raw.threshold)); if (Number.isFinite(t)) out.threshold = Math.min(100, Math.max(50, t));
  const a = Math.round(Number(raw.minArea)); if (Number.isFinite(a)) out.minArea = Math.min(95, Math.max(0, a));
  const m = Math.round(Number(raw.maxRevisions)); if (Number.isFinite(m)) out.maxRevisions = Math.min(3, Math.max(0, m));
  if (raw.wpm !== undefined) out.wpm = clampWpm(raw.wpm);
  for (const k of STAGE_KEYS) {
    const s = raw.stages?.[k] || {};
    const provider = PROVIDERS.includes(s.provider) && s.provider !== 'mock' ? s.provider : 'auto';
    out.stages[k] = {provider, model: provider === 'auto' ? '' : String(s.model || '').trim().slice(0, 120), fallback: s.fallback !== false};
  }
  return out;
}
export async function getStudioSettings() {
  const doc = await AISettings.findOne({key: 'global'}).select('studio').lean();
  return normalizeStudioSettings(doc?.studio || {});
}
export async function saveStudioSettings(input = {}) {
  const current = await getStudioSettings();
  const next = normalizeStudioSettings({...current, ...input, stages: {...current.stages, ...(input.stages || {})}});
  await AISettings.updateOne({key: 'global'}, {$set: {studio: next}}, {upsert: true});
  return next;
}
