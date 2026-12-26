// Token use of every AI call (26 Dec 2026). Each provider reports what the API itself
// counted; tokenUsageFrom reads the formats in use:
//   OpenAI-compatible chat  usage.prompt_tokens / completion_tokens (+ reasoning_tokens)
//   OpenAI Responses        usage.input_tokens / output_tokens (+ reasoning_tokens)
//   Gemini                  usageMetadata.promptTokenCount / candidatesTokenCount / thoughtsTokenCount
// recordTokens() sends a 'usage' event (with the test or job it belongs to); the usage log
// saves it, the worker writes it into the job log and the Test tab adds it to the test.
import {aiEvents, progressScope, usageJobScope} from './aiEvents.js';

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
  const event = {provider: String(provider || 'AI'), model: String(model || ''), label: String(label || ''), task: taskOf(label), ...t, at: new Date()};
  const testId = progressScope.getStore(); const jobId = usageJobScope.getStore();
  if (testId) event.testId = testId;
  if (jobId) event.jobId = jobId;
  try { aiEvents.emit('usage', event); } catch (e) { console.error('Token usage event failed:', e.message); }
  return event;
}

export const fmtTokens = n => Number(n || 0).toLocaleString('en-IN');
export function tokenLine(e) {
  return `Tokens — ${e.provider}${e.model ? ` (${e.model})` : ''}, ${e.task}: ${fmtTokens(e.input)} in / ${fmtTokens(e.output)} out${e.thinking ? ` (+${fmtTokens(e.thinking)} thinking)` : ''}.`;
}
