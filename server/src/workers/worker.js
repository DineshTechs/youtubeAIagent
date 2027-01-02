import fs from 'node:fs/promises';
import path from 'node:path';
import Series from '../models/Series.js';
import {createHash} from 'node:crypto';
import {notify} from '../services/telegram/notifier.js';
import {chooseTopic} from '../services/trends/trendService.js';
import Character from '../models/Character.js';
import Story from '../models/Story.js';
import Video from '../models/Video.js';
import GenerationJob from '../models/GenerationJob.js';
import {getActiveProvider, getAISettings, getMediaSettings, mediaChain, mediaOverride} from '../services/ai/index.js';
import {aiEvents,stopScope,usageJobScope} from '../services/ai/aiEvents.js';
import {tokenLine,fmtTokens,usageSummaryLine} from '../services/ai/tokenUsage.js';
import {env} from '../config/env.js';
import {generateImage,generateSpeech,currentSpeechVoice,lastImageProvider} from '../services/media/openaiMedia.js';
import {speechSignature,readNarrationNote,writeNarrationNote,canReuseNarration,reuseProblem} from '../services/media/narrationReuse.js';
import {generateMockImage,generateMockSpeech} from '../services/media/mockMedia.js';
import {renderVideo,getAudioDuration,addLeadIn,captionFont} from '../services/video/renderer.js';
import {LEAD_IN_SECONDS,engagementSettings,onScreenHook,defaultCta,overlayAss} from '../utils/engagement.js';
import {narrationLooksCut,minSpeechSeconds} from '../utils/audioTiming.js';
import {checkNarration} from '../services/media/narrationCheck.js';
import {runVideoQualityAssurance} from '../services/video/qualityAssurance.js';
import {makeSrt} from '../utils/srt.js';
import {applyOpeningHook,chooseHook,removeRepeatedOpening,hookRepeatsLater,mentionsHookRepeat,FLOW_RECHECK} from '../utils/openingRetention.js';
import {reviseScript,revisionRecheck,MAX_FIX_ROUNDS,polishScript} from '../utils/scriptRevision.js';
import {isFactProfile} from '../utils/storyCraft.js';
import {formatKeyOf,topicFormat,cleanFormats,formatOf,FORMATS} from '../utils/videoFormats.js';
const FORMAT_ASKED=k=>FORMATS[k]?k:null;
import {factSettingsOf} from '../utils/stockClips.js';
import {stockClipForScene} from '../services/media/stockVideo.js';
import {unsplashPhotoForScene} from '../services/media/unsplashPhoto.js';
import {refillTopicsIfLow} from '../services/topics/topicRefill.js';
import {scriptShape,expectedWords,scriptJunk} from '../utils/scriptShape.js';
import {retentionPlan,nextPart,titleWithPart,nextPartCta,storyMood} from '../utils/retention.js';
import {channelInsights,skillDataFor} from '../services/analytics/analyticsService.js';
import {wordCaptionsAss} from '../utils/wordCaptions.js';
import {providerKnowsGender} from '../utils/voiceGender.js';
import {charactersForScene,ensureClosingLine} from '../utils/characterRules.js';
import {cleanSearchPhrase,ensurePhraseInTitle} from '../utils/searchTitle.js';
import {pickTrack} from '../services/media/musicLibrary.js';
import {imageFingerprint,fingerprintDistance,NEAR_DUPLICATE_DISTANCE,variationPrompt} from '../utils/imageSimilarity.js';
import {spawn} from 'node:child_process';
import ffmpegStatic from 'ffmpeg-static';
import {optimizeForGeneration} from '../services/youtubeSkills/index.js';
import {inspectImageText} from '../services/media/imageTextQa.js';
import {buildChannelProfile,channelProfileSummary} from '../services/channelProfile.js';
import {traceSafe} from '../utils/traceSafe.js';
import {buildVisualDirectorInstruction,normalizeVisualPlan,isCurrentVisualPlan,castForScene} from '../utils/visualPlan.js';
import {addCastReference,referencesFor} from '../utils/cloudflareImage.js';
import {checkScenePicture,matchRetryPrompt} from '../utils/sceneMatch.js';
import {recoverInterruptedJobs,HEARTBEAT_INTERVAL_MS} from './recovery.js';
import {buildCleanImageRetryPrompt,promptLimitFor,promptStyleFor,buildSceneImagePrompt as buildSceneImagePromptPure} from '../utils/imagePrompt.js';

let busy=false;
// Short human-readable summary of what OCR actually read (confident words first).
function ocrSummary(qa){
  const words=(qa?.strongWords?.length?qa.strongWords:qa?.reviewWords)||[];
  return words.length?words.map(w=>`"${w.text}" ${w.confidence}%`).join(', '):`"${String(qa?.text||'').slice(0,80)}"`;
}
let currentJobId=null;
export function currentWorkerJob(){return currentJobId?String(currentJobId):null;}

async function traceStage(jobId, stage, input, work, meta={}){
  const stageId=`${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
  const startedAt=new Date();
  await GenerationJob.findByIdAndUpdate(jobId,{$push:{pipelineTrace:{stageId,stage,status:'RUNNING',startedAt,input:traceSafe(input),meta:traceSafe(meta)}}});
  try{
    const output=await work();
    const completedAt=new Date();
    await GenerationJob.findByIdAndUpdate(jobId,{$set:{[`pipelineTrace.$[t].status`]:'COMPLETED',[`pipelineTrace.$[t].completedAt`]:completedAt,[`pipelineTrace.$[t].durationMs`]:completedAt-startedAt,[`pipelineTrace.$[t].output`]:traceSafe(output)},$setOnInsert:{},$push:{logs:{at:new Date(),message:`Pipeline stage ${stage} completed in ${completedAt-startedAt}ms.`,level:'info'}}},{arrayFilters:[{'t.stageId':stageId}]});
    return output;
  }catch(e){
    const completedAt=new Date();
    const cancelled=e?.code==='JOB_CANCELLED'||e?.message==='JOB_CANCELLED';
    await GenerationJob.findByIdAndUpdate(jobId,{$set:{[`pipelineTrace.$[t].status`]:cancelled?'CANCELLED':'FAILED',[`pipelineTrace.$[t].completedAt`]:completedAt,[`pipelineTrace.$[t].durationMs`]:completedAt-startedAt,[`pipelineTrace.$[t].error`]:e.message},$push:{logs:{at:new Date(),message:cancelled?`Pipeline stage ${stage} stopped after cancellation in ${completedAt-startedAt}ms.`:`Pipeline stage ${stage} failed in ${completedAt-startedAt}ms: ${e.message}`,level:cancelled?'warning':'error'}}},{arrayFilters:[{'t.stageId':stageId}]});
    throw e;
  }
}

async function recordYouTubeSkillTraces(jobId, skillRuns=[]){
  if(!Array.isArray(skillRuns)||!skillRuns.length) return;
  const traces=skillRuns.map((run,index)=>({
    stageId:`yt-skill-${Date.now()}-${index}-${Math.random().toString(36).slice(2,7)}`,
    stage:`YT_SKILL_${String(run.skill||'UNKNOWN').toUpperCase().replace(/-/g,'_')}`,
    status:run.status==='FAILED'?'FAILED':run.status==='SKIPPED'?'SKIPPED':'COMPLETED',
    startedAt:new Date(Date.now()-Number(run.durationMs||0)),
    completedAt:new Date(),
    durationMs:Number(run.durationMs||0),
    input:traceSafe(run.input),
    output:traceSafe(run.output),
    error:run.error||undefined,
    meta:traceSafe({...run.meta,type:run.type,skill:run.skill})
  }));
  await GenerationJob.findByIdAndUpdate(jobId,{$push:{pipelineTrace:{$each:traces}}});
}

async function updateJob(jobId,progress,step,message,status='RUNNING',extra={}){
  const set={progress,step,status,lastHeartbeatAt:new Date(),...extra};
  const push={logs:{at:new Date(),message,level:'info'}};
  return GenerationJob.findByIdAndUpdate(jobId,{$set:set,$push:push},{returnDocument:'after'});
}

async function setVideoStatus(videoId,status,message,errorMode='keep',attempt=0){
  const update={$set:{status},$push:{statusHistory:{status,message,at:new Date(),attempt,source:'VIDEO'}}};
  if(errorMode==='clear') update.$unset={error:1};
  if(errorMode==='set') update.$set.error=message;
  const changed=await Video.findOneAndUpdate({_id:videoId,status:{$ne:status}},update,{returnDocument:'after'});
  const event={AWAITING_APPROVAL:'ready',FAILED:'failed',CANCELLED:'cancelled',SCENE_REVIEW:'sceneReady'}[status];
  if(changed&&event)notify(event,{videoId:String(videoId),message});
  return changed;
}

async function assertNotCancelled(jobId,videoId,attempt=0){
  const current=await GenerationJob.findById(jobId).select('status cancelRequested').lean();
  if(current?.status==='CANCELLED'||current?.cancelRequested) {
    if(current.status!=='CANCELLED') await GenerationJob.findByIdAndUpdate(jobId,{$set:{status:'CANCELLED',cancelledAt:new Date(),completedAt:new Date(),step:'CANCELLED'},$push:{logs:{at:new Date(),message:'Job cancelled by user.',level:'warning'}}});
    if(videoId) await setVideoStatus(videoId,'CANCELLED','Generation cancelled by user.','keep',attempt);
    const err=new Error('JOB_CANCELLED'); err.code='JOB_CANCELLED'; throw err;
  }
}

// Each job runs with a Stop check that AI calls can see (services/ai/aiEvents.js), so the
// Stop button also works while a slow AI request is waiting, not only between stages.
async function jobStopped(jobId){
  const current=await GenerationJob.findById(jobId).select('status cancelRequested').lean();
  return current?.status==='CANCELLED'||Boolean(current?.cancelRequested);
}
// usageJobScope: every AI call made for this job is counted for it (token usage per video).
function processJob(job){return stopScope.run(()=>jobStopped(job._id),()=>usageJobScope.run(String(job._id),()=>runJob(job)));}

async function runJob(job){
  busy=true;
  const jobId=job._id;
  currentJobId=jobId;
  // AI provider waits/retries go into this job's log, so the app shows what is happening.
  // Messages from a Test tab run (they carry a testId) are not part of this job.
  const onAiProgress=e=>{if(e?.testId)return;GenerationJob.findByIdAndUpdate(jobId,{$set:{lastHeartbeatAt:new Date()},$push:{logs:{at:e.at||new Date(),level:e.level||'info',message:e.message}}}).catch(()=>{});};
  aiEvents.on('progress',onAiProgress);
  // Each AI call's tokens: a log line, and added to the job's total (26 Dec 2026).
  const onAiUsage=e=>{if(e?.testId||String(e?.jobId||'')!==String(jobId))return;GenerationJob.findByIdAndUpdate(jobId,{$inc:{'tokenUsage.input':e.input||0,'tokenUsage.output':e.output||0,'tokenUsage.thinking':e.thinking||0,'tokenUsage.neurons':e.neurons||0,'tokenUsage.calls':1},$push:{logs:{at:new Date(),level:'info',message:tokenLine(e)}}}).catch(()=>{});};
  aiEvents.on('usage',onAiUsage);
  const attempt=Number(job.retryCount||0);
  let video=null;
  try{
    const resumeId=job.payload?.resumeVideoId;
    let story=null;
    let series=null;
    let characters=[];
    let channelProfile=null;

    await assertNotCancelled(jobId,job.videoId,attempt);
    if(resumeId){
      video=await Video.findById(resumeId).populate('storyId');
      if(!video) throw new Error('Failed video no longer exists.');
      story=video.storyId;
      if(!story) throw new Error('The failed video has no associated story.');
      series=await Series.findById(story.seriesId);
      if(!series) throw new Error('The failed video story belongs to a missing series.');
      if(!video.seriesId) await Video.updateOne({_id:video._id},{$set:{seriesId:series._id}});
      channelProfile=buildChannelProfile(series,{...(job.payload||{}),channelProfile:job.payload?.channelProfile||series.channelProfile});
      characters=await Character.find({seriesId:series._id,active:true});
      channelProfile={...channelProfile,characters:characters.map(c=>({name:c.name,aliases:c.aliases||'',personality:c.personality||'',voiceProfile:c.voiceProfile||'',role:c.role||'main',presence:c.presence||'always',narration:c.narration||'third',closingLine:c.closingLine||''}))};
      await updateJob(jobId,5,'RESUMING','Continuing failed video from saved state.');
      await setVideoStatus(video._id,'ASSETS_GENERATING','Resuming from saved assets.','clear',attempt);
    }else{
      await updateJob(jobId,2,'PLANNING','Loading active universe.');
      series=job.payload?.seriesId ? await Series.findById(job.payload.seriesId) : await Series.findOne({active:true,archived:{$ne:true}}).sort({updatedAt:-1});
      if(!series) throw new Error('No active channel profile. Create or select a channel in Channel / Niche settings.');
      channelProfile=buildChannelProfile(series,{...(job.payload||{}),channelProfile:job.payload?.channelProfile||series.channelProfile});
      characters=await Character.find({seriesId:series._id,active:true});
      channelProfile={...channelProfile,characters:characters.map(c=>({name:c.name,aliases:c.aliases||'',personality:c.personality||'',voiceProfile:c.voiceProfile||'',role:c.role||'main',presence:c.presence||'always',narration:c.narration||'third',closingLine:c.closingLine||''}))};
      const episodeNumber=(await Story.countDocuments({seriesId:series._id}))+1;
      await updateJob(jobId,8,'SCRIPT_GENERATING','Generating original story.');
      const aiProvider=await getActiveProvider();
      // A different AI checks the writer's work when one is available (28 Dec 2026).
      const qaAI=()=>typeof aiProvider?.reviewer==='function'?aiProvider.reviewer():aiProvider;
      await updateJob(jobId,7,'AI_PROVIDER',aiProvider.chain?.length>1?`Script AI in priority order: ${aiProvider.chain.join(' → ')} (the next is tried if one fails).`:`Using ${aiProvider.chain?.[0]||job.payload?.aiProvider||'active'} AI provider.`);
      const recentStories=await Story.find({seriesId:series._id}).sort({createdAt:-1}).limit(12).select('title topic').lean();
      // Retention settings for the script: hook rules, length, loop ending, multi-part stories
      // and what worked on this channel before (from YouTube stats).
      const engStory=engagementSettings((await getAISettings()).video?.engagement);
      const previousStory=await Story.findOne({seriesId:series._id}).sort({createdAt:-1}).select('title topic scenes pipelineData').lean();
      const arc=job.payload?.topic?nextPart({storyParts:engStory.storyParts}):nextPart({storyParts:engStory.storyParts,previous:previousStory});
      let insights='';
      if(engStory.learnFromAnalytics){try{insights=(await channelInsights(series._id))?.summary||'';}catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Channel stats not used this time: ${e.message}`}}});}}
      // The profile's length (e.g. 90 s) is the MAXIMUM for the script, not a target; it is
      // used instead of the engagement default so the prompt never names two lengths.
      const scriptSeconds=job.payload?.durationSec||engStory.targetSeconds||55;
      const scriptLanguage=channelProfile.language||series.language;
      channelProfile={...channelProfile,retention:retentionPlan({...engStory,targetSeconds:scriptSeconds},{arc,insights,language:scriptLanguage}),scriptTarget:{seconds:scriptSeconds,words:expectedWords(scriptSeconds,scriptLanguage)}};
      if(arc.parts>1)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:arc.continues?`Multi-part story: writing part ${arc.part} of ${arc.parts}, continuing “${arc.previousTitle}”.`:`Multi-part story: starting a new story (part 1 of ${arc.parts}).`}}});
      if(insights)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Using what worked on this channel: ${insights.slice(0,300)}`}}});
      // Topic: typed by the user, else the profile's topic source (topic queue and/or current trends).
      let chosen={topic:job.payload?.topic||null,source:'user'};
      if(!chosen.topic&&arc.continues&&arc.topic)chosen={topic:arc.topic,source:'series-part'};
      // A format asked for from its tab with no topic: the AI picks a topic for that format
      // (the queue's next topic may be for another format).
      if(!chosen.topic&&FORMAT_ASKED(job.payload?.videoFormat)){chosen={topic:null,source:'ai-for-format'};}
      else if(!chosen.topic){
        chosen=await traceStage(jobId,'TOPIC_SELECTION',{topicSource:channelProfile?.content?.topicSource||'queue-then-trending',trendRegion:channelProfile?.content?.trendRegion||'IN'},()=>chooseTopic(series,{provider:aiProvider}));
        await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:chosen.topic?`Topic (${chosen.source}${chosen.idea?.trend?`, trend "${chosen.idea.trend}"`:''}): ${chosen.topic}`:`Topic chosen by the AI. ${chosen.note||''}`,level:'info'}}});
      }
      // Video format (30 Dec 2026): a queue topic carries its format ("[money] ..."); otherwise the
      // profile's formats take turns (a counter in the database, safe with the PC and the server).
      const fmtList=cleanFormats(factSettingsOf(channelProfile).formats);
      const labelled=topicFormat(chosen.topic);
      let videoFormat=FORMAT_ASKED(job.payload?.videoFormat)||labelled.format;
      if(!videoFormat){
        if(fmtList.length===1)videoFormat=fmtList[0];
        else{const prev=await Series.findByIdAndUpdate(series._id,{$inc:{formatCursor:1}},{new:false}).select('formatCursor').lean();videoFormat=fmtList[Number(prev?.formatCursor||0)%fmtList.length];}
      }
      channelProfile={...channelProfile,content:{...channelProfile.content,factFormat:videoFormat}};
      await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Format: ${formatOf(videoFormat).name} (${formatOf(videoFormat).nameHi}).`}}});
      const generationTopic=labelled.topic||null;
      // Topic queue (26 Dec 2026): it moves on only once the script has passed its checks.
      // A script that fails keeps its topic for one more try (with a new script); a topic
      // that fails twice in a row is passed over so the queue never gets stuck on it.
      const topicCursorNow=Number.isInteger(chosen.cursor)?chosen.cursor:Number(series.topicCursor||0);
      if(chosen.passedOver)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Passed over ${chosen.passedOver} topic${chosen.passedOver>1?'s':''} in the queue labelled with a format this channel no longer makes.`}}});
      // The used topic goes to topicHistory, and the queue refills itself when few are left (27 Dec 2026).
      const advanceTopic=async()=>{if(!chosen.advanceQueue)return;const q=(series.topicIdeas||[]).filter(Boolean),n=q.length;await Series.findByIdAndUpdate(series._id,{$set:{topicCursor:(topicCursorNow+1)%Math.max(1,n),topicRetry:null},$push:{topicHistory:{$each:[q[topicCursorNow%Math.max(1,n)]].filter(Boolean),$slice:-300}}});refillTopicsIfLow(series._id).catch(e=>console.error('Topic refill failed:',e.message));};
      const topicFailed=async(reason)=>{
        if(!chosen.advanceQueue)return;
        const r=series.topicRetry;
        if(r&&Number(r.cursor)===topicCursorNow&&Number(r.fails)>=1){await advanceTopic();await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:'This topic has now failed twice in a row; the topic queue moves on to the next topic.'}}});}
        else{await Series.findByIdAndUpdate(series._id,{$set:{topicRetry:{cursor:topicCursorNow,fails:1,reason:String(reason||'').slice(0,200),at:new Date()}}});await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:'The topic stays first in the queue, so the next attempt tries it again with a new script.'}}});}
      };
      let storyData=await traceStage(jobId,'STORY_GENERATION',{topic:generationTopic,topicAngle:chosen.idea?.angle||null,language:series.language||'English',topicSource:chosen.source,episodeNumber,seriesId:series._id,niche:series.niche,channelProfile:channelProfileSummary(channelProfile),contentStrategy:series.contentStrategy||null,channelResearch:series.channelResearch?.strategy||null,recentStories,characterCount:characters.length,provider:job.payload?.aiProvider||'active'},()=>aiProvider.generateStory({series,channelProfile,characters,episodeNumber,topic:chosen.idea?.angle?`${generationTopic}. Angle: ${chosen.idea.angle}`:generationTopic,recentStories,language:channelProfile.language,format:job.payload?.format||channelProfile.content.primaryFormat||'Short',durationSec:job.payload?.durationSec||engStory.targetSeconds||55,hookStyle:job.payload?.hookStyle||channelProfile.content.hookStyle,audience:job.payload?.audience||channelProfile.audience.description}),{provider:job.payload?.aiProvider||'active',topicSource:chosen.source||(chosen.topic?'topic-queue':'ai-selected')});
      // Too thin a script (a 3-word scene, far too few words for the length, a repeated
      // sentence) is written once more with the problems spelled out.
      {
        const target=job.payload?.durationSec||engStory.targetSeconds||55;
        const shape=scriptShape(storyData,{targetSeconds:target,language:channelProfile.language,format:formatKeyOf(channelProfile)});
        if(!shape.ok){
          await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Script needs another pass (${shape.problems.join('; ')}). Fixing the same script first.`}}});
          // 27 Dec 2026: expand / fix the SAME story first (keeps a good story, adds explanation);
          // only if that does not help is a new script written, as before.
          let fixedInPlace=false;
          const rev=await reviseScript({provider:aiProvider,story:storyData,problems:shape.problems,language:channelProfile.language,maxSeconds:target,format:formatKeyOf(channelProfile)});
          if(rev.revised){
            const shapeR=scriptShape(rev.story,{targetSeconds:target,language:channelProfile.language,format:formatKeyOf(channelProfile)});
            if(shapeR.problems.length<shape.problems.length+(shapeR.ok?1:0)){storyData=rev.story;fixedInPlace=true;await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:shapeR.ok?'info':'warning',message:shapeR.ok?`Fixed the same script: fine now (${shapeR.words} words).`:`Fixed the same script; better but still: ${shapeR.problems.join('; ')}.`}}});}
          }
          if(!fixedInPlace)try{
            const again=await aiProvider.generateStory({series,channelProfile:{...channelProfile,scriptFeedback:shape.problems},characters,episodeNumber,topic:chosen.idea?.angle?`${generationTopic}. Angle: ${chosen.idea.angle}`:generationTopic,recentStories,language:channelProfile.language,format:job.payload?.format||channelProfile.content.primaryFormat||'Short',durationSec:target,hookStyle:job.payload?.hookStyle||channelProfile.content.hookStyle,audience:job.payload?.audience||channelProfile.audience.description});
            const shape2=scriptShape(again,{targetSeconds:target,language:channelProfile.language,format:formatKeyOf(channelProfile)});
            if(again?.scenes?.length&&shape2.problems.length<shape.problems.length+(shape2.ok?1:0)){storyData=again;await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:shape2.ok?'info':'warning',message:shape2.ok?`Rewritten script is fine (${shape2.words} words).`:`Rewritten script is better but still: ${shape2.problems.join('; ')}.`}}});}
            else await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`The rewrite was not better; keeping the first script. The narration check will review it.`}}});
          }catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Could not rewrite the script (${e.message}); keeping the first one.`}}});}
        }
      }
      // Stop here, before any pictures or narration, if the final script is clearly unusable.
      // The topic is kept (the queue moves on only below) and the next attempt writes a new script.
      {
        const target=job.payload?.durationSec||engStory.targetSeconds||55;
        const junk=scriptJunk(storyData,{targetSeconds:target,language:channelProfile.language,format:formatKeyOf(channelProfile)});
        if(junk.junk){await topicFailed('junk script');}
        if(junk.junk)throw new Error(`Script rejected before making pictures: ${junk.reasons.join('; ')}. No images or narration were made; the next attempt writes a new script.`);
      }
      await assertNotCancelled(jobId,null);
      await updateJob(jobId,14,'YOUTUBE_OPTIMIZING','Running all 11 YouTube Skills and recording each step.');
      // Your published videos' views and viewer drop-off for the yt-viral / yt-retention skills (27 Dec 2026).
      let skillData={};try{skillData=await skillDataFor(series._id);}catch{}
      const youtubeOptimization=await traceStage(jobId,'YOUTUBE_OPTIMIZATION',{topic:job.payload?.topic,title:storyData?.title,sceneCount:Array.isArray(storyData?.scenes)?storyData.scenes.length:0},()=>optimizeForGeneration({
        story:storyData,
        series,
        channelProfile,
        topic:job.payload?.topic,
        jobPayload:{...skillData,...(job.payload||{})},
        onSkillStart:(name)=>updateJob(jobId,14,'YOUTUBE_OPTIMIZING',`Running ${name}...`).catch(()=>{}),
        onSkillDone:(name,ok,ms,error)=>updateJob(jobId,14,'YOUTUBE_OPTIMIZING',`${name} ${ok?'completed':'skipped'} in ${ms}ms${error?`: ${error}`:''}`).catch(()=>{})
      }),{skills:['yt-script','yt-package','yt-edit','yt-comment','yt-plan','yt-viral','yt-retention','yt-shorts','yt-seo','yt-chapters','yt-audit'],totalSkills:11});
      await recordYouTubeSkillTraces(jobId,youtubeOptimization.skillRuns);
      await assertNotCancelled(jobId,null);
      // Apply only safe, directly compatible recommendations to the actual story.
      // Keep the original-language hook if an optimization skill returns a hook
      // in a different script/language (especially important for Hindi narration).
      if(youtubeOptimization.applied?.title) storyData.title=youtubeOptimization.applied.title;
      const originalHook=String(storyData.hook||'').trim();
      // The opening as the script AI wrote it, to put back if a swapped-in hook is said twice.
      const beforeHook={hook:storyData.hook,script:storyData.script,scene1:storyData.scenes?.[0]?.narration};
      const optimizedHook=String(youtubeOptimization.applied?.hook||'').trim();
      const requestedLanguage=job.payload?.language||series.language||'English';
      // The skill's hook is written from the topic only: use it only if it is in the right
      // language, long enough and about what the narration actually says.
      const hookChoice=chooseHook({original:originalHook,optimized:optimizedHook,alternatives:(youtubeOptimization.script?.hooks||[]).slice(0,5),story:storyData,language:requestedLanguage,avoidOverused:engStory.strongHook});
      storyData.hook=hookChoice.hook;
      await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Opening hook: using the ${hookChoice.source==='optimized'?'YouTube-skill':hookChoice.source==='alternative'?'best-scoring alternative':"story's own"} hook (${hookChoice.reason}).`}}});
      let openingHookResult=applyOpeningHook(storyData,requestedLanguage);
      const putBackOpening=()=>{storyData.hook=beforeHook.hook;storyData.script=beforeHook.script;if(storyData.scenes?.[0])storyData.scenes[0].narration=beforeHook.scene1;openingHookResult=applyOpeningHook(storyData,requestedLanguage);};
      const openingChanged=()=>String(storyData.hook||'').trim()!==originalHook||storyData.scenes?.[0]?.narration!==beforeHook.scene1;
      // A swapped-in hook that a later line already says would be heard twice: keep the script's own opening.
      if(hookChoice.source!=='story'&&openingHookResult.inserted&&hookRepeatsLater(storyData.hook,storyData.scenes)){
        putBackOpening();
        await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:"The YouTube-skill hook is already said later in the script; keeping the script's own opening so it isn't heard twice."}}});
      }
      // The main character's closing line ends every video (added once, nothing removed).
      const closing=ensureClosingLine(storyData,channelProfile.characters);
      if(closing.added)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Closing line added: “${closing.line}”.`}}});
      // Remember the music mood and the story part on the story itself.
      // A video about one muhavra / saying keeps that exact phrase in its title (people search it),
      // also when the YouTube-skills step above picked a different title.
      const searchPhrase=cleanSearchPhrase(storyData.searchPhrase);
      if(searchPhrase){const st=ensurePhraseInTitle(storyData.title,searchPhrase,requestedLanguage);if(st.changed){storyData.title=st.title;await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Title now starts with the searched phrase “${searchPhrase}”.`}}});}}
      if(arc.parts>1)storyData.title=titleWithPart(storyData.title,arc,requestedLanguage);
      storyData.pipelineData={...(storyData.pipelineData||{}),mood:storyMood(storyData),...(searchPhrase?{searchPhrase}:{}),...(arc.parts>1?{arc:{arcId:arc.continues?arc.arcId:null,part:arc.part,parts:arc.parts,topic:storyData.topic||generationTopic||''}}:{})};
      await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:openingHookResult.applied?(openingHookResult.inserted?`Opening hook inserted into spoken scene 1 narration (${requestedLanguage}).`:'Opening hook already present in scene 1 narration.'):`Opening hook not inserted: ${openingHookResult.reason}`,level:openingHookResult.applied?'info':'warning'}}});
      // Fact profiles with "Simple (MoneyPrinterTurbo way)" skip the AI check (28 Dec 2026): only the app's length and junk checks above apply.
      const simpleCheck=factSettingsOf(channelProfile).scriptCheck==='simple';
      let qa=simpleCheck?{pass:true,score:null,notes:[],skipped:'simple check (MoneyPrinterTurbo way)'}:await traceStage(jobId,'SCRIPT_QA',{title:storyData?.title,sceneCount:Array.isArray(storyData?.scenes)?storyData.scenes.length:0,openingHook:openingHookResult},()=>qaAI().qualityCheck({story:storyData,series,channelProfile}),{provider:job.payload?.aiProvider||'active'});
      if(simpleCheck)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:'Script check: simple (MoneyPrinterTurbo way) — no AI quality check for this fact profile; only the length and junk checks ran.'}}});
      await updateJob(jobId,22,'SCRIPT_QA',`Script QA ${qa.pass?'passed':'failed'} (${qa.score ?? 'n/a'}). YouTube Skills: ${youtubeOptimization.successCount}/${youtubeOptimization.totalSkills} completed, ${youtubeOptimization.skippedCount} skipped, ${youtubeOptimization.failedCount} failed.`);
      // The check says the hook is said twice and the app changed the opening: put back the
      // script's own opening (nothing else is cut), check length and junk again, then run the
      // whole quality check again with an extra instruction to check that the script still flows.
      const scene1BeforeRepair=storyData.scenes?.[0]?.narration;
      if(!qa.pass&&mentionsHookRepeat(qa.notes)&&openingChanged()){putBackOpening();ensureClosingLine(storyData,channelProfile.characters);}
      if(!qa.pass&&mentionsHookRepeat(qa.notes)&&storyData.scenes?.[0]?.narration!==scene1BeforeRepair){
        await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Quality check: the opening hook was said twice (${(qa.notes||[]).join('; ').slice(0,200)}). Putting back the script's own opening and checking again, including the flow.`}}});
        const target=job.payload?.durationSec||engStory.targetSeconds||55;
        const junkAfter=scriptJunk(storyData,{targetSeconds:target,language:channelProfile.language,format:formatKeyOf(channelProfile)});
        if(junkAfter.junk){await topicFailed('junk after hook repair');throw new Error(`Script rejected after removing the repeated hook: ${junkAfter.reasons.join('; ')}.`);}
        qa=await traceStage(jobId,'SCRIPT_QA_RECHECK',{title:storyData?.title,sceneCount:storyData.scenes.length,openingHook:openingHookResult},()=>qaAI().qualityCheck({story:storyData,series,channelProfile,focus:FLOW_RECHECK}),{provider:job.payload?.aiProvider||'active'});
        await updateJob(jobId,22,'SCRIPT_QA',`Script QA recheck ${qa.pass?'passed':'failed'} (${qa.score ?? 'n/a'}) after removing the repeated hook.`);
      }
      // Still failing (27 Dec 2026): the same AI fixes exactly the problems the check named,
      // keeping the story, and the whole check runs again (once). Only then is the script thrown away.
      // Up to two fix rounds (27 Dec 2026): a recheck can find one more small problem.
      for(let round=1;round<=MAX_FIX_ROUNDS&&!qa.pass;round++){
        const problems=(qa.notes||[]).slice(0,10), reviseSeconds=job.payload?.durationSec||engStory.targetSeconds||55;
        await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Quality check failed (${qa.score ?? 'n/a'}): ${problems.join('; ').slice(0,300)}. Fixing exactly these problems in the same script (round ${round} of ${MAX_FIX_ROUNDS}), then checking it again.`}}});
        const rev=await reviseScript({provider:aiProvider,story:storyData,problems,language:channelProfile.language,maxSeconds:reviseSeconds,format:formatKeyOf(channelProfile)});
        if(!rev.revised){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`The script could not be fixed: ${rev.why}.`}}});break;}
        storyData=rev.story;
        openingHookResult=applyOpeningHook(storyData,requestedLanguage);
        ensureClosingLine(storyData,channelProfile.characters);
        qa=await traceStage(jobId,'SCRIPT_QA_REVISED',{title:storyData?.title,sceneCount:storyData.scenes.length,fixed:problems,round},()=>qaAI().qualityCheck({story:storyData,series,channelProfile,focus:revisionRecheck(problems)}),{provider:job.payload?.aiProvider||'active'});
        await updateJob(jobId,22,'SCRIPT_QA',`Script QA after fix round ${round} ${qa.pass?'passed':'failed'} (${qa.score ?? 'n/a'}).`);
      }
      if(!qa.pass){await topicFailed('script QA');throw new Error(`Script QA failed: ${(qa.notes||[]).join('; ')}`);}
      // Passed with notes (28 Dec 2026): one improvement round; kept only if it passes again.
      if((qa.notes||[]).length){
        await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Script passed (${qa.score ?? 'n/a'}) with notes: ${(qa.notes||[]).join('; ').slice(0,300)}. Improving the script on these points, then checking it again.`}}});
        const pol=await polishScript({provider:aiProvider,format:formatKeyOf(channelProfile),story:storyData,qa,language:channelProfile.language,maxSeconds:job.payload?.durationSec||engStory.targetSeconds||55,
          after:s=>{applyOpeningHook(s,requestedLanguage);ensureClosingLine(s,channelProfile.characters);},
          check:(s,focus)=>traceStage(jobId,'SCRIPT_QA_IMPROVED',{title:s?.title,sceneCount:s.scenes.length,improved:(qa.notes||[]).slice(0,8)},()=>qaAI().qualityCheck({story:s,series,channelProfile,focus}),{provider:job.payload?.aiProvider||'active'})});
        if(pol.polished){storyData=pol.story;qa=pol.qa;openingHookResult=applyOpeningHook(storyData,requestedLanguage);}
        await updateJob(jobId,22,'SCRIPT_QA',pol.polished?`Improved script passed its check (${qa.score ?? 'n/a'}).`:`Kept the passed script: ${pol.why}.`);
      }
      await advanceTopic();
      story=await Story.create({...storyData,seriesId:series._id,episodeNumber,qa,youtubeOptimization,channelProfile});
      video=await Video.create({storyId:story._id,seriesId:series._id,title:story.title,status:'ASSETS_GENERATING',qa,statusHistory:[{status:'ASSETS_GENERATING',message:'Video created; media generation started.',attempt:0,source:'VIDEO'}]});
      await GenerationJob.findByIdAndUpdate(jobId,{$set:{videoId:video._id}});
    }

    const aiMedia=await getAISettings();
    const mediaSettings=await getMediaSettings();
    if(!mediaSettings.mockMode && !mediaSettings.generationEnabled) throw new Error('Real media generation is disabled in Settings. Enable Media Generation.');
    // Images use the Settings priority list: the first provider leads, the next ones are backups.
    const imageChain=mediaSettings.mockMode?[]:await mediaChain('image');
    const selectedImageProvider=String(imageChain[0]?.id || aiMedia.media?.imageProvider || env.imageProvider || 'openai').toLowerCase();
    const selectedImageMeta=aiMedia.media?.imageProviders?.[selectedImageProvider] || (selectedImageProvider === 'cloudflare' ? {name:'Cloudflare Workers AI', configured:Boolean(env.cloudflareAccountId && env.cloudflareApiToken), model:env.cloudflareImageModel} : selectedImageProvider === 'openai' ? {name:'OpenAI', configured:Boolean(env.openaiKey), model:env.imageModel} : {name:'Mock / Development', configured:true, model:'local'});
    const useMockImages = selectedImageProvider === 'mock' || mediaSettings.mockMode;
    const effectiveMediaMode = useMockImages ? 'mock' : 'real';
    if(!useMockImages && !selectedImageMeta?.configured) throw new Error(`Selected image provider ${selectedImageProvider} is not configured. Configure its credentials in Settings/.env.`);
    await assertNotCancelled(jobId,video._id,attempt);
    const base=path.resolve('storage','videos',String(video._id)); await fs.mkdir(base,{recursive:true});
    const scenesDir=path.join(base,'scenes'); await fs.mkdir(scenesDir,{recursive:true});
    await updateJob(jobId,24,'ASSETS_GENERATING',effectiveMediaMode === 'mock' ? `Media mode: MOCK (${selectedImageMeta?.name || 'Mock / Development'}). [provider=${selectedImageProvider}]` : `Media mode: REAL (${selectedImageMeta?.name || selectedImageProvider}${imageChain.length>1?`; backups: ${imageChain.slice(1).map(x=>x.name).join(' → ')}`:''}). [provider=${selectedImageProvider}]`);
    if(!Array.isArray(story.scenes)||story.scenes.length===0) throw new Error('No scene data is available for image generation.');
    const sceneFiles=[];
    const assetDetails=[];
    let visualDirectorPlan=null;
    // Fact videos use stock clips found by each scene's search phrase: no picture plan needed (28 Dec 2026).
    const factStyle=isFactProfile(channelProfile);
    const factSettings=factSettingsOf(channelProfile);
    const usePhotos=Boolean(env.unsplashKey)&&factSettings.photoFormats.includes(formatKeyOf(channelProfile));
    const sceneClips=[];
    const usedClips=new Set((video.mediaAssetDetails||[]).map(a=>a?.clip?.id).filter(Boolean));
    // "AI pictures only" fact profiles get the picture plan like story videos do.
    if(aiMedia.visualDirector?.enabled !== false && !useMockImages && (!factStyle||factSettings.aiOnly)){
      const visualDirectorProvider=await getActiveProvider();
      try {
        visualDirectorPlan=await traceStage(jobId,'VISUAL_DIRECTOR',{sceneCount:story.scenes.length,language:series.language||'English',inputScenes:story.scenes.map(s=>({sceneNumber:s.sceneNumber,narration:s.narration,visualPrompt:s.visualPrompt}))},()=>runVisualDirectorPlan(story,series,channelProfile,visualDirectorProvider,aiMedia),{enabled:true,provider:aiMedia.activeProvider||'active'});
      } catch(e) {
        // Visual Director improves prompts but must never prevent video generation.
        // The original scene prompts remain available as a safe fallback.
        visualDirectorPlan=story.pipelineData?.visualDirectorPlan || null;
        await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:`Visual Director skipped: ${e.message}. Continuing with original scene prompts.`,level:'warning'}}});
      }
    } else {
      visualDirectorPlan=story.pipelineData?.visualDirectorPlan || null;
    }
    const expectedMode=job.payload?.renderOnly && video.mediaAssetDetails?.[0]?.mode ? video.mediaAssetDetails[0].mode : effectiveMediaMode;
    const requestedAspect=String(channelProfile?.visual?.aspectRatio||'9:16');
    const aspectDimensions=requestedAspect==='16:9'?[1920,1080]:requestedAspect==='1:1'?[1080,1080]:requestedAspect==='3:4'?[1080,1440]:[1080,1920];
    const VIDEO_WIDTH=aspectDimensions[0];
    const VIDEO_HEIGHT=aspectDimensions[1];
    const VIDEO_FPS=Number(aiMedia.video?.fps||30);
    const IMAGE_FIT=String(aiMedia.video?.imageFit||'contain-blur');

    // Keep every scene asset in the exact final Shorts canvas. FFmpeg is used
    // here instead of a native image library so the server does not require
    // sharp just to start. The full image is preserved and any missing canvas
    // area is filled with a blurred version of the same image.
    const imageFfmpegPath=env.ffmpegPath || ffmpegStatic || 'ffmpeg';
    async function normalizeSceneImage(file){
      const temp=`${file}.normalized.png`;
      await new Promise((resolve,reject)=>{
        const args=['-y','-hide_banner','-loglevel','error','-i',file,
          '-filter_complex', IMAGE_FIT === 'cover'
            ? `[0:v]scale=${VIDEO_WIDTH}:${VIDEO_HEIGHT}:force_original_aspect_ratio=increase,crop=${VIDEO_WIDTH}:${VIDEO_HEIGHT},format=rgb24`
            : IMAGE_FIT === 'contain'
              ? `[0:v]scale=${VIDEO_WIDTH}:${VIDEO_HEIGHT}:force_original_aspect_ratio=decrease,pad=${VIDEO_WIDTH}:${VIDEO_HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black,format=rgb24`
              : `[0:v]split=2[bg][fg];[bg]scale=${VIDEO_WIDTH}:${VIDEO_HEIGHT}:force_original_aspect_ratio=increase,crop=${VIDEO_WIDTH}:${VIDEO_HEIGHT},boxblur=20:1[bg];[fg]scale=${VIDEO_WIDTH}:${VIDEO_HEIGHT}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2:format=auto,format=rgb24`,
          '-frames:v','1',temp];
        const child=spawn(imageFfmpegPath,args,{stdio:['ignore','pipe','pipe']});
        let err=''; child.stderr.on('data',d=>err+=d);
        child.on('error',e=>reject(new Error(`Unable to normalize scene image with FFmpeg: ${e.message}`)));
        child.on('close',code=>code===0?resolve():reject(new Error(`FFmpeg image normalization failed (${code}): ${err.slice(-1800)}`)));
      });
      const stat=await fs.stat(temp);
      await fs.rename(temp,file);
      return {width:VIDEO_WIDTH,height:VIDEO_HEIGHT,normalized:true,sizeBytes:stat.size,fit:IMAGE_FIT};
    }

    async function runVisualDirectorPlan(storyDoc, seriesDoc, profile, activeProvider, settings){
      const enabled=settings?.visualDirector?.enabled !== false;
      if(!enabled) return null;
      const existing=storyDoc?.pipelineData?.visualDirectorPlan;
      // Reuse only a current (v2, English) plan; older/Hindi plans are re-planned.
      if(isCurrentVisualPlan(existing,storyDoc.scenes.length)) return existing;
      if(!activeProvider || typeof activeProvider.generateJson!=='function') return null;
      const charactersForPlan=characters.map(c=>({name:c.name,appearance:c.appearance||'',personality:c.personality||''}));
      const input={
        series:{name:seriesDoc.name,premise:seriesDoc.premise,niche:seriesDoc.niche,visualStyle:seriesDoc.visualStyle,language:seriesDoc.language},
        video:{title:storyDoc.title,topic:storyDoc.topic,hook:storyDoc.hook},
        channelProfile:profile,
        characters:charactersForPlan,
        scenes:storyDoc.scenes.map(s=>({sceneNumber:s.sceneNumber,narration:s.narration,durationSec:s.durationSec}))
      };
      let plan;
      try{
        plan=normalizeVisualPlan(await activeProvider.generateJson(buildVisualDirectorInstruction(profile,seriesDoc),input,'visual director'),storyDoc.scenes);
      }catch(firstError){
        // One stricter retry (most often: the model answered in the narration language).
        plan=normalizeVisualPlan(await activeProvider.generateJson(buildVisualDirectorInstruction(profile,seriesDoc,{strict:true}),input,'visual director (retry)'),storyDoc.scenes,{sanitizeText:true});
      }
      // Scenes the user described themselves (dashboard/Telegram scene edit) keep their image description.
      const edited=new Map((existing?.scenes||[]).filter(x=>x?.editedAt||x?.userInstruction).map(x=>[Number(x.sceneNumber),x]));
      if(edited.size)plan={...plan,scenes:plan.scenes.map(p=>edited.has(p.sceneNumber)?{...p,...edited.get(p.sceneNumber),keyIdea:''}:p)};
      for(const p of plan.scenes){const scene=storyDoc.scenes.find((x,i)=>Number(x.sceneNumber||i+1)===p.sceneNumber);if(scene)scene.visualPrompt=p.visualPrompt;}
      storyDoc.pipelineData={...(storyDoc.pipelineData||{}),visualDirectorPlan:plan};
      await storyDoc.save();
      return storyDoc.pipelineData.visualDirectorPlan;
    }

    function limitPromptText(value,max){
      const text=String(value||'').replace(/\s+/g,' ').trim();
      if(text.length<=max) return text;
      const cut=text.slice(0,max);
      const boundary=cut.lastIndexOf(' ');
      return (boundary>Math.floor(max*0.72)?cut.slice(0,boundary):cut).trim();
    }
    // FLUX (Cloudflare / Pollinations-flux) gets short descriptive prompts; see utils/imagePrompt.js.
    const imagePromptStyle=promptStyleFor(selectedImageProvider,selectedImageMeta?.model||mediaSettings.imageModel);
    function buildSceneImagePrompt(scene,index,visualPlan=null){
      return buildSceneImagePromptPure({scene,index,visualPlan,characters:charactersForScene(characters,scene),cast:castForScene(visualPlan,scene.sceneNumber||index+1),channelProfile,series,visualDirector:aiMedia.visualDirector,promptStyle:imagePromptStyle});
    }
    const validateImageAsset=async(file,mode,sceneNumber)=>{
      let st; try{st=await fs.stat(file);}catch{throw new Error(`Scene ${sceneNumber} image asset is missing: ${file}`);}
      if(!st.isFile()||st.size<100) throw new Error(`Scene ${sceneNumber} image asset is invalid or empty (${st.size||0} bytes).`);
      const head=await fs.open(file,'r').then(async fh=>{const b=Buffer.alloc(16); const {bytesRead}=await fh.read(b,0,16,0); await fh.close(); return b.subarray(0,bytesRead);});
      if(mode==='real') {
        const isPng=head.length>=8&&head[0]===0x89&&head[1]===0x50&&head[2]===0x4e&&head[3]===0x47&&head[4]===0x0d&&head[5]===0x0a&&head[6]===0x1a&&head[7]===0x0a;
        const isJpeg=head.length>=3&&head[0]===0xff&&head[1]===0xd8&&head[2]===0xff;
        if(!isPng&&!isJpeg) throw new Error(`Real image generation returned an invalid image for scene ${sceneNumber}.`);
      }
      return {sizeBytes:st.size,valid:true};
    };
    // Picture check (does the picture show its scene?): turned off for the rest of this video
    // when no AI that can look at pictures answers.
    let pictureCheckOff=false;
    // Same-looking characters (27 Dec 2026): the first picture where a cast member is alone
    // becomes their reference; FLUX.2 pictures of later scenes with that person get it too.
    // Follows Settings → Visual director → continuity. Other picture AIs ignore it.
    const castRefs=new Map();
    const castRefsOn=!useMockImages&&expectedMode==='real'&&aiMedia.visualDirector?.continuity!==false&&Array.isArray(visualDirectorPlan?.cast)&&visualDirectorPlan.cast.length>0;
    if(castRefsOn&&!job.payload?.forceRegenerateAllScenes){
      for(const a of (video.mediaAssetDetails||[]).slice().sort((x,y)=>Number(x.sceneNumber)-Number(y.sceneNumber))){
        if(!a?.path||a.stale||Number(job.payload?.forceRegenerateSceneNumber||0)===Number(a.sceneNumber))continue;
        try{if((await fs.stat(a.path)).size>1000)addCastReference(castRefs,{sceneNumber:a.sceneNumber,cast:castForScene(visualDirectorPlan,a.sceneNumber),file:a.path});}catch{}
      }
    }
    for(let i=0;i<story.scenes.length;i++){
      await assertNotCancelled(jobId,video._id,attempt);
      const scene=story.scenes[i];
      const sceneNumber=scene.sceneNumber||i+1;
      const sceneImagePrompt=buildSceneImagePrompt(scene,i,visualDirectorPlan);
      const sceneCast=castRefsOn?castForScene(visualDirectorPlan,sceneNumber):[];
      const sceneRefs=castRefsOn?referencesFor(castRefs,sceneCast,sceneNumber):[];
      let sceneMatchOk=true;
      if(sceneRefs.length&&selectedImageProvider==='cloudflare')await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Scene ${sceneNumber}: keeping ${sceneRefs.map(r=>`${r.name} (from scene ${r.sceneNumber})`).join(', ')} looking the same with reference pictures.`}}});
      const savedAsset=video.mediaAssetDetails?.find(x=>Number(x.sceneNumber)===Number(sceneNumber));
      // Real photo (31 Dec 2026): for the formats chosen in Formats & pictures (History & Why and
      // Amazing Facts by default), a real Unsplash photo; no fitting photo → the usual picture.
      if(usePhotos&&!useMockImages){
        const pad=String(i+1).padStart(2,'0');
        const forcePhoto=Boolean(job.payload?.forceRegenerateAllScenes)||Number(job.payload?.forceRegenerateSceneNumber||0)===Number(sceneNumber);
        const query=scene.stockQuery||scene.visualPrompt||story.topic||'';
        let got=null;
        if(!forcePhoto&&savedAsset?.photo&&savedAsset?.path){try{if((await fs.stat(savedAsset.path)).size>10000)got={file:savedAsset.path,photo:savedAsset.photo,query:savedAsset.stockQuery||query,reused:true};}catch{}}
        if(!got){
          try{got=await traceStage(jobId,`SCENE_${sceneNumber}_PHOTO`,{sceneNumber,query},()=>unsplashPhotoForScene({query,file:path.join(scenesDir,`scene-${pad}-photo${forcePhoto?`-${String(jobId).slice(-6)}-${Date.now()}`:''}.jpg`),used:usedClips}));}
          catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Scene ${sceneNumber}: ${e.message}. Using a generated picture instead.`}}});}
        }
        if(got){
          if(got.photo?.id)usedClips.add(got.photo.id);
          const st=await fs.stat(got.file).catch(()=>null);
          assetDetails.push({sceneNumber,path:got.file,stockQuery:got.query,photo:got.photo,mode:expectedMode,sizeBytes:st?.size||0,valid:true,generatedAt:got.reused?(savedAsset?.generatedAt||null):new Date(),reused:Boolean(got.reused),prompt:sceneImagePrompt,imagePromptUsed:sceneImagePrompt,currentPrompt:sceneImagePrompt,stale:false});
          await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Scene ${sceneNumber}: ${got.reused?'reusing the saved real photo':`real photo from Unsplash for "${got.query}"${got.photo?.author?` by ${got.photo.author}`:''}`}.`}}});
          sceneFiles.push(got.file);
          continue;
        }
      }
      // Fact video: a real stock clip for this scene (Pexels / Pixabay), its still frame is the scene's picture.
      if(factStyle&&!useMockImages&&!factSettings.aiOnly){
        const pad=String(i+1).padStart(2,'0');
        const forceStock=Boolean(job.payload?.forceRegenerateAllScenes)||Number(job.payload?.forceRegenerateSceneNumber||0)===Number(sceneNumber);
        const tag=forceStock?`-${String(jobId).slice(-6)}-${Date.now()}`:'';
        const query=scene.stockQuery||scene.visualPrompt||story.topic||'';
        let got=null;
        if(!forceStock&&savedAsset?.clipPath&&savedAsset?.path){try{if((await fs.stat(savedAsset.clipPath)).size>10000&&(await fs.stat(savedAsset.path)).size>1000)got={clipFile:savedAsset.clipPath,stillFile:savedAsset.path,clip:savedAsset.clip||null,query:savedAsset.stockQuery||query,reused:true};}catch{}}
        if(!got){
          try{got=await traceStage(jobId,`SCENE_${sceneNumber}_STOCK_CLIP`,{sceneNumber,query,sources:factSettings.sources},()=>stockClipForScene({query,clipFile:path.join(scenesDir,`scene-${pad}-clip${tag}.mp4`),stillFile:path.join(scenesDir,`scene-${pad}${tag}.jpg`),used:usedClips,settings:factSettings}));}
          catch(e){
            await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Scene ${sceneNumber}: ${e.message}.${factSettings.aiFallback?' Making an AI picture for this scene instead.':''}`}}});
            if(!factSettings.aiFallback)throw new Error(`Scene ${sceneNumber}: no stock clip found for "${query}". Change the scene's search words or switch on "AI picture when no clip fits".`);
          }
        }
        if(got){
          if(got.clip?.id)usedClips.add(got.clip.id);
          const st=await fs.stat(got.stillFile).catch(()=>null);
          assetDetails.push({sceneNumber,path:got.stillFile,clipPath:got.clipFile,stockQuery:got.query,clip:got.clip?{id:got.clip.id,source:got.clip.source,page:got.clip.page,width:got.clip.width,height:got.clip.height,duration:got.clip.duration}:null,mode:expectedMode,sizeBytes:st?.size||0,valid:true,generatedAt:got.reused?(savedAsset?.generatedAt||null):new Date(),reused:Boolean(got.reused),prompt:query});
          await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Scene ${sceneNumber}: ${got.reused?'reusing the saved stock clip':`stock clip from ${got.clip?.source==='pixabay'?'Pixabay':'Pexels'} for "${got.query}"`}.`}}});
          sceneClips[i]=got.clipFile;
          sceneFiles.push(got.stillFile);
          continue;
        }
      }
      // Fingerprint of the exact prompt; an image is only reused for the prompt it was made from.
      const promptKey=createHash('sha1').update(sceneImagePrompt).digest('hex').slice(0,16);
      const staleImage=!job.payload?.renderOnly&&Boolean(savedAsset?.promptKey)&&savedAsset.promptKey!==promptKey;
      if(staleImage)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:`Scene ${sceneNumber}: its description changed since the image was made; generating a new image instead of reusing the old one.`,level:'info'}}});
      const forceThisScene=Boolean(job.payload?.forceRegenerateAllScenes)||staleImage||Number(job.payload?.forceRegenerateSceneNumber||0)===Number(sceneNumber);
      const ext=useMockImages?'ppm':'png';
      const canonicalPath=path.join(scenesDir,`scene-${String(i+1).padStart(2,'0')}.${ext}`);
      // Selective regeneration must write a NEW immutable asset path. Reusing the
      // old filename can make browser/proxy caches show the previous preview and
      // makes it harder to prove which exact image was passed to FFmpeg.
      const regeneratedPath=path.join(scenesDir,`scene-${String(i+1).padStart(2,'0')}-regen-${String(jobId).slice(-8)}-${Date.now()}.${ext}`);
      const p=forceThisScene
        ? regeneratedPath
        : ((job.payload?.renderOnly || resumeId) && savedAsset?.path ? savedAsset.path : canonicalPath);
      let reusable=false;
      let reuseTextQa=null;
      if(!forceThisScene&&savedAsset?.path)await GenerationJob.findByIdAndUpdate(jobId,{$set:{lastHeartbeatAt:new Date()},$push:{logs:{at:new Date(),message:`Scene ${sceneNumber}: checking the saved image (file and text check) before reusing it.`,level:'info'}}});
      try{const asset=await validateImageAsset(p,expectedMode,sceneNumber); reusable=asset.valid&&!forceThisScene;}catch{}
      // Previously generated assets must pass the same OCR gate before reuse.
      if(reusable && expectedMode==='real'){
        try{
          const strictTextQa=String(process.env.IMAGE_TEXT_QA_STRICT||'true').toLowerCase()!=='false';
          const priorTextQa=reuseTextQa=await inspectImageText(p,{strict:strictTextQa,minWords:2,language:channelProfile?.language||series.language});
          if(priorTextQa.suspicious){
            reusable=false;
            await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:`Scene ${sceneNumber}: saved image failed the text-integrity check (${priorTextQa.reason}; OCR read ${ocrSummary(priorTextQa)}). Regenerating instead of reusing it.`,level:'warning'}}});
          }
        }catch(ocrError){
          // Fail closed for real images: an asset that cannot be inspected must
          // not silently bypass the clean-artwork gate. Regenerate and inspect it.
          reusable=false;
          await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:`Scene ${sceneNumber}: saved image could not pass OCR validation (${ocrError.message}); it will not be reused.`,level:'warning'}}});
        }
      }
      if(!reusable){
        const generated=await traceStage(jobId,`SCENE_${i+1}_IMAGE`,{
          sceneNumber,
          visualPrompt:sceneImagePrompt,
          sourceVisualPrompt:scene.visualPrompt,
          visualDirectorPlan:visualDirectorPlan?.scenes?.find(x=>Number(x.sceneNumber)===Number(sceneNumber))||null,
          narration:scene.narration,
          onScreenText:scene.onScreenText,
          requestedOutput:p,
          action:'GENERATE_OR_REGENERATE_MISSING_ASSET'
        },async()=>{
          // A resumed job may have a saved Story but no physical scene file. Always
          // regenerate that missing asset instead of treating the stale path as a
          // completed stage.
          await fs.rm(p,{force:true}).catch(()=>{});
          let generatedPath;
          let usedPrompt=sceneImagePrompt;
          let safetyRewriteUsed=false;
          if(useMockImages) generatedPath=await generateMockImage(scene.visualPrompt,p);
          else {
            try {
              generatedPath=await generateImage(usedPrompt,p,useMockImages?selectedImageProvider:null,{width:VIDEO_WIDTH,height:VIDEO_HEIGHT,aspectRatio:channelProfile?.visual?.aspectRatio||mediaSettings.imageAspectRatio||'9:16',imageSize:mediaSettings.imageSize,references:sceneRefs});
            } catch (imageError) {
              const isCloudflareSafetyBlock=selectedImageProvider==='cloudflare' && /Cloudflare Workers AI image generation failed \(400\)/i.test(String(imageError?.message||'')) && /(NSFW|8007|prompt contains)/i.test(String(imageError?.message||''));
              if(!isCloudflareSafetyBlock) throw imageError;

              // A single content-preserving rewrite is allowed for ambiguous wording.
              // This does not disable, evade, or override Cloudflare's safety filter.
              // If the scene itself is unsuitable, the second request will be rejected.
              const rewriteProvider=await getActiveProvider();
              if(!rewriteProvider || typeof rewriteProvider.generateJson!=='function') {
                throw new Error(`Cloudflare rejected scene ${sceneNumber} as NSFW (code 8007), and no AI provider is available to create a policy-compliant channel-aware prompt. Original error: ${imageError.message}`);
              }
              const rewriteInstruction='You are a safety-conscious visual prompt editor. Rewrite the supplied scene into ONE policy-compliant image prompt suitable for the channel profile and its audience. Preserve the legitimate story meaning, subjects, setting and benign action. Remove ambiguous wording and unnecessary sensitive details. Do not disguise, euphemize, or transform prohibited content to evade a safety filter. If the underlying scene cannot be represented safely, return {"safe":false,"visualPrompt":""}. Otherwise return {"safe":true,"visualPrompt":"..."}. Output only JSON.';
              const rewriteInput={sceneNumber,narration:limitPromptText(scene.narration,500),sourceVisualPrompt:limitPromptText(scene.visualPrompt,850),characterDescriptions:characters.map(c=>({name:c.name,appearance:limitPromptText(c.appearance||'',180)})),rejectedImagePrompt:limitPromptText(sceneImagePrompt,1600)};
              const rewritten=await rewriteProvider.generateJson(rewriteInstruction,rewriteInput,'Cloudflare safe image prompt rewrite');
              if(rewritten?.safe!==true || !String(rewritten?.visualPrompt||'').trim()) {
                throw new Error(`Cloudflare rejected scene ${sceneNumber} as NSFW (code 8007). The scene could not be safely rewritten, so image generation was stopped. Original error: ${imageError.message}`);
              }
              usedPrompt=limitPromptText(rewritten.visualPrompt,1200);
              safetyRewriteUsed=true;
              await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:`Scene ${sceneNumber}: Cloudflare safety filter rejected the original image prompt. Retrying once with a policy-compliant channel-aware rewrite; safety filters remain enabled.`,level:'warning'}}});
              generatedPath=await generateImage(usedPrompt,p,useMockImages?selectedImageProvider:null,{width:VIDEO_WIDTH,height:VIDEO_HEIGHT,aspectRatio:channelProfile?.visual?.aspectRatio||mediaSettings.imageAspectRatio||'9:16',imageSize:mediaSettings.imageSize,references:sceneRefs});
            }
          }

          // Providers normally write directly to p. If a provider returns a different
          // path, normalize it into the pipeline's canonical scene filename.
          if(generatedPath && path.resolve(String(generatedPath))!==path.resolve(p)) {
            try { await fs.copyFile(String(generatedPath),p); } catch(e) {
              throw new Error(`Scene ${sceneNumber} image provider returned ${generatedPath}, but the expected asset ${p} could not be created: ${e.message}`);
            }
          }

          // Never mark the stage complete until the physical file exists and passes
          // the image signature/size validation.
          let normalized=await normalizeSceneImage(p);
          // Same picture as an earlier scene? Make it once more with a different camera set-up.
          if(expectedMode==='real'&&!useMockImages&&sceneFiles.length){
            try{
              const closest=async()=>{const fp=await imageFingerprint(p);let best={d:Infinity,scene:0};for(let k=0;k<sceneFiles.length;k++){const d=fingerprintDistance(fp,await imageFingerprint(sceneFiles[k]).catch(()=>null));if(d<best.d)best={d,scene:k+1};}return best;};
              const near=await closest();
              if(near.d<=NEAR_DUPLICATE_DISTANCE){
                await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Scene ${sceneNumber}: the picture looks the same as scene ${near.scene}. Making it again with a different camera angle.`}}});
                const varied=variationPrompt(usedPrompt,i);
                const again=await generateImage(varied,p,null,{width:VIDEO_WIDTH,height:VIDEO_HEIGHT,aspectRatio:channelProfile?.visual?.aspectRatio||mediaSettings.imageAspectRatio||'9:16',imageSize:mediaSettings.imageSize,references:sceneRefs});
                if(again&&path.resolve(String(again))!==path.resolve(p))await fs.copyFile(String(again),p);
                usedPrompt=varied;normalized=await normalizeSceneImage(p);
                const after=await closest();
                if(after.d<=NEAR_DUPLICATE_DISTANCE)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Scene ${sceneNumber}: the new picture still looks like scene ${after.scene}. Check it in the scene list and use Regenerate if needed.`}}});
              }
            }catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Scene ${sceneNumber}: same-picture check skipped (${e.message}).`}}});}
          }
          // V1.4.2: OCR quality gate. Always reject recognizable internal workflow
          // instructions; optionally reject any substantial readable text in strict mode.
          let imageTextQa={checked:false,suspicious:false,reason:'not_checked'};
          try {
            const strictTextQa=String(process.env.IMAGE_TEXT_QA_STRICT||'true').toLowerCase()!=='false';
            const cleanRetryBasePrompt=usedPrompt;
            const seenTextWords=[];
            const maxOcrRetries=Math.max(0,Math.min(3,Number(aiMedia.quality?.ocrMaxRetries??2)));
            for(let qaAttempt=0;qaAttempt<=maxOcrRetries;qaAttempt++){
              imageTextQa=await inspectImageText(p,{strict:strictTextQa,minWords:2,language:channelProfile?.language||series.language});
              if(!imageTextQa.suspicious) break;
              if(qaAttempt===maxOcrRetries){
                throw new Error(`Scene ${sceneNumber} still contains unwanted text after ${maxOcrRetries} regeneration attempt(s) (${imageTextQa.reason}; OCR read ${ocrSummary(imageTextQa)}).`);
              }
              await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:`Scene ${sceneNumber}: OCR read text in the image (${imageTextQa.reason}; ${ocrSummary(imageTextQa)}). Regenerating image, attempt ${qaAttempt+1}/${maxOcrRetries}.`,level:'warning'}}});
              // Rebuild from the original scene prompt (no stacking) and keep within the
              // provider's prompt limit; the clean-image correction is placed first.
              // Each retry takes out what was drawn as text (see removeTextMagnets). The last
              // retry also asks the AI to describe the same moment without any object that
              // carries writing, because the scene itself may be about a sign, book or price.
              seenTextWords.push(...(imageTextQa.strongWords||[]),...(imageTextQa.reviewWords||[]));
              let retryBase=cleanRetryBasePrompt;
              if(qaAttempt===maxOcrRetries-1){
                try{
                  const rewriter=await getActiveProvider();
                  if(rewriter&&typeof rewriter.generateJson==='function'){
                    const r=await rewriter.generateJson('You rewrite image prompts so the picture has NO readable writing anywhere. Keep the same people, action, place, mood and style of the scene. Remove or replace every object that normally carries writing (signs, boards, books, pages, screens, phones, price tags, packaging, posters, shop fronts, labels, money with numbers). Do not mention text, words, letters or writing at all, not even to forbid them. Describe one moment in English, at most 90 words. Return JSON {"visualPrompt":"..."}.',{scene:limitPromptText(scene.visualPrompt,700),narrationMeaning:limitPromptText(scene.narration,300),currentPrompt:limitPromptText(cleanRetryBasePrompt,900),wordsThatAppearedInTheImage:[...new Set(seenTextWords.map(w=>w.text))].slice(0,12)},'Text-free image prompt rewrite');
                    const v=String(r?.visualPrompt||'').trim();
                    if(v.length>=30){retryBase=v;await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Scene ${sceneNumber}: the scene was re-described without objects that carry writing for the last try.`}}});}
                  }
                }catch(rewriteError){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Scene ${sceneNumber}: could not re-describe the scene (${rewriteError.message}); trying with the cleaned prompt.`}}});}
              }
              const retryPrompt=buildCleanImageRetryPrompt(retryBase,{maxChars:promptLimitFor(selectedImageProvider),promptStyle:imagePromptStyle,readWords:seenTextWords});
              let retryPath;
              try{ retryPath=await generateImage(retryPrompt,p,useMockImages?selectedImageProvider:null,{width:VIDEO_WIDTH,height:VIDEO_HEIGHT,aspectRatio:channelProfile?.visual?.aspectRatio||mediaSettings.imageAspectRatio||'9:16',imageSize:mediaSettings.imageSize,references:sceneRefs}); }
              catch(providerError){ const e=new Error(`Scene ${sceneNumber} clean-image regeneration ${qaAttempt+1}/${maxOcrRetries} failed at the image provider (OCR itself worked): ${providerError.message}`); e.code='IMAGE_PROVIDER_FAILED'; throw e; }
              if(retryPath && path.resolve(String(retryPath))!==path.resolve(p)) await fs.copyFile(String(retryPath),p);
              usedPrompt=retryPrompt;
              normalized=await normalizeSceneImage(p);
            }
            imageTextQa.checked=true;
            if(imageTextQa.needsVisualReview){
              await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:`Scene ${sceneNumber}: image accepted, but OCR saw faint word-like marks (${ocrSummary(imageTextQa)}). Check this scene during visual review.`,level:'warning'}}});
            }
          } catch(ocrError) {
            // Never accept a newly generated real image when OCR is unavailable:
            // that would turn an inspection outage into an unnoticed text leak.
            if(String(ocrError?.message||'').includes('still contains unwanted text')||ocrError?.code==='IMAGE_PROVIDER_FAILED') throw ocrError;
            throw new Error(`Scene ${sceneNumber} image integrity check could not complete. The image was not approved. OCR error: ${ocrError.message}`);
          }
          // Does the picture show this scene? If it clearly doesn't, make it once more with a
          // correction and keep whichever picture fits better (26 Dec 2026).
          let pictureMatch=null;
          if(expectedMode==='real'&&!useMockImages&&aiMedia.visualDirector?.matchCheck!==false&&!pictureCheckOff){
            const planScene=visualDirectorPlan?.scenes?.find(x=>Number(x.sceneNumber)===Number(sceneNumber))||null;
            const castHere=castForScene(visualDirectorPlan,sceneNumber);
            const logMatch=(level,message)=>GenerationJob.findByIdAndUpdate(jobId,{$set:{lastHeartbeatAt:new Date()},$push:{logs:{at:new Date(),level,message}}});
            let checker=null;
            try{
              checker=await getActiveProvider();
              pictureMatch=await checkScenePicture({file:p,scene,plan:planScene,cast:castHere,provider:checker,ffmpegPath:imageFfmpegPath});
            }catch(e){
              pictureCheckOff=true;
              await logMatch('warning',`Picture check skipped for this video (${String(e.message).slice(0,300)}). Check the pictures during visual review.`);
            }
            if(pictureMatch&&!pictureMatch.ok){
              await logMatch('warning',`Scene ${sceneNumber}: the picture does not show the scene well (${pictureMatch.score}/10; it shows: ${pictureMatch.shows||'?'}). Making it once more with a correction.`);
              const firstCopy=`${p}.first.png`;
              await fs.copyFile(p,firstCopy);
              try{
                const retryPrompt=matchRetryPrompt(usedPrompt,pictureMatch,{plan:planScene,maxChars:promptLimitFor(selectedImageProvider)||1850});
                const again=await generateImage(retryPrompt,p,null,{width:VIDEO_WIDTH,height:VIDEO_HEIGHT,aspectRatio:channelProfile?.visual?.aspectRatio||mediaSettings.imageAspectRatio||'9:16',imageSize:mediaSettings.imageSize,references:sceneRefs});
                if(again&&path.resolve(String(again))!==path.resolve(p))await fs.copyFile(String(again),p);
                normalized=await normalizeSceneImage(p);
                const againText=await inspectImageText(p,{strict:String(process.env.IMAGE_TEXT_QA_STRICT||'true').toLowerCase()!=='false',minWords:2,language:channelProfile?.language||series.language});
                if(againText.suspicious)throw new Error(`the new picture has text in it (${ocrSummary(againText)})`);
                const second=await checkScenePicture({file:p,scene,plan:planScene,cast:castHere,provider:checker,ffmpegPath:imageFfmpegPath});
                if(second.score<=pictureMatch.score)throw new Error(`the new picture was not better (${second.score}/10)`);
                await logMatch('info',`Scene ${sceneNumber}: the new picture fits the scene better (${pictureMatch.score} → ${second.score}/10).`);
                pictureMatch={...second,remade:true,firstScore:pictureMatch.score};
                usedPrompt=retryPrompt;
                imageTextQa={...againText,checked:true};
              }catch(e){
                await fs.copyFile(firstCopy,p);
                await logMatch('warning',`Scene ${sceneNumber}: kept the first picture (${String(e.message).slice(0,200)}).`);
              }finally{await fs.rm(firstCopy,{force:true}).catch(()=>{});}
              if(!pictureMatch.ok)await logMatch('warning',`Scene ${sceneNumber}: the picture still may not show the scene (${pictureMatch.score}/10). Check it during visual review and use Regenerate if needed.`);
            }
          }
          const asset=await validateImageAsset(p,expectedMode,sceneNumber);
          return {
            pictureMatch,
            path:p,
            mode:expectedMode,
            resolution:`${normalized.width}x${normalized.height}`,
            normalized:normalized.normalized,
            provider:mediaSettings.mockMode?'mock':(lastImageProvider()||selectedImageProvider),
            model:selectedImageMeta?.model || env.imageModel,
            sizeBytes:asset.sizeBytes,
            valid:true,
            reused:false,
            regenerated:true,
            safetyRewriteUsed,
            imagePromptUsed:usedPrompt,
            textQa:imageTextQa?{checked:Boolean(imageTextQa.checked),suspicious:imageTextQa.suspicious,reason:imageTextQa.reason,strongWords:imageTextQa.strongWords||[],reviewWords:imageTextQa.reviewWords||[],needsVisualReview:Boolean(imageTextQa.needsVisualReview),language:imageTextQa.language,regionsInspected:imageTextQa.regionsInspected,engine:imageTextQa.engine}:null
          };
        },{
          mediaMode:expectedMode,
          provider:mediaSettings.mockMode?'mock':(lastImageProvider()||selectedImageProvider),
          model:selectedImageMeta?.model || env.imageModel,
          reused:false,
          regenerated:true,
          requestedOutput:p
        });
        sceneMatchOk=generated?.pictureMatch?.ok!==false;
        assetDetails.push({sceneNumber,path:p,mode:expectedMode,sizeBytes:generated.sizeBytes,valid:true,generatedAt:new Date(),reused:false,prompt:sceneImagePrompt,promptKey,imagePromptUsed:String(generated.imagePromptUsed||sceneImagePrompt).slice(0,2000),currentPrompt:sceneImagePrompt,stale:false,sourceVisualPrompt:scene.visualPrompt,visualDirectorPlan:visualDirectorPlan?.scenes?.find(x=>Number(x.sceneNumber)===Number(sceneNumber))||null,resolution:`${VIDEO_WIDTH}x${VIDEO_HEIGHT}`});
        if(forceThisScene){
          await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),message:`Scene ${sceneNumber} regenerated to a versioned asset: ${path.basename(p)}. The renderer will use this exact new file.`,level:'info'}}});
        }
        await updateJob(jobId,25+Math.round(((i+1)/story.scenes.length)*30),'ASSETS_GENERATING',`Generated scene ${i+1}/${story.scenes.length} (${expectedMode.toUpperCase()}).`);
      }else{
        const normalized=await normalizeSceneImage(p);
        const asset=await validateImageAsset(p,expectedMode,sceneNumber);
        await traceStage(jobId,`SCENE_${i+1}_IMAGE`,{sceneNumber,visualPrompt:sceneImagePrompt,sourceVisualPrompt:scene.visualPrompt,narration:scene.narration,onScreenText:scene.onScreenText},async()=>({path:p,mode:expectedMode,sizeBytes:asset.sizeBytes,valid:true,reused:true,resolution:`${normalized.width}x${normalized.height}`,normalized:normalized.normalized,textQa:reuseTextQa?{checked:true,suspicious:reuseTextQa.suspicious,reason:reuseTextQa.reason,strongWords:reuseTextQa.strongWords||[],reviewWords:reuseTextQa.reviewWords||[],needsVisualReview:Boolean(reuseTextQa.needsVisualReview),engine:reuseTextQa.engine}:{checked:false,reason:expectedMode==='real'?'not_checked':'mock_image'}}),{mediaMode:expectedMode,provider:selectedImageProvider,model:selectedImageMeta?.model || env.imageModel,reused:true});
        // Keep the record of what this image was actually made from (older assets
        // have no promptKey: their origin is unknown, so they are marked as possibly stale).
        const madeFor=savedAsset?.promptKey?savedAsset:null;
        assetDetails.push({sceneNumber,path:p,mode:expectedMode,sizeBytes:asset.sizeBytes,valid:true,generatedAt:madeFor?.generatedAt||savedAsset?.generatedAt||null,reused:true,prompt:madeFor?.prompt||null,promptKey:madeFor?.promptKey||null,imagePromptUsed:madeFor?.imagePromptUsed||null,currentPrompt:sceneImagePrompt,stale:!madeFor||madeFor.promptKey!==promptKey,sourceVisualPrompt:scene.visualPrompt,resolution:`${VIDEO_WIDTH}x${VIDEO_HEIGHT}`,normalized:normalized.normalized});
        await updateJob(jobId,25+Math.round(((i+1)/story.scenes.length)*30),'ASSETS_GENERATING',`Reused valid scene ${i+1}/${story.scenes.length}.`);
      }
      if(castRefsOn){if(addCastReference(castRefs,{sceneNumber,cast:sceneCast,file:p,ok:sceneMatchOk}))await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Scene ${sceneNumber}: this picture is now the reference for how ${sceneCast[0].name} looks.`}}});}
      sceneFiles.push(p);
    }
    if(sceneFiles.length!==story.scenes.length||assetDetails.length!==story.scenes.length) throw new Error(`Scene asset validation failed: ${assetDetails.length}/${story.scenes.length} assets are valid.`);
    for(let i=0;i<sceneFiles.length;i++) await validateImageAsset(sceneFiles[i],expectedMode,i+1);
    await Video.findByIdAndUpdate(video._id,{$set:{mediaAssetDetails:assetDetails}});
    await updateJob(jobId,58,'ASSETS_GENERATING',`All ${sceneFiles.length} scene assets validated and ready for rendering.`);

    // Second shot per scene (Settings → Engagement → Two pictures per scene): the same
    // moment from another camera angle, so the picture changes every 2-3 seconds. It must
    // pass the same text check as every scene image; if it cannot, the scene simply
    // keeps one picture (the video never fails because of a second shot).
    const engMedia=engagementSettings(aiMedia.video?.engagement);
    const extraShots=sceneFiles.map(()=>null);
    if(engMedia.twoShots&&!factStyle){
      const strictTextQa=String(process.env.IMAGE_TEXT_QA_STRICT||'true').toLowerCase()!=='false';
      const maxOcrRetries=Math.max(0,Math.min(3,Number(aiMedia.quality?.ocrMaxRetries??2)));
      const imgOpts={width:VIDEO_WIDTH,height:VIDEO_HEIGHT,aspectRatio:channelProfile?.visual?.aspectRatio||mediaSettings.imageAspectRatio||'9:16',imageSize:mediaSettings.imageSize};
      let made=0,reused=0;const skipped=[];
      for(let i=0;i<sceneFiles.length;i++){
        await assertNotCancelled(jobId,video._id,attempt);
        const main=sceneFiles[i];const pB=main.replace(/(\.[a-z0-9]+)$/i,'-b$1');const note=`${pB}.json`;
        try{
          const mainStat=await fs.stat(main);const key=`${path.basename(main)}:${mainStat.size}:${Math.round(mainStat.mtimeMs)}`;
          let saved=null;try{saved=JSON.parse(await fs.readFile(note,'utf8'));}catch{}
          if(saved?.key===key){try{const st=await fs.stat(pB);if(st.size>1000){if(useMockImages||!(await inspectImageText(pB,{strict:strictTextQa,minWords:2,language:channelProfile?.language||series.language})).suspicious){extraShots[i]=pB;reused++;continue;}}}catch{}}
          const basePrompt=String(assetDetails[i]?.imagePromptUsed||assetDetails[i]?.prompt||story.scenes[i]?.visualPrompt||'');
          let prompt=variationPrompt(basePrompt,i+1);const seen=[];let ok=false;
          await fs.rm(pB,{force:true}).catch(()=>{});
          for(let a=0;a<=maxOcrRetries;a++){
            const shotNo=story.scenes[i]?.sceneNumber||i+1;const out=useMockImages?await generateMockImage(story.scenes[i]?.visualPrompt||'',pB):await generateImage(prompt,pB,null,{...imgOpts,references:castRefsOn?referencesFor(castRefs,castForScene(visualDirectorPlan,shotNo),shotNo):[]});
            if(out&&path.resolve(String(out))!==path.resolve(pB))await fs.copyFile(String(out),pB);
            await normalizeSceneImage(pB);
            if(useMockImages){ok=true;break;}
            const qa=await inspectImageText(pB,{strict:strictTextQa,minWords:2,language:channelProfile?.language||series.language});
            if(!qa.suspicious){ok=true;break;}
            seen.push(...(qa.strongWords||[]),...(qa.reviewWords||[]));
            prompt=buildCleanImageRetryPrompt(variationPrompt(basePrompt,i+1),{maxChars:promptLimitFor(selectedImageProvider),promptStyle:imagePromptStyle,readWords:seen});
          }
          if(!ok){skipped.push(`${i+1} (text in the picture)`);await fs.rm(pB,{force:true}).catch(()=>{});continue;}
          if(!useMockImages&&fingerprintDistance(await imageFingerprint(pB),await imageFingerprint(main))<=NEAR_DUPLICATE_DISTANCE){skipped.push(`${i+1} (same as the first picture)`);await fs.rm(pB,{force:true}).catch(()=>{});continue;}
          await validateImageAsset(pB,expectedMode,i+1);
          await fs.writeFile(note,JSON.stringify({key,prompt,madeAt:new Date().toISOString()}),'utf8');
          extraShots[i]=pB;made++;
          await updateJob(jobId,58,'ASSETS_GENERATING',`Second picture ${i+1}/${sceneFiles.length} ready.`);
        }catch(e){if(String(e?.message||'').toLowerCase().includes('cancel'))throw e;skipped.push(`${i+1} (${String(e.message).slice(0,120)})`);await fs.rm(pB,{force:true}).catch(()=>{});}
      }
      await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:skipped.length?'warning':'info',message:`Second pictures: ${made} made, ${reused} reused${skipped.length?`; scenes kept one picture: ${skipped.join(', ')}`:''}.`}}});
    }

    await assertNotCancelled(jobId,video._id,attempt);
    const audio=path.join(base,'narration.mp3');
    const sceneAudioDir=path.join(base,'scene-narration');
    await fs.mkdir(sceneAudioDir,{recursive:true});
    const sceneAudioFiles=[];
    const sceneDurations=[];
    await updateJob(jobId,61,'VOICE','Generating narration.');
    await traceStage(jobId,'VOICE_GENERATION',{sceneCount:story.scenes.length,narrationChars:story.scenes.map(s=>s.narration).join(' ').length,language:series.language||'English',outputPath:audio,sceneOutputDir:sceneAudioDir},async()=>{
      const speechLanguage=channelProfile?.narration?.language||series.language||'English';
      // Older stories may still say the opening line twice; say it once.
      if(story.scenes?.[0]?.narration){const once=removeRepeatedOpening(story.scenes[0].narration);if(once.removed){story.scenes[0].narration=once.text;await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Scene 1: the opening line was written twice; the repeat (“${once.removed.slice(0,80)}”) is spoken only once.`}}});}}
      // Narration priority: the whole video is spoken by ONE provider. If the main one
      // fails, the next provider re-records every scene (never a mix of voices).
      const ttsChain=mediaSettings.mockMode?[{id:'mock',name:'Mock'}]:await mediaChain('tts');
      if(!ttsChain.length)throw new Error('No narration provider is set up. Add one in Settings → Narration.');
      let speechVoice,remade=[],voiceFailures=[];
      for(let vi=0;vi<ttsChain.length;vi++){
       const voiceProvider=ttsChain[vi];
       sceneAudioFiles.length=0;sceneDurations.length=0;remade=[];
       try{
        await mediaOverride.run({...(mediaOverride.getStore()||{}),ttsProvider:voiceProvider.id},async()=>{
      speechVoice=mediaSettings.mockMode?{provider:'mock',model:'',voice:''}:await currentSpeechVoice(channelProfile?.narration||{});
      const signature=speechSignature({mock:mediaSettings.mockMode,...speechVoice,language:speechLanguage});
      for(let i=0;i<story.scenes.length;i++){
        await assertNotCancelled(jobId,video._id,attempt);
        const sceneAudio=path.join(sceneAudioDir,`scene-${String(i+1).padStart(3,'0')}.mp3`);
        const text=story.scenes[i].narration;
        let ready=false;
        try{const st=await fs.stat(sceneAudio);ready=st.size>100;}catch{}
        // Reuse saved narration only when the same voice made it from the same words,
        // so every scene of a video has one voice.
        if(ready){const note=await readNarrationNote(sceneAudio);if(!canReuseNarration(note,{signature,text})){remade.push(`${i+1} (${reuseProblem(note,{signature,text})})`);ready=false;}}
        // Saved audio that stops part-way (from an older run) is remade too.
        if(ready&&!mediaSettings.mockMode&&narrationLooksCut(text,await getAudioDuration(sceneAudio).catch(()=>0))){remade.push(`${i+1} (saved audio was cut short)`);ready=false;}
        if(!ready){
          // A provider sometimes returns audio that stops mid-sentence. Check the length
          // against the words, try again, and if it keeps happening use the next provider.
          for(let tries=1;;tries++){
            await fs.rm(sceneAudio,{force:true}).catch(()=>{});
            if(mediaSettings.mockMode){await generateMockSpeech(text,sceneAudio);break;}
            await generateSpeech(text,sceneAudio,speechLanguage,channelProfile?.narration||{});
            const got=await getAudioDuration(sceneAudio);
            if(!narrationLooksCut(text,got))break;
            const short=`Scene ${i+1} narration from ${voiceProvider.name} stopped early (${got.toFixed(1)}s of audio for ${text.length} characters; at least ${minSpeechSeconds(text).toFixed(1)}s expected)`;
            if(tries>=3){await fs.rm(sceneAudio,{force:true}).catch(()=>{});throw new Error(`${short} three times.`);}
            await GenerationJob.findByIdAndUpdate(jobId,{$set:{lastHeartbeatAt:new Date()},$push:{logs:{at:new Date(),level:'warning',message:`${short}. Recording it again (try ${tries+1} of 3).`}}});
          }
          await writeNarrationNote(sceneAudio,{signature,text,provider:speechVoice.provider,voice:speechVoice.voice}).catch(()=>{});
        }
        const duration=await getAudioDuration(sceneAudio);
        sceneAudioFiles.push(sceneAudio);
        sceneDurations.push(duration);
        // Persist measured TTS timing as the canonical scene timing. Estimated
        // LLM durations must not drive captions after real narration is rendered.
        if(story.scenes[i]) story.scenes[i].durationSec=duration;
      }
        });
        const gender=channelProfile?.narration?.gender||'';
        await Video.findByIdAndUpdate(video._id,{$set:{narrationVoice:{provider:voiceProvider.id,providerName:voiceProvider.name,voice:speechVoice?.voice||'',backup:vi>0,mainProvider:ttsChain[0]?.name||'',mainError:voiceFailures[0]||'',gender,genderKept:vi>0?Boolean(gender&&providerKnowsGender(voiceProvider.id)):true}}});
        if(vi>0)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Narration recorded by ${voiceProvider.name} (backup provider #${vi+1}) for all scenes, voice ${speechVoice?.voice||'provider default'}${gender?(providerKnowsGender(voiceProvider.id)?` (${gender} voice, as the profile asks)`:` — this provider cannot pick a ${gender} voice automatically`):' — set the narrator (male/female) in the profile so backups keep it'}. Listen before publishing.`}}});
        break;
       }catch(e){
        if(e?.code==='JOB_CANCELLED')throw e;
        voiceFailures.push(`${voiceProvider.name}: ${String(e?.message||e).slice(0,200)}`);
        if(vi===ttsChain.length-1)throw ttsChain.length>1?new Error(`All narration providers failed — ${voiceFailures.join(' | ')}`):e;
        await GenerationJob.findByIdAndUpdate(jobId,{$set:{lastHeartbeatAt:new Date()},$push:{logs:{at:new Date(),level:'warning',message:`Narration provider ${voiceProvider.name} failed (${String(e?.message||e).replace(/\s+/g,' ').slice(0,160)}). Switching the whole video to ${ttsChain[vi+1].name}.`}}});
       }
      }
      if(remade.length)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Narration remade for scene ${remade.join(', ')} so the whole video uses one voice (${speechVoice.provider}${speechVoice.voice?` / ${speechVoice.voice}`:''}).`}}});
      if(typeof story.save==='function') await story.save();
      return {path:audio,sceneAudioFiles,sceneDurations,sceneCount:sceneAudioFiles.length,mode:mediaSettings.mockMode?'mock':'real'};
    },{mediaMode:mediaSettings.mockMode?'mock':'real',perScene:true,ttsModel:mediaSettings.ttsModel,ttsVoice:mediaSettings.ttsVoice});
    await updateJob(jobId,64,'VOICE','All scene narration audio files generated and validated.');

    await assertNotCancelled(jobId,video._id,attempt);
    // A short silence before the first words, so the opening word is never clipped.
    if(sceneAudioFiles[0]&&!/-leadin\.mp3$/.test(sceneAudioFiles[0])){
      try{
        const lead=sceneAudioFiles[0].replace(/\.mp3$/i,'')+'-leadin.mp3';
        await addLeadIn(sceneAudioFiles[0],lead,LEAD_IN_SECONDS);
        sceneAudioFiles[0]=lead;sceneDurations[0]=Number(sceneDurations[0]||0)+LEAD_IN_SECONDS;
      }catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Could not add the lead-in before the first words: ${e.message}`}}});}
    }
    const srt=path.join(base,'subtitles.srt');
    await fs.writeFile(srt,makeSrt(story.scenes,sceneDurations),'utf8');
    if(sceneFiles.length===0||sceneFiles.length!==story.scenes.length) throw new Error(`No complete scene asset set is available for video rendering (${sceneFiles.length}/${story.scenes.length}).`);
    for(let i=0;i<sceneFiles.length;i++) await validateImageAsset(sceneFiles[i],expectedMode,i+1);
    await Video.findByIdAndUpdate(video._id,{$set:{media:{scenes:sceneFiles,audio,subtitles:srt}}});
    // Scene changed from Telegram: stop here and ask before rendering.
    if(job.payload?.confirmBeforeRender){
      const n=job.payload.forceRegenerateAllScenes?0:Number(job.payload.sceneNumber||job.payload.forceRegenerateSceneNumber||0);
      await Video.findByIdAndUpdate(video._id,{$set:{pendingSceneEdit:{sceneNumber:n,allScenes:Boolean(job.payload.forceRegenerateAllScenes),narrationChanged:Boolean(job.payload.narrationChanged),imageChanged:Boolean(job.payload.forceRegenerateSceneNumber),chatId:job.payload.requestedByChat||null,jobId:String(jobId),at:new Date()}}});
      await updateJob(jobId,100,'SCENE_REVIEW',`${n?`Scene ${n}`:'All scene images'} rebuilt. Waiting for confirmation before rendering.`,'COMPLETED',{completedAt:new Date(),lastHeartbeatAt:new Date()});
      await setVideoStatus(video._id,'SCENE_REVIEW',`${n?`Scene ${n}`:'All scene images'} rebuilt. Confirm to render the video.`,'clear',attempt);
      return;
    }
    await setVideoStatus(video._id,'VIDEO_RENDERING','Rendering video.','clear',attempt);
    await updateJob(jobId,65,'VIDEO_RENDERING','Rendering vertical MP4 with FFmpeg.');
    // Profile caption settings override the global defaults in Settings → Output.
    const profileVisual=(series?buildChannelProfile(series):channelProfile)?.visual||{};
    const profileSubtitles={enabled:profileVisual.subtitles==='on'?true:profileVisual.subtitles==='off'?false:(aiMedia.video?.subtitlesEnabled??true),position:['bottom','center','top'].includes(profileVisual.subtitlePosition)?profileVisual.subtitlePosition:(aiMedia.video?.subtitlePosition||'bottom')};
    // Engagement extras (Settings → Output → Engagement): motion, hook text, progress bar, call to action.
    const eng=engagementSettings(aiMedia.video?.engagement);
    const storyLanguage=channelProfile?.narration?.language||series?.language||'';
    const arcNow=story.pipelineData?.arc||null;
    let overlaysFile=null,captionsAssFile=null,musicFile=null;
    // Word-by-word captions (karaoke style) instead of two-line blocks.
    if(eng.wordCaptions&&profileSubtitles.enabled!==false){
      try{const ass=wordCaptionsAss({scenes:story.scenes,durations:sceneDurations,width:VIDEO_WIDTH,height:VIDEO_HEIGHT,fontName:captionFont(aiMedia.video?.subtitleFontName||'Nirmala UI'),fontSizePx:aiMedia.video?.subtitleFontSize??38,position:profileSubtitles.position,offsetPct:aiMedia.video?.subtitleOffsetPct??7,highlight:'#FFD400',leadIn:LEAD_IN_SECONDS});if(ass){captionsAssFile=path.join(base,'captions-words.ass');await fs.writeFile(captionsAssFile,ass,'utf8');}}
      catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Word-by-word captions skipped (normal captions used): ${e.message}`}}});}
    }
    // Background music matched to the story's mood, from your music library.
    if(eng.music){
      try{const track=await pickTrack(storyMood(story),String(video._id));
        if(track){musicFile=track.path;await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Background music: ${track.name} (${track.mood}${track.exactMood?'':`; no track for mood “${storyMood(story)}”`}).`}}});}
        else await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:'No background music: your own tracks can be added in Settings → Music & sound.'}}});
      }catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Background music skipped: ${e.message}`}}});}
    }
    try{
      const total=sceneDurations.reduce((a,b)=>a+Number(b||0),0);
      const ass=overlayAss({width:VIDEO_WIDTH,height:VIDEO_HEIGHT,fontName:captionFont(aiMedia.video?.subtitleFontName||'Nirmala UI'),captionsAt:profileSubtitles.position,total,
        hookText:eng.hookTitle?onScreenHook({hook:story.hook,title:story.title,spoken:story.scenes?.[0]?.narration||'',captionsOn:profileSubtitles.enabled!==false}):'',hookEnd:Math.min(3.2,Number(sceneDurations[0]||3)-0.1),
        ctaText:eng.endCta?(arcNow&&arcNow.part<arcNow.parts?nextPartCta(arcNow.part,storyLanguage):(eng.ctaText||defaultCta(storyLanguage))):'',brandColor:eng.brandColor});
      if(ass){overlaysFile=path.join(base,'overlays.ass');await fs.writeFile(overlaysFile,ass,'utf8');}
    }catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Engagement text overlay skipped: ${e.message}`}}});}
    let lastProgress=-1;
    const rendered=await traceStage(jobId,'FFMPEG_RENDER',{videoId:video._id,sceneCount:sceneFiles.length,audioFile:audio,sceneAudioFiles,sceneDurations,subtitlesFile:srt,outDir:base},()=>renderVideo({videoId:video._id,sceneFiles,sceneClips,sceneAudioFiles,sceneDurations,audioFile:audio,subtitlesFile:srt,outDir:base,width:VIDEO_WIDTH,height:VIDEO_HEIGHT,fps:VIDEO_FPS,imageFit:IMAGE_FIT,subtitlesEnabled:profileSubtitles.enabled,subtitleFontSize:aiMedia.video?.subtitleFontSize||38,subtitleMarginV:aiMedia.video?.subtitleMarginV||85,subtitleFontName:aiMedia.video?.subtitleFontName||'Nirmala UI',subtitlePosition:profileSubtitles.position,subtitleOffsetPct:aiMedia.video?.subtitleOffsetPct??7,engagement:eng,overlaysFile,extraShots,captionsAssFile,musicFile,sfxDir:path.resolve('storage','sfx'),shouldCancel:async()=>{const state=await GenerationJob.findById(jobId).select('status cancelRequested').lean();return !state||state.status==='CANCELLED'||Boolean(state.cancelRequested);},onProgress:p=>{
      const progress=65+Math.round(p*.25);
      if(progress===lastProgress)return;
      lastProgress=progress;
      GenerationJob.findByIdAndUpdate(jobId,{$set:{progress,step:'VIDEO_RENDERING',lastHeartbeatAt:new Date()}}).catch(()=>{});
    }}),{renderer:'ffmpeg'});
    if(rendered?.audioExtras?.error)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Music / sound effects skipped (narration only): ${rendered.audioExtras.error.slice(0,300)}`}}});
    else if(rendered?.audioExtras?.music||rendered?.audioExtras?.sfx)await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`Sound: ${[rendered.audioExtras.music?`music “${rendered.audioExtras.music}”`:'',rendered.audioExtras.sfx?'scene-change sound effects':''].filter(Boolean).join(' + ')}. Pictures on screen: ${rendered.clipCount}.`}}});

    await assertNotCancelled(jobId,video._id,attempt);
    await Video.findByIdAndUpdate(video._id,{$set:{renderPath:rendered.videoPath,durationSec:rendered.durationSec}});
    await setVideoStatus(video._id,'VIDEO_QA','Checking rendered video.','keep',attempt);
    await updateJob(jobId,94,'VIDEO_QA','Running final file checks.');
    const qaReport=await traceStage(jobId,'FINAL_QA',{videoPath:rendered.videoPath,durationSec:rendered.durationSec,sceneCount:sceneFiles.length},async()=>{
      const report=await runVideoQualityAssurance({videoPath:rendered.videoPath,scenePaths:sceneFiles,audioPath:audio,subtitlePath:srt,expectedDurationSec:rendered.durationSec,expectedSceneCount:story.scenes.length,sceneDurations:rendered.sceneDurations,expectedOpeningHook:story.hook||'',expectedAspectRatio:channelProfile?.visual?.aspectRatio||'9:16'});
      await Video.findByIdAndUpdate(video._id,{$set:{qa:report,visualReview:{}}});
      if(!report.pass) throw new Error(`Video technical QA failed: ${report.checks.filter(x=>x.status==='FAIL').map(x=>`${x.name}: ${x.message}`).join('; ')}`);
      return report;
    },{qaVersion:'1.7.0',checks:['file','full-decode','profile-aspect-ratio','resolution','duration','black-frames','audio-silence','audio-intelligence','opening-frame-samples','opening-black-frame-scan','opening-audio-start','opening-hook-caption','3-second-hook-delivery','opening-visual-pacing','scene-assets','subtitle-file','manual-visual-review']});
    // Narration check: complete, one voice, and (with a speech-to-text key) says its text.
    await updateJob(jobId,97,'VIDEO_QA','Checking the narration of every scene.');
    let narrationCheck=null;
    if(!mediaSettings.mockMode&&mediaSettings.narrationCheck!==false){
      try{
        narrationCheck=await checkNarration({title:story.title||'',topic:story.topic||job.payload?.topic||'',checkWords:mediaSettings.narrationCheckWords!==false,sttChoice:mediaSettings.sttProvider||'auto',sttPriority:mediaSettings.sttPriority||null,sttModels:mediaSettings.sttModels||{},...(mediaSettings.sttExtra||{}),level:mediaSettings.narrationMatchLevel||'normal',scenes:story.scenes,files:sceneAudioFiles,durations:sceneDurations,language:channelProfile?.narration?.language||series.language||'English',env,getDuration:getAudioDuration,onProgress:m=>GenerationJob.findByIdAndUpdate(jobId,{$set:{lastHeartbeatAt:new Date()}}).catch(()=>{})});
        await Video.findByIdAndUpdate(video._id,{$set:{narrationCheck}});
        await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:narrationCheck.pass?'info':'warning',message:`Narration check: ${narrationCheck.summary}${narrationCheck.issues.length?` ${narrationCheck.issues.slice(0,4).join(' ')}`:''}`}}});
      }catch(e){await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'warning',message:`Narration check could not run: ${e.message}`}}});}
    }else if(!mediaSettings.mockMode){await Video.findByIdAndUpdate(video._id,{$set:{narrationCheck:null}});await GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:'Narration check is turned off in Settings → AI providers → Narration.'}}});}
    await setVideoStatus(video._id,'AWAITING_APPROVAL',`Technical QA passed (${qaReport.score}/100).${narrationCheck&&!narrationCheck.pass?` Narration check found ${narrationCheck.issues.length} problem(s).`:''} Complete visual review before approval.`,'clear',attempt);
    await updateJob(jobId,100,'AWAITING_APPROVAL',`Technical QA passed (${qaReport.score}/100). Video ready for visual review.`,'COMPLETED',{completedAt:new Date(),lastHeartbeatAt:new Date()});
  }catch(e){
    if(e.code==='JOB_CANCELLED'||e.message==='JOB_CANCELLED'){
      await GenerationJob.findByIdAndUpdate(jobId,{$set:{status:'CANCELLED',step:'CANCELLED',cancelRequested:true,cancelledAt:new Date(),completedAt:new Date(),lastHeartbeatAt:new Date()},$push:{logs:{at:new Date(),message:'Job stopped because cancellation was requested; FFmpeg child process has exited.',level:'warning'}}});
      if(video?._id) await setVideoStatus(video._id,'CANCELLED','Generation cancelled. Saved scenes and narration are available to continue.','keep',attempt);
    }else{
      await GenerationJob.findByIdAndUpdate(jobId,{$set:{status:'FAILED',error:e.message,failedAt:new Date(),lastHeartbeatAt:new Date()},$push:{logs:{at:new Date(),message:e.message,level:'error'}}});
      if(video?._id) await setVideoStatus(video._id,'FAILED',e.message,'set',attempt);
    }
  }finally{
    aiEvents.off('progress',onAiProgress);aiEvents.off('usage',onAiUsage);busy=false;currentJobId=null;
    GenerationJob.findById(jobId).select('tokenUsage').lean().then(j=>{const t=j?.tokenUsage;if(t?.calls)return GenerationJob.findByIdAndUpdate(jobId,{$push:{logs:{at:new Date(),level:'info',message:`AI use for this video: ${usageSummaryLine(t)}.`}}});}).catch(()=>{});
  }
}

export function startWorker(){
  // Liveness heartbeat: long stages (image generation, OCR, TTS, FFmpeg) may
  // not log for minutes, so the worker refreshes lastHeartbeatAt on its own.
  setInterval(()=>{
    if(!busy||!currentJobId)return;
    GenerationJob.updateOne({_id:currentJobId,status:'RUNNING'},{$set:{lastHeartbeatAt:new Date()}})
      .catch(error=>console.error('Worker heartbeat failed:',error.message));
  },HEARTBEAT_INTERVAL_MS).unref();

  // Recover jobs whose worker stopped (crash/restart), at startup and every
  // minute. Only jobs with no heartbeat for 2 minutes are touched, so a job
  // owned by another live process is never interrupted.
  let recovering=false;
  const recover=async()=>{
    if(recovering)return; recovering=true;
    try{await recoverInterruptedJobs({GenerationJob,setVideoStatus,excludeJobId:currentJobId});}
    catch(error){console.error('Worker recovery failed:',error.message);}
    finally{recovering=false;}
  };
  recover();
  setInterval(recover,60_000).unref();

  setInterval(async()=>{
    if(busy)return;
    try{
      const job=await GenerationJob.findOneAndUpdate(
        {status:'QUEUED'},
        {$set:{status:'RUNNING',step:'STARTING',startedAt:new Date(),lastHeartbeatAt:new Date()}},
        {sort:{createdAt:1},returnDocument:'after'}
      );
      if(job)processJob(job).catch(error=>console.error('Worker job crashed outside its error handler:',error));
    }catch(error){
      // A temporary MongoDB error must not become an unhandled rejection
      // (which terminates Node). The next tick simply tries again.
      console.error('Worker poll failed; retrying on next tick:',error.message);
    }
  },1000);
  console.log('MongoDB job worker started (no Redis).');
}
