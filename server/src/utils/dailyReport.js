// Daily Telegram report (27 Dec 2026): pure formatting (no database).
import {esc, REPORT_TIME, normalizeReportTime, parseTimeInput, timeLabel} from '../services/telegram/telegramFormat.js';

export {REPORT_TIME, normalizeReportTime, parseTimeInput, timeLabel};
const fmt = n => Number(n || 0).toLocaleString('en-IN');
const delta = (now, before) => before == null || now == null ? '' : ` (${now - before >= 0 ? '+' : ''}${fmt(now - before)} since yesterday)`;

// Local date and HH:MM in the profile's time zone.
export function localNow(timezone = 'Asia/Kolkata', now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(now).map(x => [x.type, x.value]));
  return {day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`};
}
export function reportDue({timezone, lastDay, now = new Date(), at = REPORT_TIME}) {
  const l = localNow(timezone, now);
  at = normalizeReportTime(at) || REPORT_TIME;
  return l.time >= at && l.day !== lastDay ? l.day : null;
}

// d: {profileName, made, failed:[{when, why}], uploaded:[title], pending, views, viewsBefore,
//     subs, subsBefore, tokens:[{provider, input, output, thinking, calls}], testTokens, topicsLeft,
//     nextSlots:[label], comments:{pending, posted}}
export function formatDailyReport(d = {}) {
  const lines = [`📊 <b>Daily report${d.profileName ? ` · ${esc(d.profileName)}` : ''}</b>`, '<i>Last 24 hours</i>', ''];
  lines.push(`🎬 Videos made: <b>${fmt(d.made)}</b>${d.failed?.length ? ` · ❌ failed: <b>${d.failed.length}</b>` : ''}`);
  for (const f of (d.failed || []).slice(0, 3)) lines.push(`   • ${esc(f.when || '')}: <i>${esc(String(f.why || '').slice(0, 140))}</i>`);
  lines.push(`📺 Uploaded / scheduled: <b>${fmt((d.uploaded || []).length)}</b>`);
  for (const t of (d.uploaded || []).slice(0, 3)) lines.push(`   • ${esc(String(t).slice(0, 90))}`);
  lines.push(`⏳ Waiting for your approval: <b>${fmt(d.pending)}</b>${d.pending ? ' (send /pending)' : ''}`);
  if (d.views != null) lines.push(`👀 Views on your videos: <b>${fmt(d.views)}</b>${delta(d.views, d.viewsBefore)}`);
  if (d.subs != null) lines.push(`👥 Subscribers: <b>${fmt(d.subs)}</b>${delta(d.subs, d.subsBefore)}`);
  const tok = (d.tokens || []).filter(t => t.calls);
  if (tok.length) {
    const total = tok.reduce((a, t) => ({input: a.input + t.input, output: a.output + t.output, calls: a.calls + t.calls}), {input: 0, output: 0, calls: 0});
    lines.push(`🤖 AI tokens: <b>${fmt(total.input)}</b> in / <b>${fmt(total.output)}</b> out over ${fmt(total.calls)} calls`);
    for (const t of tok.slice(0, 4)) lines.push(`   • ${esc(t.provider)}: ${fmt(t.input)} in / ${fmt(t.output)} out${t.thinking ? ` (+${fmt(t.thinking)} thinking)` : ''}`);
  }
  if (d.testTokens?.calls) lines.push(`🧪 Test AI tab: ${fmt(d.testTokens.input)} in / ${fmt(d.testTokens.output)} out`);
  if (d.comments && (d.comments.pending || d.comments.posted)) lines.push(`💬 Comment replies: ${fmt(d.comments.posted)} posted · ${fmt(d.comments.pending)} waiting for you`);
  if (d.topicsLeft != null) lines.push(`🗂 Topics left in the queue: <b>${fmt(d.topicsLeft)}</b>${d.topicsLeft < 5 ? ' (refilling automatically)' : ''}`);
  if (d.nextSlots?.length) lines.push(`🗓 Next Autopilot videos: ${d.nextSlots.map(esc).join(', ')}`);
  return lines.join('\n');
}
