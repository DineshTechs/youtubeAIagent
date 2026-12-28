// Telegram story-plan approval: texts and settings (pure, for tests). 28 Dec 2026.
import {esc} from '../services/telegram/telegramFormat.js';
import {planSummary} from './storyPlan.js';

export const DEFAULT_PLAN_WAIT_MIN = 20;

export function planApprovalOn(series) {
  const tg = series?.telegram || {};
  return Boolean(tg.enabled && tg.commandsEnabled && tg.approvePlans && (tg.chats || []).length);
}
export const planWaitMinutes = series => Math.min(180, Math.max(2, Number(series?.telegram?.planWaitMinutes) || DEFAULT_PLAN_WAIT_MIN));

export function planMessage({plan, round = 1, waitMin, review = {}}) {
  const scores = (review.scores || []).filter(Number.isFinite);
  return `📝 <b>Story plan${round > 1 ? ` (new plan ${round})` : ''}</b>${plan.title ? ` — ${esc(plan.title)}` : ''}\n\n${planSummary(plan, {html: true, esc})}`
    + `${scores.length ? `\n\n<i>Reviewer scores: ${scores.join(' / ')} (best of ${scores.length})${review.fixed ? '; problems fixed' : ''}.</i>` : ''}`
    + `\n\nUse this story? If you don't answer within ${waitMin} minutes it is used.`;
}
export const planButtons = jobId => [[{text: '✅ Use this story', callback_data: `g:${jobId}:a`}, {text: '🔄 Another plan', callback_data: `g:${jobId}:n`}], [{text: '⏭ Skip this video', callback_data: `g:${jobId}:s`}]];

