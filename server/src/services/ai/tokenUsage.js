// Token use of every AI call (26 Dec 2026). Each provider reports what the API itself
// counted; tokenUsageFrom reads the formats in use:
//   OpenAI-compatible chat  usage.prompt_tokens / completion_tokens (+ reasoning_tokens)
//   OpenAI Responses        usage.input_tokens / output_tokens (+ reasoning_tokens)
//   Gemini                  usageMetadata.promptTokenCount / candidatesTokenCount / thoughtsTokenCount
// recordTokens() sends a 'usage' event (with the test or job it belongs to); the usage log
// saves it, the worker writes it into the job log and the Test tab adds it to the test.
import {aiEvents, progressScope, usageJobScope, studioScope} from './aiEvents.js';
import {textNeurons} from '../../utils/neurons.js';

const num = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0);

export function tokenUsageFrom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw.usageMetadata || raw.usage_metadata;
  if (g && typeof g === 'object') {
    const input = num(g.promptTokenCount ?? g.prompt_token_count);
    const thinking = num(g.thoughtsTokenCount ?? g.thoughts_token_count);
    const output = num(g.candidatesTokenCount ?? g.candidates_token_count);
    if (input || output || thinking) return {input, output, thinking};
  }
  const u = raw.usage;
  if (u && typeof u === 'object') {
    const input = num(u.prompt_tokens ?? u.input_tokens ?? u.total_input_tokens ?? u.promptTokens);
    const output = num(u.completion_tokens ?? u.output_tokens ?? u.total_output_tokens ?? u.completionTokens);
    const thinking = num(u.completion_tokens_details?.reasoning_tokens ?? u.output_tokens_details?.reasoning_tokens ?? u.reasoning_tokens);
    if (input || output || thinking) return {input, output, thinking};
  }
  return null;
}

// What kind of work a call was, from its label ("Gemini story generation", "Groq yt-seo").
export function taskOf(label = '') {
  const l = String(label).toLowerCase();
  if (l.includes('story studio')) return 'Story Studio';
  if (l.includes('story generation')) return 'Script';
  if (l.includes('quality check')) return 'Quality check';
  if (l.includes('visual director')) return 'Picture plan';
  if (l.includes('picture check')) return 'Picture check';
  if (/\byt-/.test(l)) return 'YouTube Skills';
  if (l.includes('seo')) return 'Upload SEO';
  if (l.includes('content-rules')) return 'Content rules';
  if (l.includes('image')) return 'Pictures';
  if (l.includes('tts') || l.includes('speech') || l.includes('voice')) return 'Voice';
  if (l.includes('topic') || l.includes('trend')) return 'Topic';
  if (l.includes('scene')) return 'Scene edit';
  if (l.includes('research') || l.includes('strategy')) return 'Channel research';
  return 'Other';
}

export function recordTokens({provider, model = '', label = '', raw}) {
  const t = tokenUsageFrom(raw);
  if (!t) return null;
  const neurons = /cloudflare/i.test(String(provider)) ? textNeurons(model, t.input, t.output) : 0;
  return emitUsage({provider, model, label, ...t, neurons});
}
// Calls that are not counted in tokens (Cloudflare pictures, speech-to-text): neurons only.
export function recordNeurons({provider = 'Cloudflare Workers AI', model = '', label = '', neurons = 0}) {
  if (!(Number(neurons) > 0)) return null;
  return emitUsage({provider, model, label, input: 0, output: 0, thinking: 0, neurons});
}
function emitUsage({provider, model, label, input = 0, output = 0, thinking = 0, neurons = 0}) {
  const event = {provider: String(provider || 'AI'), model: String(model || ''), label: String(label || ''), task: taskOf(label), input, output, thinking, neurons: Math.round((Number(neurons) || 0) * 100) / 100, at: new Date()};
  const testId = progressScope.getStore(); const jobId = usageJobScope.getStore(); const studioId = studioScope.getStore();
  if (testId) event.testId = testId;
  if (studioId) event.studioId = studioId;
  if (jobId) event.jobId = jobId;
  try { aiEvents.emit('usage', event); } catch (e) { console.error('Token usage event failed:', e.message); }
  return event;
}

export const fmtTokens = n => Number(n || 0).toLocaleString('en-IN');
export const fmtNeurons = n => (Number(n) || 0) < 10 && Number(n) > 0 ? (Math.round(Number(n) * 10) / 10).toLocaleString('en-IN') : Math.round(Number(n) || 0).toLocaleString('en-IN');
export function tokenLine(e) {
  const who = `${e.provider}${e.model ? ` (${e.model})` : ''}, ${e.task}`;
  if (!e.input && !e.output && e.neurons) return `Neurons — ${who}: ≈${fmtNeurons(e.neurons)} Cloudflare neurons.`;
  return `Tokens — ${who}: ${fmtTokens(e.input)} in / ${fmtTokens(e.output)} out${e.thinking ? ` (+${fmtTokens(e.thinking)} thinking)` : ''}${e.neurons ? ` · ≈${fmtNeurons(e.neurons)} neurons` : ''}.`;
}
// One line for a whole video / day: {input, output, thinking, calls, neurons}.
export function usageSummaryLine(u = {}) {
  const parts = [];
  if (u.input || u.output) parts.push(`${fmtTokens(u.input)} tokens in / ${fmtTokens(u.output)} out${u.thinking ? ` (+${fmtTokens(u.thinking)} thinking)` : ''}`);
  if (u.neurons) parts.push(`≈${fmtNeurons(u.neurons)} Cloudflare neurons`);
  return parts.length ? `${parts.join(' · ')}${u.calls ? `, over ${u.calls} AI calls` : ''}` : '';
}
