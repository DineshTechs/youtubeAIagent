// Refills a profile's topic queue when few unused topics are left (27 Dec 2026).
// Runs after a video uses a topic, and every 15 minutes as a safety net. Safe when the PC and
// the server both run it: the queue is only replaced if nobody changed it in the meantime.
import Series from '../../models/Series.js';
import {getActiveProvider} from '../ai/index.js';
import {buildChannelProfile} from '../channelProfile.js';
import {recentTopicsFor} from '../trends/trendService.js';
import {channelInsights} from '../analytics/analyticsService.js';
import {notify} from '../telegram/notifier.js';
import {factSettingsOf} from '../../utils/stockClips.js';
import {needsRefill, remainingTopics, cleanNewTopics, refillInstruction, refilledQueue, REFILL_COUNT, REFILL_WHEN_LEFT, HISTORY_KEEP} from '../../utils/topicQueue.js';

const RETRY_AFTER_MS = 3 * 3600000; // after a failed refill, wait before asking the AI again
const running = new Set();

// replace: the new topics take the place of the whole queue (used when the formats change).
export async function refillTopicsIfLow(seriesId, {provider, force = false, replace = false} = {}) {
  const key = String(seriesId);
  if (running.has(key)) return {skipped: 'already running'};
  running.add(key);
  try {
    const series = await Series.findById(seriesId).lean();
    if (!series || series.archived) return {skipped: 'no profile'};
    const profile = buildChannelProfile(series);
    const source = profile.content?.topicSource || 'queue-then-trending';
    const formats = factSettingsOf(profile).formats;
    if (!force && !needsRefill(series, {source, facts: true})) return {skipped: 'enough topics'};
    const last = series.topicRefill;
    if (!force && last?.error && Date.now() - new Date(last.at).getTime() < RETRY_AFTER_MS) return {skipped: 'waiting after a failed refill'};
    const left = remainingTopics(series);
    const language = profile.language || series.language || 'Hindi';
    let insights = null; try { insights = await channelInsights(series._id); } catch {}
    const avoid = [...(series.topicHistory || []), ...(series.topicIdeas || []), ...(await recentTopicsFor(series._id, 60))].filter(Boolean);
    const input = {
      niche: profile.niche || series.niche || '', premise: series.premise || '', rules: (series.rules || []).slice(0, 15),
      examples: (series.topicIdeas || []).slice(-5), avoid: [...new Set(avoid)].slice(-150),
      didWell: insights?.enough ? insights.best.map(r => r.title || r.hook).filter(Boolean) : [],
      didPoorly: insights?.enough ? insights.worst.map(r => r.title || r.hook).filter(Boolean) : []
    };
    let topics = [];
    try {
      const ai = provider || await getActiveProvider();
      const answer = await ai.generateJson(refillInstruction({language, count: REFILL_COUNT + 5, formats}), input, 'topic queue refill');
      topics = cleanNewTopics(answer, {avoid, language, max: REFILL_COUNT, formats});
      if (topics.length < REFILL_WHEN_LEFT) throw new Error(`only ${topics.length} usable new topics came back`);
    } catch (e) {
      await Series.updateOne({_id: series._id}, {$set: {topicRefill: {at: new Date(), added: 0, left: left.length, error: String(e.message || e).slice(0, 300)}}});
      notify('topics', {profileId: String(series._id), profileName: series.name, title: 'Topic queue could not be refilled', message: `${left.length} topic(s) left. ${String(e.message || e).slice(0, 300)} It is tried again in 3 hours; you can also add topics in Channel profile → Topic queue.`});
      return {error: e.message, left: left.length};
    }
    const next = replace ? {topicIdeas: topics, used: []} : refilledQueue(series, topics);
    // Only if nobody changed the queue meanwhile (the other computer, or you in the dashboard).
    const r = await Series.updateOne(
      {_id: series._id, topicIdeas: series.topicIdeas || [], topicCursor: series.topicCursor || 0},
      {$set: {topicIdeas: next.topicIdeas, topicCursor: 0, topicRefill: {at: new Date(), added: topics.length, left: left.length, error: null}, topicRetry: null}, $push: {topicHistory: {$each: next.used, $slice: -HISTORY_KEEP}}}
    );
    if (!r.modifiedCount) return {skipped: 'queue changed meanwhile'};
    const learned = input.didWell.length ? ' New topics lean towards the kind of stories that did best on your channel.' : '';
    notify('topics', {profileId: String(series._id), profileName: series.name, title: `Topic queue refilled: ${topics.length} new topics`, message: `${left.length} unused topic(s) were left, so ${topics.length} new ones were added after them.${learned}\nFirst new ones:\n${topics.slice(0, 3).map(t => `• ${t}`).join('\n')}`});
    return {added: topics.length, left: left.length};
  } finally { running.delete(key); }
}

export async function refillAllIfLow() {
  const list = await Series.find({archived: {$ne: true}}).select('_id').lean();
  const out = [];
  for (const s of list) { try { out.push(await refillTopicsIfLow(s._id)); } catch (e) { out.push({error: e.message}); } }
  return out;
}
