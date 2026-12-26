// The real database and AI services for the Test tab runner (aiTestRunner.js).
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import Series from '../../models/Series.js';
import Character from '../../models/Character.js';
import Story from '../../models/Story.js';
import {env} from '../../config/env.js';
import {getActiveProvider, getTextProviderOnly, getAISettings, getMediaSettings, mediaChain, mediaOverride, aiTestOptions} from '../ai/index.js';
import {chooseTopic} from '../trends/trendService.js';
import {buildChannelProfile} from '../channelProfile.js';
import {engagementSettings} from '../../utils/engagement.js';
import {optimizeForGeneration} from '../youtubeSkills/index.js';
import {generateImage, generateSpeech, currentSpeechVoice, lastImageProvider} from '../media/openaiMedia.js';
import {inspectImageText} from '../media/imageTextQa.js';
import {getAudioDuration} from '../video/renderer.js';

// The profile exactly as the worker builds it for a new video (characters included).
async function loadProfile(seriesId) {
  const series = await Series.findById(seriesId);
  if (!series || series.archived) throw Object.assign(new Error('Channel profile not found.'), {status: 404});
  let channelProfile = buildChannelProfile(series, {channelProfile: series.channelProfile});
  const characters = await Character.find({seriesId: series._id, active: true});
  channelProfile = {...channelProfile, characters: characters.map(c => ({name: c.name, aliases: c.aliases || '', personality: c.personality || '', voiceProfile: c.voiceProfile || '', role: c.role || 'main', presence: c.presence || 'always', narration: c.narration || 'third', closingLine: c.closingLine || ''}))};
  const engStory = engagementSettings((await getAISettings()).video?.engagement);
  const recentStories = await Story.find({seriesId: series._id}).sort({createdAt: -1}).limit(12).select('title topic').lean();
  const episodeNumber = (await Story.countDocuments({seriesId: series._id})) + 1;
  return {series, channelProfile, characters, engStory, recentStories, episodeNumber};
}

export const realDeps = {
  storageDir: path.resolve('storage', 'ai-tests'),
  ffmpegPath: env.ffmpegPath || ffmpegStatic || 'ffmpeg',
  loadProfile,
  options: aiTestOptions,
  textProvider: id => (id === 'order' ? getActiveProvider() : getTextProviderOnly(id)),
  chooseTopic,
  optimizeForGeneration,
  aiSettings: getAISettings,
  mediaSettings: getMediaSettings,
  mediaChain,
  mediaOverride,
  generateImage,
  lastImageProvider,
  inspectImageText,
  generateSpeech,
  currentSpeechVoice,
  audioDuration: getAudioDuration
};
