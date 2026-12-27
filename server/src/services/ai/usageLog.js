// Saves every AI call's token use (see tokenUsage.js) and adds it up for the Analytics
// page: by AI and model, by task, by video and for Test tab runs (26 Dec 2026).
import mongoose from 'mongoose';
import AiUsage from '../../models/AiUsage.js';
import {aiEvents} from './aiEvents.js';
import {videoUsageFrom} from '../../utils/videoUsage.js';

let started = false;
export function startUsageLog() {
  if (started) return;
  started = true;
  aiEvents.on('usage', e => {
    const doc = {at: e.at || new Date(), provider: e.provider, model: e.model, label: String(e.label || '').slice(0, 160), task: e.task, input: e.input || 0, output: e.output || 0, thinking: e.thinking || 0, neurons: e.neurons || 0, testId: e.testId || undefined};
    if (e.jobId && mongoose.isValidObjectId(e.jobId)) doc.jobId = e.jobId;
    AiUsage.create(doc).catch(err => console.error('Could not save token usage:', err.message));
  });
}

const sums = {calls: {$sum: 1}, input: {$sum: '$input'}, output: {$sum: '$output'}, thinking: {$sum: '$thinking'}, neurons: {$sum: '$neurons'}};
const tidy = r => ({calls: r.calls || 0, input: r.input || 0, output: r.output || 0, thinking: r.thinking || 0, neurons: Math.round(r.neurons || 0)});

export async function usageSummary({days = 7} = {}) {
  const d = Math.max(1, Math.min(120, Number(days) || 7));
  const from = new Date(Date.now() - d * 24 * 3600 * 1000);
  const match = {$match: {at: {$gte: from}}};
  const [totals, byProvider, byTask, byJob, tests] = await Promise.all([
    AiUsage.aggregate([match, {$group: {_id: null, ...sums}}]),
    AiUsage.aggregate([match, {$group: {_id: {provider: '$provider', model: '$model'}, ...sums}}, {$sort: {input: -1}}]),
    AiUsage.aggregate([match, {$group: {_id: '$task', ...sums}}, {$sort: {input: -1}}]),
    AiUsage.aggregate([match, {$match: {jobId: {$ne: null}}}, {$group: {_id: '$jobId', last: {$max: '$at'}, ...sums}}, {$sort: {last: -1}}, {$limit: 15},
      {$lookup: {from: 'generationjobs', localField: '_id', foreignField: '_id', as: 'job'}},
      {$lookup: {from: 'videos', localField: 'job.videoId', foreignField: '_id', as: 'video'}}]),
    AiUsage.aggregate([match, {$match: {testId: {$type: 'string'}}}, {$group: {_id: null, ...sums}}])
  ]);
  return {
    days: d, from,
    totals: tidy(totals[0] || {}),
    byProvider: byProvider.map(r => ({provider: r._id.provider || 'AI', model: r._id.model || '', ...tidy(r)})),
    byTask: byTask.map(r => ({task: r._id || 'Other', ...tidy(r)})),
    byVideo: byJob.map(r => ({jobId: String(r._id), videoId: r.video?.[0]?._id ? String(r.video[0]._id) : null, title: r.video?.[0]?.title || r.job?.[0]?.payload?.topic || 'Video (no title yet)', last: r.last, ...tidy(r)})),
    tests: tidy(tests[0] || {})
  };
}

// One video's AI use (27 Dec 2026): every job that worked on it (first try, retries, scene
// changes), by task and by AI. Older jobs without per-call rows fall back to the job totals.
export async function videoUsage(videoId, {GenerationJob} = {}) {
  const Job = GenerationJob || mongoose.model('GenerationJob');
  const jobs = await Job.find({videoId}).select('tokenUsage').lean();
  if (!jobs.length) return null;
  const ids = jobs.map(j => j._id);
  const [byTask, byProvider] = await Promise.all([
    AiUsage.aggregate([{$match: {jobId: {$in: ids}}}, {$group: {_id: '$task', ...sums}}, {$sort: {neurons: -1, input: -1}}]),
    AiUsage.aggregate([{$match: {jobId: {$in: ids}}}, {$group: {_id: {provider: '$provider', model: '$model'}, ...sums}}, {$sort: {input: -1, neurons: -1}}])
  ]);
  return videoUsageFrom({jobs, byTask, byProvider});
}
