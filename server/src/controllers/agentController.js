import {enqueueGeneration} from '../workers/queue.js';
import GenerationJob from '../models/GenerationJob.js';
import Video from '../models/Video.js';
import { getAISettings } from '../services/ai/index.js';
import Series from '../models/Series.js';
import {notify} from '../services/telegram/notifier.js';
import {buildChannelProfile} from '../services/channelProfile.js';

// Generation follows the SAVED channel profile exactly. The request only picks
// which profile (seriesId; default = the active profile) and an optional topic.
// Language, format, duration, hook style, tone, audience, visuals and voice all
// come from the saved profile, so what you see on the profile is what you get.
// Queue a new video from a saved profile (used by Create and by "Make again").
export async function queueFromProfile(series,topic){
  const channelProfile=buildChannelProfile(series);
  const settings=await getAISettings();
  const job=await enqueueGeneration({topic:String(topic||'').trim().slice(0,600)||null,seriesId:series._id,aiProvider:settings.activeProvider,channelProfile,language:channelProfile.language,format:channelProfile.content.primaryFormat,durationSec:channelProfile.content.durationSec,hookStyle:channelProfile.content.hookStyle,audience:channelProfile.audience.description,profileSource:'saved-profile'});
  return {job,channelProfile};
}
export async function generateDaily(req,res,next){try{
  const series=req.body?.seriesId?await Series.findOne({_id:req.body.seriesId,archived:{$ne:true}}):await Series.findOne({active:true,archived:{$ne:true}}).sort({updatedAt:-1});
  if(!series)return res.status(400).json({error:'Select or create a channel profile before generating a video.'});
  const channelProfile=buildChannelProfile(series);
  const settings=await getAISettings();
  const job=await enqueueGeneration({
    topic:String(req.body?.topic||'').trim().slice(0,600)||null,
    // A video format asked for in the dashboard (30 Dec 2026), e.g. from that format's tab.
    videoFormat:['facts','truths','money','history','quiz'].includes(req.body?.videoFormat)?req.body.videoFormat:undefined,
    seriesId:series._id,
    aiProvider:settings.activeProvider,
    channelProfile,
    // Snapshot of the profile values used, for traceability and resume.
    language:channelProfile.language,
    format:channelProfile.content.primaryFormat,
    durationSec:channelProfile.content.durationSec,
    hookStyle:channelProfile.content.hookStyle,
    audience:channelProfile.audience.description,
    profileSource:'saved-profile'
  });
  const queuedTopic=String(req.body?.topic||'').trim();
  notify('queued',{title:'New video',topic:queuedTopic||'Chosen by AI from the topic queue / niche',profileId:String(series._id),profileName:series.name,durationSec:channelProfile.content.durationSec});
  res.status(202).json({jobId:job._id,status:job.status,profile:{seriesId:series._id,name:series.name,language:channelProfile.language,format:channelProfile.content.primaryFormat,durationSec:channelProfile.content.durationSec,hookStyle:channelProfile.content.hookStyle}});
}catch(e){next(e);}}
export async function getStatus(req,res,next){try{const job=await GenerationJob.findById(req.params.id).populate('videoId');if(!job)return res.status(404).json({error:'Job not found'});res.json(job);}catch(e){next(e);}}

// Jobs that are queued or running right now (from the dashboard, Telegram or Autopilot),
// so the app can show their progress after a page reload.
// Stop a job by its id. Works in every stage, also while the script is still being
// written (no video exists yet, so the per-video Cancel cannot be used then).
export async function cancelJob(req,res,next){try{
  const job=await GenerationJob.findById(req.params.id);
  if(!job)return res.status(404).json({error:'Job not found'});
  if(!['QUEUED','RUNNING'].includes(job.status))return res.status(409).json({error:`This video is not being made any more (${String(job.status).toLowerCase()}).`});
  if(job.status==='QUEUED'){
    const at=new Date();
    await GenerationJob.findByIdAndUpdate(job._id,{$set:{status:'CANCELLED',cancelRequested:true,cancelledAt:at,completedAt:at,step:'CANCELLED'},$push:{logs:{at,message:'Stopped by you before it started.',level:'warning'}}});
    if(job.videoId)await Video.findByIdAndUpdate(job.videoId,{$set:{status:'CANCELLED'},$push:{statusHistory:{status:'CANCELLED',message:'Stopped before it started.',attempt:job.retryCount||0,source:'VIDEO'}}});
    notify('cancelled',{videoId:job.videoId?String(job.videoId):undefined,message:'Stopped before it started.'});
    return res.json({ok:true,jobId:job._id,status:'CANCELLED'});
  }
  await GenerationJob.findByIdAndUpdate(job._id,{$set:{cancelRequested:true},$push:{logs:{at:new Date(),message:'Stop requested by you. It stops within a few seconds, or when the current picture or render step ends.',level:'warning'}}});
  res.json({ok:true,jobId:job._id,status:'CANCELLATION_REQUESTED'});
}catch(e){next(e);}}

export async function activeJobs(req,res,next){try{
  const jobs=await GenerationJob.find({status:{$in:['QUEUED','RUNNING']}}).sort({createdAt:1}).limit(10).populate('videoId','title status seriesId').lean();
  const seriesIds=[...new Set(jobs.map(j=>String(j.payload?.seriesId||j.videoId?.seriesId||'')).filter(Boolean))];
  const names=new Map((await Series.find({_id:{$in:seriesIds}}).select('name').lean()).map(s=>[String(s._id),s.name]));
  res.json(jobs.map(j=>({_id:j._id,seriesId:String(j.payload?.seriesId||j.videoId?.seriesId||'')||null,status:j.status,step:j.step,progress:j.progress,cancelRequested:Boolean(j.cancelRequested),createdAt:j.createdAt,startedAt:j.startedAt,lastHeartbeatAt:j.lastHeartbeatAt,topic:j.payload?.topic||null,profileName:names.get(String(j.payload?.seriesId||j.videoId?.seriesId||''))||null,video:j.videoId?{_id:j.videoId._id,title:j.videoId.title,status:j.videoId.status}:null,logs:(j.logs||[]).slice(-12)})));
}catch(e){next(e);}}

// The most recent job (also a failed one that never produced a video), so the Create
// page can show it after a reload and offer "Try again".
export async function latestJob(req,res,next){try{
  const since=new Date(Date.now()-12*3600000);
  const j=await GenerationJob.findOne({createdAt:{$gte:since}}).sort({createdAt:-1}).populate('videoId').lean();
  res.json(j||null);
}catch(e){next(e);}}
// Try a failed job again. With a video, the video continues from its saved state;
// without one (it failed while writing the script), the same request is queued again.
export async function retryJob(req,res,next){try{
  const j=await GenerationJob.findById(req.params.id).lean();
  if(!j)return res.status(404).json({error:'Job not found.'});
  if(!['FAILED','CANCELLED'].includes(j.status))return res.status(409).json({error:'Only a failed or cancelled job can be tried again.'});
  if(j.videoId)return res.status(409).json({error:'This job has a video: use Continue on that video.',videoId:String(j.videoId)});
  const series=await Series.findOne({_id:j.payload?.seriesId,archived:{$ne:true}});
  if(!series)return res.status(400).json({error:'The channel profile of this job no longer exists.'});
  const {job}=await queueFromProfile(series,j.payload?.topic||'');
  res.status(202).json({jobId:job._id,status:job.status});
}catch(e){next(e);}}
