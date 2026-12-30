// "Send to video" (30 Dec 2026): a finished Studio story becomes a video through the
// existing pipeline. It is copied into a Story + Video and queued like a resumed video, so
// the worker skips writing a script and goes straight to pictures, voice and render with
// the chosen channel profile.
import Series from '../../models/Series.js';
import Story from '../../models/Story.js';
import Video from '../../models/Video.js';
import GenerationJob from '../../models/GenerationJob.js';
import StudioStory from '../../models/StudioStory.js';
import {buildChannelProfile} from '../channelProfile.js';
import {enqueueGeneration} from '../../workers/queue.js';
import {StageError} from './engine.js';

const LANG_NAMES = {hi: 'hindi', en: 'english', mr: 'marathi', bn: 'bengali', ta: 'tamil', te: 'telugu', gu: 'gujarati', pa: 'punjabi', ur: 'urdu'};
export const sameLanguage = (storyLang, profileLang) => String(profileLang || '').toLowerCase().includes(LANG_NAMES[storyLang] || storyLang);

export async function sendToVideo(storyId, {seriesId, force = false} = {}, deps = {}) {
  const M = {Studio: StudioStory, Series, Story, Video, GenerationJob, enqueue: enqueueGeneration, ...deps};
  const s = await M.Studio.findById(storyId);
  if (!s) throw new StageError('', 'Story not found.', {status: 404});
  if (!['ready', 'needs-review'].includes(s.status)) throw new StageError('', 'Finish the story first (it is not done yet).', {status: 409});
  if (!s.scenes?.length || s.scenesStale) throw new StageError('', 'Rebuild the scenes first: the story text changed after they were made.', {status: 409});
  const series = await M.Series.findOne({_id: seriesId, archived: {$ne: true}});
  if (!series) throw new StageError('', 'Pick a channel profile for the video.', {status: 400});
  const channelProfile = buildChannelProfile(series);
  if (!force && !sameLanguage(s.language, channelProfile.language)) throw Object.assign(new StageError('', `This story is in ${s.language === 'hi' ? 'Hindi' : s.language}, but the profile “${series.name}” narrates in ${channelProfile.language}. Send it anyway to use that profile's voice.`, {status: 409}), {code: 'LANGUAGE_MISMATCH'});
  const score = s.quality?.score ?? null;
  const story = await M.Story.create({
    title: s.title, seriesId: series._id, topic: s.concept?.premise || s.title, hook: s.hook, script: s.script,
    scenes: s.scenes.map(c => ({sceneNumber: c.sceneNumber, durationSec: c.durationSec, narration: c.narration, visualPrompt: c.imagePrompt, onScreenText: ''})),
    qa: {pass: true, score, notes: [`Written and checked in Hindi Story Studio${score != null ? ` (${score}/100)` : ''}.`]},
    channelProfile, pipelineData: {source: 'story-studio', studioStoryId: String(s._id), characters: s.characters}
  });
  const video = await M.Video.create({storyId: story._id, seriesId: series._id, title: story.title, status: 'ASSETS_GENERATING', qa: story.qa, statusHistory: [{status: 'ASSETS_GENERATING', message: 'From Hindi Story Studio; making pictures, voice and video.', attempt: 0, source: 'VIDEO'}]});
  const settings = deps.getAISettings ? await deps.getAISettings() : await (await import('../ai/index.js')).getAISettings();
  const job = await M.enqueue({resumeVideoId: video._id, seriesId: series._id, aiProvider: settings.activeProvider, channelProfile, language: channelProfile.language, format: channelProfile.content?.primaryFormat, durationSec: s.durationSec, profileSource: 'story-studio', studioStoryId: String(s._id)});
  await M.GenerationJob.updateOne({_id: job._id}, {$set: {videoId: video._id}});
  s.sentToVideo = {videoId: video._id, jobId: job._id, seriesId: series._id, at: new Date()};
  s.log.push({at: new Date(), level: 'info', message: `Sent to video with profile “${series.name}”.`});
  await s.save();
  return {videoId: String(video._id), jobId: String(job._id), storyId: String(story._id)};
}
