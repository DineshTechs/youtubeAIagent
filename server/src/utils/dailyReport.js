// Daily Telegram report (27 Dec 2026): pure formatting (no database).
import {esc, REPORT_TIME, normalizeReportTime, parseTimeInput, timeLabel} from '../services/telegram/telegramFormat.js';

export {REPORT_TIME, normalizeReportTime, parseTimeInput, timeLabel};
import {FREE_NEURONS_PER_DAY, neuronUsd} from './neurons.js';
const fmt = n => Number(n || 0).toLocaleString('en-IN');
const delta = (now, before) => before == null || now == null ? '' : ` (${now - before >= 0 ? '+' : ''}${fmt(now - before)} since yesterday)`;

// Local date and HH:MM in the profile's time zone.
export function localNow(timezone = 'Asia/Kolkata', now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(now).map(x => [x.type, x.value]));
  return {day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`};
}
// Due once a day after the report time. A report already sent EARLIER today than the
// report time (e.g. before the time was changed) does not block it (27 Dec 2026).
// lastTime: local HH:MM of the last send (older records: worked out from sentAt).
export function reportDue({timezone, lastDay, lastTime = null, sentAt = null, now = new Date(), at = REPORT_TIME}) {
  const l = localNow(timezone, now);
  at = normalizeReportTime(at) || REPORT_TIME;
  if (l.time < at) return null;
  if (l.day !== lastDay) return l.day;
  const sentTime = lastTime || (sentAt ? localNow(timezone, new Date(sentAt)).time : null);
  return sentTime && sentTime < at ? l.day : null;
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
    const total = tok.reduce((a, t) => ({input: a.input + t.input, output: a.output + t.output, neurons: a.neurons + (t.neurons || 0), calls: a.calls + t.calls}), {input: 0, output: 0, neurons: 0, calls: 0});
    lines.push(`🤖 AI use: <b>${fmt(total.input)}</b> tokens in / <b>${fmt(total.output)}</b> out${total.neurons ? ` · ⚡ <b>≈${fmt(Math.round(total.neurons))}</b> neurons` : ''} over ${fmt(total.calls)} calls`);
    for (const t of tok.slice(0, 5)) lines.push(`   • ${esc(t.provider)}: ${t.input || t.output ? `${fmt(t.input)} in / ${fmt(t.output)} out${t.thinking ? ` (+${fmt(t.thinking)} thinking)` : ''}` : ''}${t.neurons ? `${t.input || t.output ? ' · ' : ''}≈${fmt(Math.round(t.neurons))} neurons` : ''}`);
  }
  for (const v of (d.perVideo || []).slice(0, 5)) lines.push(`   🎬 ${esc(String(v.title).slice(0, 60))}: ${fmt(v.input)} in / ${fmt(v.output)} out${v.neurons ? ` · ≈${fmt(Math.round(v.neurons))} neurons` : ''}`);
  if (d.testTokens?.calls) lines.push(`🧪 Test AI tab: ${fmt(d.testTokens.input)} in / ${fmt(d.testTokens.output)} out${d.testTokens.neurons ? ` · ≈${fmt(Math.round(d.testTokens.neurons))} neurons` : ''}`);
  if (d.cfNeuronsToday) {
    const used = Math.round(d.cfNeuronsToday), over = Math.max(0, used - FREE_NEURONS_PER_DAY);
    lines.push(`⚡ Cloudflare today (all profiles, resets 5:30 AM IST): <b>≈${fmt(used)}</b> of ${fmt(FREE_NEURONS_PER_DAY)} free neurons${over ? ` — ≈${fmt(over)} over, ≈$${neuronUsd(over).toFixed(3)}` : ` (${Math.round(used / FREE_NEURONS_PER_DAY * 100)}%)`}`);
  }
  if (d.comments && (d.comments.pending || d.comments.posted)) lines.push(`💬 Comment replies: ${fmt(d.comments.posted)} posted · ${fmt(d.comments.pending)} waiting for you`);
  if (d.topicsLeft != null) lines.push(`🗂 Topics left in the queue: <b>${fmt(d.topicsLeft)}</b>${d.topicsLeft < 5 ? ' (refilling automatically)' : ''}`);
  if (d.nextSlots?.length) lines.push(`🗓 Next Autopilot videos: ${d.nextSlots.map(esc).join(', ')}`);
  return lines.join('\n');
}
