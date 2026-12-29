import { skillTokenBudget } from '../../utils/skillTokens.js';
import {profileDirectives} from '../channelProfile.js';
import {STORY_VISUAL_PROMPT_RULE} from '../../utils/visualPlan.js';
import {aiProgress} from './aiEvents.js';
import {recordTokens} from './tokenUsage.js';
import {sceneRule,HOOK_RULE,storyChecklist,QA_ANSWER_RULE,applyQaChecks,QA_POINTS,qaPack,isFactProfile} from '../../utils/storyCraft.js';
import {lengthAim} from '../../utils/scriptShape.js';
import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';

function requireKey() { if (!env.geminiKey) throw new Error('GEMINI_API_KEY is not configured.'); }
const storySchema={type:'object',properties:{title:{type:'string'},searchPhrase:{type:'string'},topic:{type:'string'},hook:{type:'string'},script:{type:'string'},mood:{type:'string'},scenes:{type:'array',items:{type:'object',properties:{sceneNumber:{type:'integer'},durationSec:{type:'integer'},visualPrompt:{type:'string'},narration:{type:'string'},onScreenText:{type:'string'},stockQuery:{type:'string'}},required:['sceneNumber','durationSec','visualPrompt','narration','onScreenText']}}},required:['title','topic','hook','script','scenes']};
// 29 Dec 2026: story checks also give a one-sentence proof for the key points, written before the verdicts.
const qaSchemaFor=(points,proof=[])=>({type:'object',properties:{...(proof.length?{proof:{type:'object',properties:Object.fromEntries(proof.map(k=>[k,{type:'string'}])),required:proof}}:{}),checks:{type:'object',properties:Object.fromEntries(points.map(k=>[k,{type:'string',enum:['ok','weak','fail']}])),required:points},pass:{type:'boolean'},score:{type:'integer'},notes:{type:'array',items:{type:'string'}}},required:[...(proof.length?['proof']:[]),'checks','pass','score','notes'],propertyOrdering:[...(proof.length?['proof']:[]),'checks','notes','pass','score']});
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
function statusCode(e){return Number(e?.status||e?.code||e?.response?.status||e?.error?.code||0);}
function isDailyQuotaExceeded(e){
 const text=String(e?.message||e||'').toLowerCase();
 const quotaId=String(e?.error?.details?.find?.(d=>d?.['@type']?.includes?.('QuotaFailure'))?.violations?.[0]?.quotaId||'').toLowerCase();
 return text.includes('requests per day limit exceeded') || text.includes('generaterequestsperdayperproject-freetier') || quotaId.includes('generaterequestsperdayperproject-freetier');
}
function isTimeoutError(e){return e?.name==='GeminiTimeoutError'||Number(e?.code)===408||/timed out|timeout/i.test(String(e?.message||''));}
function retryable(e){const s=statusCode(e);return !isDailyQuotaExceeded(e)&&(isTimeoutError(e)||s===408||s===409||s===429||s>=500);}
// model is passed in: this plain function has no `this` (it crashed with "reading 'model'" and hid the quota message; 26 Dec 2026).
function quotaErrorMessage(e,label,model){
 const text=String(e?.message||e||'');
 const retry= text.match(/retry in ([^.]+?)(?:\.|$)/i)?.[1];
 return `Gemini ${label} cannot run because the Gemini Free Tier daily request quota for ${model||'the selected model'} is exhausted${retry?` (retry suggested in ${retry})`:''}. Switch to another configured AI provider in Settings, or use Mock / Development for local testing.`;
}
function delay(attempt){return Math.min(20000,2000*(2**attempt))+Math.floor(Math.random()*800);}
function parseJson(text,label){if(!text)throw new Error(`Gemini ${label} returned an empty response.`);try{return JSON.parse(text)}catch{} const m=text.match(/```json\s*([\s\S]*?)```/i)||text.match(/\{[\s\S]*\}/);if(m){try{return JSON.parse(m[1]||m[0])}catch{}}throw new Error(`Gemini ${label} returned invalid JSON.`);}
function createRequestDeadline(ms,label){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(new Error(`Gemini ${label} timed out after ${Math.round(ms/1000)} seconds.`)),ms);return {signal:controller.signal,clear:()=>clearTimeout(timer),timedOut:()=>controller.signal.aborted};}
function timeoutError(label,ms,cause){const error=new Error(`Gemini ${label} timed out after ${Math.round(ms/1000)} seconds.`,{cause});error.name='GeminiTimeoutError';error.code=408;return error;}
export class GeminiProvider {
 constructor(model = env.geminiTextModel, textSettings = {}){requireKey();this.ai=new GoogleGenAI({apiKey:env.geminiKey});this.model=model || env.geminiTextModel;this.timeoutMs=env.geminiRequestTimeoutMs;this.temperature=Number.isFinite(Number(textSettings.temperature))?Number(textSettings.temperature):0.7;this.maxOutputTokens=Number(textSettings.maxOutputTokens)||2600;}
 async generateJson(prompt, schemaOrInput = {}, label = 'YouTube skill', maxOutputTokens = null){
  // Two contracts are supported:
  // 1) internal story/QA calls: (prompt, responseSchema, label, maxTokens)
  // 2) YouTube Skills: (instruction, input, label)
  const skillCall = arguments.length < 4;
  let requestPrompt = prompt;
  let responseSchema;
  let outputTokens = this.maxOutputTokens;
  if (skillCall) {
    requestPrompt = `${prompt}\n\nINPUT JSON:\n${JSON.stringify(schemaOrInput)}\n\nReturn ONLY a valid JSON object. Do not wrap it in markdown.`;
    // Do not send an empty/generic responseSchema to Gemini. JSON mode alone is
    // more reliable for the heterogeneous 11-skill outputs.
    responseSchema = undefined;
    outputTokens = Math.max(2600, skillTokenBudget(label), /plan review/i.test(label) ? 8000 : 0);
  } else {
    responseSchema = schemaOrInput;
    // A caller's own limit (e.g. 8000 for the quality check, which thinks hard) is used when bigger.
    if (Number(maxOutputTokens) > outputTokens) outputTokens = Number(maxOutputTokens);
  }
  const started=Date.now();
  const attempts=skillCall ? Math.min(2, Number(env.geminiMaxRetries||1)+1) : Number(env.geminiMaxRetries||4)+1;
  const requestTimeoutMs=skillCall?Math.min(90000,this.timeoutMs):this.timeoutMs;
  let timeoutAttemptCount=0;
  for(let attempt=1;attempt<=attempts;attempt++){
   const deadline=createRequestDeadline(requestTimeoutMs,label);
   try{
    console.log(`[Gemini] ${label} attempt ${attempt}/${attempts} (timeout ${Math.round(requestTimeoutMs/1000)}s).`);
    aiProgress(`Waiting for Gemini (${this.model}) — ${label}${attempt>1?`, attempt ${attempt}/${attempts}`:''}; this can take up to ${Math.round(requestTimeoutMs/60000*10)/10} min.`,{provider:'gemini',label,attempt,attempts});
    const config={responseMimeType:'application/json',maxOutputTokens:outputTokens,temperature:this.temperature,thinkingConfig:{thinkingLevel:/quality check|plan review/i.test(label)?'high':'low'},abortSignal:deadline.signal,httpOptions:{timeout:requestTimeoutMs+5000}};
    // Gemini 3.x does not support candidateCount; only add a schema when one is real.
    if(responseSchema) config.responseSchema=responseSchema;
    const response=await this.ai.models.generateContent({model:this.model,contents:requestPrompt,config});
    recordTokens({provider:'Gemini',model:this.model,label:`Gemini ${label}`,raw:response});
    const result=parseJson(response?.text||'',label);
    console.log(`[Gemini] ${label} completed in ${Math.round((Date.now()-started)/1000)}s.`);
    return result;
   }catch(e){
    const timedOut=deadline.timedOut()||isTimeoutError(e);
    if(isDailyQuotaExceeded(e)) throw new Error(quotaErrorMessage(e,label,this.model));
    if(timedOut) timeoutAttemptCount++;
    // A timeout gets one fresh attempt only. This prevents long, overlapping retry storms.
    const canRetryTimeout=timedOut&&timeoutAttemptCount<2;
    if((timedOut&&!canRetryTimeout)||(!timedOut&&(!retryable(e)||attempt>=attempts))) {
      const detail=timedOut?timeoutError(label,requestTimeoutMs,e):e;
      throw new Error(`Gemini ${label} request failed: ${detail?.message||e?.message||e}`);
    }
    const ms=timedOut?Math.min(5000,2000+Math.floor(Math.random()*1000)):delay(attempt-1);
    console.warn(`[Gemini] ${label} attempt ${attempt} failed with ${timedOut?'timeout':(statusCode(e)||'transient error')}. Retrying in ${Math.round(ms/100)/10}s.`);
    aiProgress(`Gemini ${label}: ${timedOut?`no answer after ${Math.round(requestTimeoutMs/1000)}s`:statusCode(e)===429?'busy (HTTP 429 rate limit)':`error ${statusCode(e)||''}`.trim()}; trying again in ${Math.round(ms/1000)}s.`,{provider:'gemini',label,attempt,attempts,level:'warning'});
    await sleep(ms);
   }finally{
    deadline.clear();
   }
  }
 }
 async generateStory({series,channelProfile={},characters=[],episodeNumber,topic,recentStories=[],language=channelProfile.language||series?.language||'English',format=channelProfile.content?.primaryFormat||'Short',durationSec=55,hookStyle=channelProfile.content?.hookStyle||'Curiosity',audience=channelProfile.audience?.description||series?.targetAge||'General audience'}){
  const p=channelProfile||{},content=p.content||{},visual=p.visual||{},narration=p.narration||{},editorial=p.editorial||{};
  const chars=characters.map(c=>`${c.name}: ${c.personality||''}. Appearance: ${c.appearance||''}. Voice: ${c.voiceProfile||'natural, engaging narration'}`).join('\n');
  const prompt=`Create one original YouTube ${format} for this channel.\nChannel: ${series.name}\nPremise: ${series.premise}\nNiche: ${p.niche||series.niche||'General'}\nTarget audience: ${audience}\nLanguage: ${language}\nChannel content style: ${content.primaryFormat||'Explainer'}\nTone: ${content.tone||'Engaging and audience-appropriate'}\nStorytelling: ${content.storytellingApproach||'Clear and niche-appropriate'}\nPacing: ${content.pacing||'Dynamic but easy to follow'}\nVisual style: ${visual.style||series.visualStyle||'Cinematic, high-quality visuals'}\nAspect ratio: ${visual.aspectRatio||'9:16'}\nNarration style: ${narration.voiceStyle||'Natural and engaging'}\nCreator rules: ${(series.rules||[]).join('; ')}\nChannel strategy: ${JSON.stringify(series.contentStrategy||{})}\nChannel profile: ${JSON.stringify(p)}\nCharacters or recurring hosts (only if relevant):\n${chars||'No recurring fictional characters required; use real-world subjects, presenters, objects, places or demonstrations as appropriate.'}\nEpisode: ${episodeNumber}\nRecent videos (do not repeat): ${JSON.stringify(recentStories)}\nTopic: ${topic||'Choose a fresh topic relevant to the channel niche.'}\nRequirements: at most ${durationSec} seconds of narration (${lengthAim(durationSec, language)}); ${sceneRule(durationSec,{planned:Boolean(p?.storyPlan),facts:isFactProfile(p)})} for this short-form mode; write narration, title, hook and on-screen text in ${language}; suit the audience ${audience}; a ${hookStyle} hook: ${HOOK_RULE}; put that exact hook as the FIRST words of scene 1 narration; scene 1 should focus on delivering the hook only, then move into context in scene 2; plan a meaningful visual/action beat by 5-7 seconds; match the channel tone and visual identity. Every scene visualPrompt must directly depict its narration with concrete subjects, action, setting, objects and camera composition. ${STORY_VISUAL_PROMPT_RULE} Do not force child-friendly, cartoon or family-oriented styling unless the profile explicitly calls for it. Apply editorial safety mode ${editorial.safetyMode||'standard'}. Avoid unsupported factual claims, invented statistics or quotations, and copied source material. ${profileDirectives(p)} Return only JSON matching the schema.`;
  // 2600 tokens: 6-7 Hindi scenes with picture descriptions did not fit in 1800 (26 Dec 2026).
  return this.generateJson(prompt,storySchema,'story generation',2600);
 }
 // Looks at a scene picture (small JPEG) and scores how well it shows the scene (see utils/sceneMatch.js).
 async checkImageMatch(jpeg,instruction,brief){
  const deadline=createRequestDeadline(60000,'picture check');
  try{
   const response=await this.ai.models.generateContent({model:this.model,contents:[{role:'user',parts:[{text:`${instruction}\n\nSCENE:\n${brief}`},{inlineData:{mimeType:'image/jpeg',data:Buffer.from(jpeg).toString('base64')}}]}],config:{responseMimeType:'application/json',maxOutputTokens:1500,temperature:0,thinkingConfig:{thinkingLevel:'low'},abortSignal:deadline.signal}});
   recordTokens({provider:'Gemini',model:this.model,label:'Gemini picture check',raw:response});
   return parseJson(response?.text||'','picture check');
  }catch(e){
   if(isDailyQuotaExceeded(e)) throw new Error(quotaErrorMessage(e,'picture check',this.model));
   throw new Error(`Gemini picture check failed: ${deadline.timedOut()?'no answer after 60 seconds':(e?.message||e)}`);
  }finally{deadline.clear();}
 }
 async qualityCheck({story,series,channelProfile={},focus=''}){
  const pack=qaPack(channelProfile);
  const prompt=`Review this YouTube video script against its channel profile. Evaluate niche relevance, audience suitability, factual reliability where applicable, originality, clarity, structure, narration and production readiness. Do not assume children's content unless safetyMode is kids-and-family. Profile: ${JSON.stringify(channelProfile)}. Creator rules: ${(series?.rules||[]).join('; ')}. Story: ${JSON.stringify(story)}. Flag unsupported claims, unsafe instructions, misleading claims, copied material or audience mismatch. ${pack.checklist}${focus?` EXTRA CHECK: ${focus}`:''} Return only JSON matching the schema.`;
  return applyQaChecks(await this.generateJson(`${prompt} ${pack.answerRule}`,qaSchemaFor(pack.points,pack.proofPoints||[]),'quality check',8000),pack);
 }
 async testConnection(){const r=await this.ai.models.generateContent({model:this.model,contents:'Return only JSON: {"ok":true}.',config:{responseMimeType:'application/json',thinkingConfig:{thinkingLevel:'low'},maxOutputTokens:50}});return parseJson(r?.text||'','connection test');}
}
