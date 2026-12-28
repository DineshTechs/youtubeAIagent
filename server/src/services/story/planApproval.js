// Approve the story plan in Telegram before the video is made (28 Dec 2026, optional).
// Profile → Telegram → "Approve story plans". The plan is sent with three buttons; the job
// waits (checking every few seconds) until you answer. With no answer within the profile's
// wait time the plan is used, so Autopilot never misses its slot.
import GenerationJob from '../../models/GenerationJob.js';
import {notify} from '../telegram/notifier.js';

export {DEFAULT_PLAN_WAIT_MIN, planApprovalOn, planWaitMinutes, planMessage, planButtons} from '../../utils/planApprovalText.js';
import {planWaitMinutes, planMessage, planButtons} from '../../utils/planApprovalText.js';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Returns 'approved' | 'new' | 'timeout'. Throws (via checkCancelled) when the video is skipped.
export async function askPlanApproval({jobId, series, plan, round = 1, review = {}, checkCancelled, log = async () => {}, pollMs = 5000}) {
  const waitMin = planWaitMinutes(series);
  await GenerationJob.findByIdAndUpdate(jobId, {$set: {planApproval: {status: 'WAITING', round, plan, askedAt: new Date()}}});
  await notify('storyPlan', {profileId: String(series._id), html: planMessage({plan, round, waitMin, review}), buttons: planButtons(String(jobId))});
  await log(`Story plan sent to Telegram for approval (waiting up to ${waitMin} minutes).`);
  const until = Date.now() + waitMin * 60000;
  while (Date.now() < until) {
    await sleep(pollMs);
    if (checkCancelled) await checkCancelled();
    const j = await GenerationJob.findById(jobId).select('planApproval').lean();
    const st = j?.planApproval?.status;
    if (st === 'APPROVED') return 'approved';
    if (st === 'NEW') return 'new';
  }
  await GenerationJob.findByIdAndUpdate(jobId, {$set: {'planApproval.status': 'TIMED_OUT'}});
  return 'timeout';
}

// From the Telegram button (or the API): only a plan that is still waiting can be answered.
export async function answerPlan(jobId, action) {
  const status = action === 'approve' ? 'APPROVED' : action === 'new' ? 'NEW' : null;
  if (!status) throw Object.assign(new Error('Unknown answer.'), {status: 400});
  const r = await GenerationJob.updateOne({_id: jobId, 'planApproval.status': 'WAITING'}, {$set: {'planApproval.status': status, 'planApproval.answeredAt': new Date()}});
  if (!r.matchedCount) throw Object.assign(new Error('This plan is no longer waiting for an answer.'), {status: 409});
  return {ok: true, status};
}
