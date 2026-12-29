import { skillTokenBudget } from '../../utils/skillTokens.js';
import {profileDirectives} from '../channelProfile.js';
import {STORY_VISUAL_PROMPT_RULE} from '../../utils/visualPlan.js';
import {aiProgress, untilStopped} from './aiEvents.js';
import {recordTokens} from './tokenUsage.js';
// Which AI a base URL belongs to, for the token usage log.
const HOST_NAMES = [[/groq\.com/i, 'Groq'], [/mistral\.ai/i, 'Mistral'], [/nvidia\.com/i, 'NVIDIA'], [/cloudflare\.com/i, 'Cloudflare Workers AI'], [/openrouter\.ai/i, 'OpenRouter'], [/sarvam\.ai/i, 'Sarvam AI'], [/cerebras\.ai/i, 'Cerebras'], [/sambanova\.ai/i, 'SambaNova'], [/github\.ai|azure\.com/i, 'GitHub Models'], [/cohere\.(ai|com)/i, 'Cohere'], [/deepseek\.com/i, 'DeepSeek'], [/localhost|127\.0\.0\.1/i, 'Ollama']];
export const providerNameFor = (baseUrl = '') => HOST_NAMES.find(([re]) => re.test(baseUrl))?.[1] || 'AI';
import {sceneRule,HOOK_RULE,storyChecklist,QA_JSON,QA_ANSWER_RULE,applyQaChecks,qaPack,isFactProfile} from '../../utils/storyCraft.js';
import {lengthAim} from '../../utils/scriptShape.js';
import { env } from '../../config/env.js';

function parseJson(text, label) {
  if (!text) throw new Error(`${label} returned an empty response.`);
  // Reasoning models (Nemotron, DeepSeek R1, Qwen) may put <think>…</think> before the JSON.
  const cleaned = String(text).replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
  try { return JSON.parse(cleaned); } catch {}

  // Recover the first complete JSON object/array when a model adds a short prefix/suffix.
  const starts = [cleaned.indexOf('{'), cleaned.indexOf('[')].filter(i => i >= 0);
  if (starts.length) {
    const start = Math.min(...starts);
    const open = cleaned[start];
    const close = open === '{' ? '}' : ']';
    let depth = 0, inString = false, escaped = false;
    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\' && inString) { escaped = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(cleaned.slice(start, i + 1)); } catch {}
          break;
        }
      }
    }
  }
  throw new Error(`${label} returned invalid JSON.`);
}

function tokenBudget(label = '') {
  const l = String(label).toLowerCase();
  if (l.includes('yt-package')) return 6000;
  if (l.includes('yt-script')) return 5000;
  if (l.includes('yt-shorts')) return 5000;
  if (l.includes('yt-seo')) return 3500;
  // A 90-second Hindi script plus scene prompts, with the model's hidden reasoning.
  if (l.includes('story generation')) return 6000;
  return 3000;
}

function retryAfterMsFromError(error, fallbackMs = 6000) {
  const msg = String(error?.message || '');
  const m = msg.match(/try again in\s+([0-9.]+)s/i);
  if (m) return Math.min(30000, Math.max(1000, Math.ceil(Number(m[1]) * 1000) + 500));
  const h = msg.match(/retry-after[^0-9]*([0-9.]+)/i);
  if (h) return Math.min(30000, Math.max(1000, Math.ceil(Number(h[1]) * 1000) + 500));
  return fallbackMs;
}

function isRateLimitError(error) {
  return /\b429\b|rate_limit_exceeded|rate limit reached|tokens per minute|TPM/i.test(String(error?.message || ''));
}

let sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// Tests replace the wait so they don't take minutes.
export function _setSleep(fn) { sleep = fn; }

// Sarvam (26 Dec 2026): sarvam-105b thinks by default and its thinking counts toward
// max_tokens, so a script with a small cap was cut off after the title. Scripts get room
// (up to the Starter plan's 4096, SARVAM_MAX_TOKENS to change) and short thinking; every
// other Sarvam call, and a retry after a cut-off script, runs with thinking off (null).
export function outputCap(baseUrl, label, maxOutputTokens) {
  let max = maxOutputTokens || tokenBudget(label);
  if (/story generation/i.test(label)) max = Math.max(max, tokenBudget(label));
  // Two story plans in one answer (28 Dec 2026) need room too.
  if (/story plan/i.test(label)) max = Math.max(max, 5000);
  // YouTube Skills (29 Dec 2026): long answers (5 hooks + a full script, packages) keep
  // their own bigger limits even when the Settings limit is lower.
  max = Math.max(max, skillTokenBudget(label));
  // DeepSeek (29 Dec 2026) spent all 6000 tokens thinking about a script and wrote nothing,
  // so the script was asked for again: its scripts get room for thinking and the answer.
  if (/deepseek\.com/i.test(baseUrl) && /story generation/i.test(label) && !/text mode/i.test(label)) max = Math.max(max, Number(process.env.DEEPSEEK_STORY_MAX_TOKENS) || 12000);
  if (/sarvam\.ai/i.test(baseUrl)) max = Math.min(max, Number(process.env.SARVAM_MAX_TOKENS) || 4096);
  return max;
}
// Thinking settings for AIs whose thinking counts toward max_tokens: short thinking for
// scripts, off for everything else and for a retry after a cut-off script (thinking = null).
// DeepSeek (26 Dec 2026) thinks at "high" effort unless told otherwise.
// The quality check thinks harder than the writer (28 Dec 2026): it has to catch the writer's mistakes.
const QA_MAX_TOKENS = Number(process.env.QA_MAX_TOKENS) || 5000; // 19 points + proofs (29 Dec 2026)
const isQa = label => /quality check/i.test(label);
function thinkingFields(baseUrl, label, thinking, model = '') {
  // gpt-oss on Groq / Cerebras: reasoning effort high for the check (others keep their default).
  if (isQa(label) && thinking === undefined && /gpt-oss/i.test(model) && /cerebras\.ai/i.test(baseUrl)) return {reasoning_effort: 'high'};
  const on = thinking !== undefined ? thinking !== null : /story generation/i.test(label) || isQa(label);
  if (/sarvam\.ai/i.test(baseUrl)) return {reasoning_effort: on ? (thinking || 'low') : null};
  if (/deepseek\.com/i.test(baseUrl)) return on ? {thinking: {type: 'enabled'}, reasoning_effort: thinking || 'low'} : {thinking: {type: 'disabled'}};
  return {};
}
async function callGroq({ baseUrl, apiKey, model, prompt, label, jsonMode = true, temperature = 0.2, maxOutputTokens = null, thinking, exactMaxTokens = null }) {
  const body = {
    model,
    messages: [
      { role: 'system', content: 'You are a reliable JSON API. Return exactly one valid JSON object. No markdown, no commentary.' },
      { role: 'user', content: prompt }
    ],
    max_tokens: exactMaxTokens || outputCap(baseUrl, label, maxOutputTokens),
    temperature,
    ...thinkingFields(baseUrl, label, thinking, model)
  };

  // GPT-OSS on Groq supports JSON mode. Hidden reasoning keeps reasoning tokens
  // out of the visible JSON response and reduces malformed/empty JSON failures.
  if (jsonMode) {
    body.response_format = { type: 'json_object' };
    // Groq-only options; other providers (Mistral, GitHub, Cohere…) reject unknown fields.
    if (/groq\.com/i.test(baseUrl)) { body.reasoning_format = 'hidden'; body.reasoning_effort = isQa(label) && /gpt-oss/i.test(model) ? 'high' : 'low'; }
  }

  aiProgress(`Waiting for ${label} (${model}).`, { label });
  const r = await fetch(`${baseUrl}/chat/completions`, {
    signal: AbortSignal.timeout(Number(process.env.TEXT_REQUEST_TIMEOUT_MS || 180000)),
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const text = await r.text();
  if (!r.ok) {
    // A retired or unknown model: say so plainly (no point retrying the same model).
    if ((r.status === 404 || r.status === 410 || r.status === 400) && /model/i.test(text) && /(not (?:be )?found|no longer|end of life|does not exist|deprecated|not available|invalid model|unknown model|decommission)/i.test(text)) {
      const detail = (() => { try { const j = JSON.parse(text); return j.detail || j.error?.message || j.message || text; } catch { return text; } })();
      const e = new Error(`The model "${model}" cannot be used any more (${String(detail).slice(0, 220)}). Go to Settings → AI providers → API keys for script providers, click "Load models", pick another model and Save.`);
      e.modelUnavailable = true; e.status = r.status;
      throw e;
    }
    // The provider's own message (not the raw JSON), so short error summaries stay readable.
    const said = (() => { try { const j = JSON.parse(text); const m = j.error?.message || j.message || j.detail || j.error; return typeof m === 'string' ? m : ''; } catch { return ''; } })();
    const e = new Error(`${label} request failed (${r.status}): ${(said || text).slice(0, 1200)}`);
    e.status = r.status;
    // Groq's JSON validator refused the answer (29 Dec 2026): keep what the model wrote, it is
    // often valid JSON with a small slip our own parser can repair.
    try { const j = JSON.parse(text); if (j?.error?.failed_generation) { e.failedGeneration = String(j.error.failed_generation); e.jsonRejected = true; } else if (/validate JSON|json_validate/i.test(text)) e.jsonRejected = true; } catch { if (/validate JSON|json_validate/i.test(text)) e.jsonRejected = true; }
    throw e;
  }
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`${label} returned an invalid API response.`); }
  recordTokens({provider: providerNameFor(baseUrl), model, label, raw: data});
  const content = data?.choices?.[0]?.message?.content || '';
  return { data, content, cutOff: data?.choices?.[0]?.finish_reason === 'length', maxTokens: body.max_tokens };
}

// What the model wrote before Groq's JSON validator refused it, if our parser can read it.
function recoverRejected(error, label) {
  if (!error?.failedGeneration) return null;
  try { const out = parseJson(error.failedGeneration, label); aiProgress(`${label}: the AI's answer had a small JSON slip; repaired it.`, {label}); return out; } catch { return null; }
}

async function requestJson({ baseUrl, apiKey, model, prompt, label, temperature = 0.2, maxOutputTokens = null }) {
  if (!apiKey) throw new Error(`${label} API key is not configured.`);

  let firstError = null;
  try {
    const first = await callGroq({ baseUrl, apiKey, model, prompt, label, jsonMode: true, temperature, maxOutputTokens });
    try { return parseJson(first.content, label); } catch (parseError) {
      // Cut off at the output limit: the same request in text mode would be cut off too.
      if (first.cutOff) { const e = new Error(`${label}: the answer was cut off at the output limit (${first.maxTokens} tokens, thinking included).`); e.cutOff = true; e.preview = String(first.content || '').slice(0, 200); throw e; }
      throw parseError;
    }
  } catch (error) {
    if (error?.cutOff) throw error;
    const recovered = recoverRejected(error, label);
    if (recovered) return recovered;
    firstError = error;
  }

  // Never immediately fire the text fallback after a 429: that fallback is a
  // second token request and can make Groq TPM exhaustion worse. Respect the
  // provider's suggested delay and retry the same compact request once.
  if (isRateLimitError(firstError)) return rateLimitRetry({ baseUrl, apiKey, model, prompt, label, temperature, maxOutputTokens, firstError });

  // Groq can return HTTP 400 when its JSON validator cannot validate a model
  // generation. Retry once without JSON mode; the prompt still requires JSON,
  // and our parser validates/recoveries the returned object locally.
  if (firstError?.modelUnavailable) throw firstError;
  // The text-mode retry is only for answers the JSON validator rejected. After a timeout
  // (the same model would just be slow again) or an account refusal (401/402/403: key,
  // plan or permission) it only doubled the wait, so the next provider is tried instead.
  if (firstError?.name === 'TimeoutError' || firstError?.name === 'AbortError') {
    throw new Error(`${label} timed out after ${Math.round(Number(process.env.TEXT_REQUEST_TIMEOUT_MS || 180000) / 1000)}s without an answer.`);
  }
  if ([401, 402, 403].includes(firstError?.status)) throw firstError;
  try {
    const fallback = await callGroq({ baseUrl, apiKey, model, prompt, label: `${label} text fallback`, jsonMode: false, temperature, maxOutputTokens });
    return parseJson(fallback.content, label);
  } catch (secondError) {
    // If the fallback itself is rate-limited, do not make another token-heavy
    // request. Surface the actual provider error instead.
    if (isRateLimitError(secondError)) {
      const waitMs = retryAfterMsFromError(secondError, 6500);
      throw new Error(`${label} rate-limited during fallback. Retry after about ${Math.ceil(waitMs / 1000)}s. ${secondError?.message || secondError}`);
    }
    const firstMsg = firstError?.message || 'unknown JSON-mode error';
    const secondMsg = secondError?.message || 'unknown fallback error';
    throw new Error(`${label} failed after JSON-mode + text fallback. First: ${firstMsg} | Fallback: ${secondMsg}`);
  }
}

// Per-minute limit (Groq's free plan: 8,000 tokens a minute on gpt-oss-120b, 26 Dec 2026):
// wait as long as the AI says (at least 3 s), then once more until the minute is over,
// instead of failing. A request bigger than the whole per-minute limit gets a smaller
// answer allowance. A daily limit is not waited out: the next AI is tried at once.
export const RATE_LIMIT_WAITS = {firstMinMs: 3000, maxMs: 65000, secondMinMs: 30000};
function minuteLimitNumbers(error) {
  const m = String(error?.message || '').match(/Limit\s+(\d+),\s*Used\s+(\d+),\s*Requested\s+(\d+)/i);
  return m ? {limit: Number(m[1]), used: Number(m[2]), requested: Number(m[3])} : null;
}
const isDailyLimit = error => /per day|\(TPD\)|\(RPD\)|daily/i.test(String(error?.message || ''));
async function rateLimitRetry({ baseUrl, apiKey, model, prompt, label, temperature, maxOutputTokens, firstError, sleepImpl = sleep }) {
  const who = providerNameFor(baseUrl);
  if (isDailyLimit(firstError)) throw new Error(`${label}: ${who}'s daily limit is used up; trying the next AI. ${firstError.message}`);
  let lastError = firstError, exactMaxTokens = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const n = minuteLimitNumbers(lastError);
    if (n && n.requested > n.limit) {
      const current = exactMaxTokens || outputCap(baseUrl, label, maxOutputTokens);
      exactMaxTokens = Math.max(1200, current - (n.requested - n.limit) - 300);
    }
    const asked = retryAfterMsFromError(lastError, 6500);
    const waitMs = Math.min(RATE_LIMIT_WAITS.maxMs, Math.max(attempt === 1 ? RATE_LIMIT_WAITS.firstMinMs : RATE_LIMIT_WAITS.secondMinMs, asked));
    aiProgress(`${label}: ${who} is at its per-minute limit; waiting ${Math.round(waitMs / 1000)}s and trying again (${attempt} of 2).`, {label, level: 'warning'});
    await untilStopped(sleepImpl(waitMs));
    try {
      const retry = await callGroq({ baseUrl, apiKey, model, prompt, label: `${label} rate-limit retry`, jsonMode: true, temperature, maxOutputTokens, exactMaxTokens });
      return parseJson(retry.content, label);
    } catch (retryError) {
      const recovered = recoverRejected(retryError, label);
      if (recovered) return recovered;
      // The wait is over: a JSON-validator refusal gets the text-mode try it would have got without the wait.
      if (retryError?.jsonRejected) {
        const fallback = await callGroq({ baseUrl, apiKey, model, prompt, label: `${label} text fallback`, jsonMode: false, temperature, maxOutputTokens, exactMaxTokens });
        return parseJson(fallback.content, label);
      }
      if (!isRateLimitError(retryError)) throw retryError;
      if (isDailyLimit(retryError)) throw new Error(`${label}: ${who}'s daily limit is used up; trying the next AI. ${retryError.message}`);
      lastError = retryError;
    }
  }
  throw new Error(`${label}: ${who} was still at its per-minute limit after waiting twice. ${lastError?.message || lastError}`);
}
export const _rateLimitRetry = rateLimitRetry;

export class OpenAICompatibleProvider {
  constructor({ name, apiKey, baseUrl, model, textSettings = {} }) {
    this.name = name; this.apiKey = apiKey; this.baseUrl = baseUrl; this.model = model; this.temperature=Number.isFinite(Number(textSettings.temperature))?Number(textSettings.temperature):0.2; this.maxOutputTokens=Number(textSettings.maxOutputTokens)||null;
    // Picture check (utils/sceneMatch.js) only for providers with a model that can see
    // pictures; others don't get the method, so the provider chain passes over them quietly.
    this.visionModel = visionModelFor(name);
    if (this.visionModel) this.checkImageMatch = (jpeg, instruction, brief) => requestImageJson({baseUrl: this.baseUrl, apiKey: this.apiKey, model: this.visionModel, label: `${this.name} picture check`, text: `${instruction}\n\nSCENE:\n${brief}`, jpeg});
  }

  async generateStory({ series, channelProfile={}, characters=[], episodeNumber, topic, recentStories=[], language=channelProfile.language||series?.language||'English', format=channelProfile.content?.primaryFormat||'Short', durationSec=55, hookStyle=channelProfile.content?.hookStyle||'Curiosity', audience=channelProfile.audience?.description||series?.targetAge||'General audience' }) {
    const profile=channelProfile||{};
    const characterText=characters.map(c=>`${c.name}: ${c.personality||''}. Appearance: ${c.appearance||''}. Voice: ${c.voiceProfile||'natural, engaging narration'}`).join('\n');
    const visual=profile.visual||{},content=profile.content||{},narration=profile.narration||{},editorial=profile.editorial||{};
    const prompt=`Create one original YouTube ${format} for this channel.\nChannel: ${series.name}\nChannel premise: ${series.premise}\nNiche: ${profile.niche||series.niche||'General'}\nSub-niche: ${profile.subNiche||'Not specified'}\nTarget audience: ${audience}\nAudience knowledge level: ${profile.audience?.knowledgeLevel||'general'}\nLanguage: ${language}\nChannel content style: ${content.primaryFormat||'Explainer'}\nContent tone: ${content.tone||'Engaging and audience-appropriate'}\nStorytelling approach: ${content.storytellingApproach||'Clear and niche-appropriate'}\nPacing: ${content.pacing||'Dynamic but easy to follow'}\nVisual style: ${visual.style||series.visualStyle||'Cinematic, high-quality visuals'}\nAspect ratio: ${visual.aspectRatio||'9:16'}\nNarration style: ${narration.voiceStyle||'Natural, clear and engaging'}\nChannel strategy: ${JSON.stringify(series.contentStrategy||{})}\nChannel research summary: ${JSON.stringify(series.channelResearch?.strategy||{})}\nChannel profile: ${JSON.stringify({...profile,storyPlan:undefined})}\nCreator rules: ${(series.rules||[]).join('; ')}\nCharacters or recurring hosts (use only when relevant to this channel):\n${characterText||'No recurring fictional characters required; use real-world subjects, presenters, objects, locations or demonstrations as appropriate.'}\nEpisode: ${episodeNumber}\nRecent generated videos (DO NOT repeat these topics/titles): ${JSON.stringify(recentStories)}\nTopic: ${topic||'choose a fresh topic that fits the channel niche and strategy'}\n\nRequirements: at most ${durationSec} seconds of narration (${lengthAim(durationSec, language)}); ${sceneRule(durationSec,{planned:Boolean(profile?.storyPlan),facts:isFactProfile(profile)})}; write title, hook, topic, narration and on-screen text in ${language}; use natural language for the target audience (${audience}); a ${hookStyle} hook: ${HOOK_RULE}; put that exact hook as the FIRST words of scene 1 narration; scene 1 should focus on the hook only, then move into context in scene 2; plan a meaningful visual/action beat by 5-7 seconds; match the channel's tone, format and visual identity; every visualPrompt must depict the exact subjects, action, setting and objects described by its narration; ${STORY_VISUAL_PROMPT_RULE} never make a generic or unrelated image; use concrete camera composition; do not force cartoon or child-friendly styling unless the channel profile explicitly requests it. Follow editorial safety mode: ${editorial.safetyMode||'standard'}. Keep factual claims appropriately qualified and do not invent sources, statistics or quotations. Follow these originality rules: ${(editorial.originalityRules||[]).join('; ')}. ${profileDirectives(profile)} Return ONLY JSON with title, searchPhrase, topic, hook, script, scenes. Each scene must contain sceneNumber, durationSec, visualPrompt, narration, onScreenText.`;
    const label=`${this.name} story generation`;
    let first;
    try { first=storyFromAnswer(await requestJson({baseUrl:this.baseUrl,apiKey:this.apiKey,model:this.model,prompt,label,temperature:this.temperature,maxOutputTokens:this.maxOutputTokens})); }
    catch(e) { if(!e?.cutOff) throw e; first={ok:false,preview:e.preview}; }
    if(first.ok) return first.story;
    // Some models (Sarvam, 26 Dec 2026) answer JSON mode with an object that has no scenes:
    // ask once more in plain-text mode, and say what came back if that fails too.
    aiProgress(`${this.name} answered without scenes; asking once more in text mode${/sarvam/i.test(this.baseUrl)?', with thinking off':''}.`, {label});
    const fb=await callGroq({baseUrl:this.baseUrl,apiKey:this.apiKey,model:this.model,prompt,label:`${label} text mode`,jsonMode:false,temperature:this.temperature,maxOutputTokens:this.maxOutputTokens,thinking:null});
    let second; try { second=storyFromAnswer(parseJson(fb.content,label)); } catch(e) { second={ok:false,preview:String(fb.content||'').slice(0,200)}; }
    if(second.ok) return second.story;
    const began=(second.preview||first.preview||'(empty)').replace(/\s+/g,' ').slice(0,200);
    if(fb.cutOff) throw new Error(`${label}: the answer was cut off at the output limit (${fb.maxTokens} tokens, thinking included) before the scenes (answer began: ${began})`);
    throw new Error(`${label} returned a script with no scenes (answer began: ${began})`);
  }

  async qualityCheck({ story, series, channelProfile={}, focus='' }) {
    const pack=qaPack(channelProfile);
    const compactStory={title:story?.title,topic:story?.topic,hook:story?.hook,scenes:Array.isArray(story?.scenes)?story.scenes.map(s=>({sceneNumber:s.sceneNumber,narration:s.narration,onScreenText:s.onScreenText,visualPrompt:s.visualPrompt,...(s.stockQuery?{stockQuery:s.stockQuery}:{})})):[]};
    const prompt=`Review this YouTube video script for the channel profile below. Evaluate niche relevance, audience suitability, factual reliability where applicable, originality, clarity, structure, narration quality and production readiness. Do not apply children's-content assumptions unless the profile safetyMode explicitly says kids-and-family. Channel profile: ${JSON.stringify(channelProfile)}. Creator rules: ${(series?.rules||[]).join('; ')}. Check only supplied content and flag unsupported factual claims, unsafe instructions, plagiarism-like copying, misleading claims or audience mismatch. ${pack.checklist}${focus?` EXTRA CHECK: ${focus}`:''} ${pack.answerRule}Return ONLY JSON in this shape: ${pack.json}. Keep each note short (at most 8 notes). STORY: ${JSON.stringify(compactStory)}`;
    // Room to think and answer every point (thinking counts toward max_tokens on these AIs).
    return applyQaChecks(await requestJson({baseUrl:this.baseUrl,apiKey:this.apiKey,model:this.model,prompt,label:`${this.name} quality check`,temperature:Math.min(this.temperature,0.3),maxOutputTokens:QA_MAX_TOKENS}),pack);
  }

  async generateJson(instruction, input = {}, label = 'JSON generation') {
    const prompt = `${instruction}\n\nINPUT JSON:\n${JSON.stringify(input, null, 2)}\n\nReturn ONLY one valid JSON object. Do not wrap it in markdown. Do not add commentary. Make the response complete and concise enough to fit the output limit.`;
    return requestJson({ baseUrl: this.baseUrl, apiKey: this.apiKey, model: this.model, prompt, label: `${this.name} ${label}`, temperature: this.temperature, maxOutputTokens: this.maxOutputTokens });
  }

  async testConnection() {
    return requestJson({
      baseUrl: this.baseUrl, apiKey: this.apiKey, model: this.model,
      prompt: 'Return only JSON: {"ok":true,"message":"connection successful"}.',
      label: `${this.name} connection test`
    });
  }
}

// A story answer in the shape the app expects: scenes may come nested one level down
// ({"story":{...}}), under another name ("Scenes", "scene_list") or with the spoken text
// under another key ("text", "voiceover", "script").
const SCENE_KEYS = ['scenes', 'Scenes', 'scene_list', 'sceneList', 'scene'];
const NARRATION_KEYS = ['narration', 'Narration', 'text', 'voiceover', 'voice_over', 'script', 'dialogue', 'spokenText', 'spoken_text'];
export function storyFromAnswer(answer) {
  const preview = (() => { try { return JSON.stringify(answer).slice(0, 200); } catch { return String(answer).slice(0, 200); } })();
  const findScenes = o => (o && typeof o === 'object' ? SCENE_KEYS.map(k => o[k]).find(Array.isArray) : null);
  let story = answer && typeof answer === 'object' && !Array.isArray(answer) ? answer : {};
  if (Array.isArray(answer)) story = {scenes: answer};
  if (!findScenes(story)) {
    const inner = Object.values(story).find(v => v && typeof v === 'object' && !Array.isArray(v) && findScenes(v));
    if (inner) story = {...story, ...inner};
  }
  const raw = findScenes(story) || [];
  const scenes = raw.map((s, i) => {
    if (typeof s === 'string') return {sceneNumber: i + 1, narration: s};
    const narration = NARRATION_KEYS.map(k => s?.[k]).find(v => typeof v === 'string' && v.trim()) || '';
    return {...s, sceneNumber: Number(s?.sceneNumber || s?.scene_number || s?.number) || i + 1, narration};
  }).filter(s => String(s.narration).trim());
  return scenes.length ? {ok: true, story: {...story, scenes}} : {ok: false, preview};
}

// Model that can look at pictures, per provider: <NAME>_VISION_MODEL in .env (e.g.
// GROQ_VISION_MODEL), "off" to turn it off. Mistral has a default. Groq shut down its last
// picture model (llama-4-scout) on 17 Jul 2026 and has none now, so Groq is skipped for
// picture checks unless GROQ_VISION_MODEL names a new one (29 Dec 2026).
const VISION_DEFAULTS = {MISTRAL: 'mistral-small-latest'};
export function visionModelFor(name, environment = process.env) {
  const key = String(name || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const set = String(environment[`${key}_VISION_MODEL`] ?? '').trim();
  if (/^(off|none|false|0)$/i.test(set)) return '';
  return set || VISION_DEFAULTS[key] || '';
}
async function requestImageJson({baseUrl, apiKey, model, label, text, jpeg, fetchImpl = fetch}) {
  if (!apiKey) throw new Error(`${label}: API key is not configured.`);
  const r = await fetchImpl(`${baseUrl}/chat/completions`, {
    signal: AbortSignal.timeout(60000), method: 'POST',
    headers: {Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({model, temperature: 0, max_tokens: 300, response_format: {type: 'json_object'},
      messages: [{role: 'user', content: [{type: 'text', text}, {type: 'image_url', image_url: {url: `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}`}}]}]})
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`${label} failed (${r.status}) with model ${model}: ${body.slice(0, 200)}`);
  let data; try { data = JSON.parse(body); } catch { throw new Error(`${label} returned an unreadable answer.`); }
  recordTokens({provider: providerNameFor(baseUrl), model, label, raw: data});
  return parseJson(data?.choices?.[0]?.message?.content || '', label);
}

// Any OpenAI-compatible script provider from the catalog (OpenRouter, Mistral,
// GitHub Models, SambaNova, NVIDIA, Cloudflare, Cohere, Ollama).
export function compatibleProvider({ name, apiKey, baseUrl, model, textSettings }) {
  return new OpenAICompatibleProvider({ name, apiKey: apiKey || 'not-needed', baseUrl: String(baseUrl || '').replace(/\/+$/, ''), model, textSettings });
}

export class GroqProvider extends OpenAICompatibleProvider {
  constructor(model = env.groqTextModel, textSettings = {}) { super({ name: 'Groq', apiKey: env.groqKey, baseUrl: 'https://api.groq.com/openai/v1', model: model || env.groqTextModel, textSettings }); }
}

export class CerebrasProvider extends OpenAICompatibleProvider {
  constructor(model = env.cerebrasTextModel, textSettings = {}) { super({ name: 'Cerebras', apiKey: env.cerebrasKey, baseUrl: 'https://api.cerebras.ai/v1', model: model || env.cerebrasTextModel, textSettings }); }
}

// Model ids the provider offers to this key (OpenAI-compatible GET /models).
const NOT_CHAT = /(embed|rerank|guard|safety|whisper|tts|speech|transcri|audio|image|vision-only|clip|ocr|retriever|nemoretriever|parse|reward|moderation|dall-e|sdxl|flux|stable-diffusion|-vl\b)/i;
export async function listCompatibleModels({ baseUrl, apiKey, fetchImpl = fetch }) {
  const r = await fetchImpl(`${String(baseUrl).replace(/\/+$/, '')}/models`, { headers: { Authorization: `Bearer ${apiKey || 'not-needed'}` }, signal: AbortSignal.timeout(20000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`Could not load the model list (${r.status}): ${text.slice(0, 300)}`);
  let data; try { data = JSON.parse(text); } catch { throw new Error('The provider returned an unreadable model list.'); }
  const items = Array.isArray(data) ? data : (data.data || data.models || data.result || []);
  const ids = [...new Set(items.map(m => typeof m === 'string' ? m : (m.id || m.name)).filter(Boolean).map(String))];
  return ids.filter(id => !NOT_CHAT.test(id)).sort((a, b) => (Number(b.endsWith(':free')) - Number(a.endsWith(':free'))) || a.localeCompare(b));
}
