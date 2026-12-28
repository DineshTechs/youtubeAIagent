import {planDirective} from '../utils/storyPlan.js';
import {factSettingsOf} from '../utils/stockClips.js';
import {exampleDirective} from '../utils/storyExamples.js';
import {characterDirectives} from '../utils/characterRules.js';
import {retentionDirectives} from '../utils/retention.js';
import {searchTitleDirective} from '../utils/searchTitle.js';
const asText=(value,fallback='')=>String(value??'').trim()||fallback;
export const HOOK_STYLES=['Curiosity','Question','Surprise','Emotional','Problem / Solution'];
export const DEFAULT_DURATION_SEC=55;
// Per-video defaults now live on the profile. Duration is clamped to Shorts-friendly bounds.
export function normalizeDuration(value,fallback=DEFAULT_DURATION_SEC){const n=Number(value);return Number.isFinite(n)&&n>0?Math.max(20,Math.min(180,Math.round(n))):fallback;}
export function normalizeHookStyle(value,fallback='Curiosity'){const v=String(value||'').trim();return HOOK_STYLES.find(h=>h.toLowerCase()===v.toLowerCase())||fallback;}
const asList=value=>Array.isArray(value)?value.map(x=>String(x||'').trim()).filter(Boolean):[];

export const SUBTITLE_MODES=['default','on','off'];
export const SUBTITLE_POSITIONS=['default','bottom','center','top'];
const asVoices=v=>v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[String(k),String(x||'').trim()]).filter(([,x])=>x)):{};

export function buildChannelProfile(series={},overrides={}){
  const base=series?.channelProfile&&typeof series.channelProfile==='object'?series.channelProfile:{};
  const override=overrides.channelProfile&&typeof overrides.channelProfile==='object'?overrides.channelProfile:{};
  const saved={...base,...override,
    audience:{...(base.audience||{}),...(override.audience||{})},
    content:{...(base.content||{}),...(override.content||{})},
    visual:{...(base.visual||{}),...(override.visual||{})},
    narration:{...(base.narration||{}),...(override.narration||{})},
    editorial:{...(base.editorial||{}),...(override.editorial||{})}
  };
  const audienceSaved=saved.audience&&typeof saved.audience==='object'?saved.audience:{};
  const visualSaved=saved.visual&&typeof saved.visual==='object'?saved.visual:{};
  const narrationSaved=saved.narration&&typeof saved.narration==='object'?saved.narration:{};
  const contentSaved=saved.content&&typeof saved.content==='object'?saved.content:{};
  const niche=asText(overrides.niche,asText(series.niche,asText(saved.niche,'General')));
  const explicitAudience=asText(overrides.audience,asText(audienceSaved.description,asText(saved.targetAudience,'')));
  const kidsNiche=/\b(kids?|children|preschool|toddler|nursery|cartoon for children)\b/i.test(`${niche} ${explicitAudience}`);
  const audienceDescription=asText(overrides.audience,asText(audienceSaved.description,asText(saved.targetAudience,(kidsNiche?asText(series.targetAge,'Children'):(asText(series.targetAge,'General audience')==='4-8'?'General audience':asText(series.targetAge,'General audience'))))));
  const language=asText(overrides.language,asText(saved.language,asText(series.language,'English')));
  const visualStyle=asText(overrides.visualStyle,asText(visualSaved.style,asText(series.visualStyle,'Cinematic, high-quality visuals')));
  const format=asText(overrides.channelContentFormat,asText(contentSaved.primaryFormat,asText(saved.contentFormat,'Explainer')));
  const aspectRatio=asText(overrides.aspectRatio,asText(visualSaved.aspectRatio,asText(saved.aspectRatio,'9:16')));
  const safetyMode=asText(saved.safetyMode,kidsNiche?'kids-and-family':'standard');
  return {
    version:1,channelName:asText(saved.channelName,asText(series.name,'YouTube Channel')),
    niche,subNiche:asText(saved.subNiche,''),premise:asText(series.premise,'Create original, useful content for this channel.'),
    audience:{description:audienceDescription,ageRange:asText(overrides.ageRange,asText(audienceSaved.ageRange,'')),knowledgeLevel:asText(audienceSaved.knowledgeLevel,'general'),interests:asList(audienceSaved.interests)},
    language,
    content:{primaryFormat:format,formats:asList(contentSaved.formats).length?asList(contentSaved.formats):[format],tone:asText(overrides.tone,asText(contentSaved.tone,asText(saved.tone,'Engaging and audience-appropriate'))),storytellingApproach:asText(contentSaved.storytellingApproach,'Clear, coherent and niche-appropriate'),pacing:asText(contentSaved.pacing,'Dynamic but easy to follow'),hookStyle:normalizeHookStyle(asText(overrides.hookStyle,asText(contentSaved.hookStyle,'Curiosity'))),durationSec:normalizeDuration(overrides.durationSec??contentSaved.durationSec),callToAction:asText(contentSaved.callToAction,'Natural and relevant to the channel'),topicSource:['queue-then-trending','trending','queue'].includes(contentSaved.topicSource)?contentSaved.topicSource:'queue-then-trending',trendRegion:/^[A-Z]{2}$/.test(String(contentSaved.trendRegion||''))?contentSaved.trendRegion:'IN',videoStyle:contentSaved.videoStyle==='facts'?'facts':'story'},
    // Fact videos (28 Dec 2026): their own settings (stock clip sources, AI fallback…).
    factVideo:factSettingsOf(saved),
    visual:{style:visualStyle,aspectRatio,colorPalette:asText(visualSaved.colorPalette,'Consistent with the channel identity'),realism:asText(visualSaved.realism,'Match the selected visual style'),subtitleSafeArea:visualSaved.subtitleSafeArea!==false,avoidTextInImages:visualSaved.avoidTextInImages!==false,subtitles:SUBTITLE_MODES.includes(visualSaved.subtitles)?visualSaved.subtitles:'default',subtitlePosition:SUBTITLE_POSITIONS.includes(visualSaved.subtitlePosition)?visualSaved.subtitlePosition:'default'},
    narration:{voiceStyle:asText(overrides.voiceStyle,asText(narrationSaved.voiceStyle,'Natural, clear and engaging')),audience:audienceDescription,pace:asText(narrationSaved.pace,'Natural'),energy:asText(narrationSaved.energy,'Confident and engaging'),language,voices:asVoices(narrationSaved.voices),gender:['male','female'].includes(narrationSaved.gender)?narrationSaved.gender:''},
    editorial:{safetyMode,factChecking:saved.editorial?.factChecking!==false,avoidTopics:asList(saved.editorial?.avoidTopics),originalityRules:asList(saved.editorial?.originalityRules).length?asList(saved.editorial.originalityRules):['Create original scripts and visuals','Do not copy source-channel scripts, titles or distinctive creative work','Avoid unsupported factual claims']},
    source:saved.source||'user-configured-or-legacy-series'
  };
}
export function channelProfileSummary(profile){return {niche:profile.niche,audience:profile.audience.description,language:profile.language,format:profile.content.primaryFormat,tone:profile.content.tone,visualStyle:profile.visual.style,aspectRatio:profile.visual.aspectRatio,voiceStyle:profile.narration.voiceStyle,safetyMode:profile.editorial.safetyMode};}

// Explicit, non-JSON instructions for profile rules the script model must follow.
// Length and explanation rules. Only added when the worker sets profile.scriptTarget
// ({seconds, words} = the maximum) for a real generation, so other callers see no change.
export function depthDirectives(t){
  const seconds=Number(t?.seconds),words=Number(t?.words);
  if(!seconds||!words)return '';
  return [
    `LENGTH: ${seconds} seconds is the MAXIMUM, not a target. The narration of all scenes together must stay under about ${words} spoken words. Write exactly as much as the idea needs to be complete and clearly explained: shorter is good when nothing is missing, but never cut the example or the explanation short to save time, and never pad with repetition or filler to fill time.`,
    `This limit and the channel premise take priority over any length, pacing or "fast cuts" mentioned in the channel strategy or channel research summary above. After the hook, use complete spoken sentences.`,
    `EXPLAIN, do not just state. When the video teaches a lesson, idea or fact, build it in this order across the scenes: (1) the hook; (2) the teaching itself in plain words; (3) one concrete example - a specific person in a specific situation, what they did and what happened because of it - and the example must clearly prove this exact teaching, never a loosely related or contradicting one; (4) say in so many words how the example shows the teaching and why it works; (5) how the viewer can use it in today's life (work, money, friends, family); (6) one practical takeaway.`,
    `Every claim needs its reason or example. Never end a scene on a bare statement the viewer has to take on trust, and never leave the story unfinished.`
  ].join(' ');
}

export function profileDirectives(profile={}){
  const out=[];
  const cta=String(profile?.content?.callToAction||'').trim();
  if(cta&&cta!=='Natural and relevant to the channel')out.push(`End the final scene with this call to action, phrased naturally in the video language: ${cta}.`);
  const avoid=Array.isArray(profile?.editorial?.avoidTopics)?profile.editorial.avoidTopics.filter(Boolean):[];
  if(avoid.length)out.push(`Never cover, mention or show these topics/words: ${avoid.join('; ')}.`);
  // Viewer-retention rules (hook, length, loop ending, multi-part stories, what worked before).
  if(Array.isArray(profile?.scriptFeedback)&&profile.scriptFeedback.length)out.push(`The previous draft of this script was rejected because: ${profile.scriptFeedback.join('; ')}. Write every scene as full spoken sentences (no headings or fragments), reach the requested length, and never repeat a sentence.`);
  const depth=depthDirectives(profile?.scriptTarget);
  if(depth)out.push(depth);
  const ch=characterDirectives(profile?.characters);
  if(ch)out.push(ch);
  const r=retentionDirectives(profile?.retention);
  if(r)out.push(r);
  out.push(searchTitleDirective());
  // 28 Dec 2026: the story is planned first; the writer gets the plan and two example scripts.
  const plan=planDirective(profile?.storyPlan);
  if(plan)out.push(plan);
  const ex=exampleDirective(profile);
  if(ex)out.push(ex);
  return out.join(' ');
}
