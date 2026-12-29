// AI Usage tab (29 Dec 2026): every token and Cloudflare neuron the app used, in one place —
// per day, per AI, per task, per profile, per video, Test tab, and every recent call.
import {useEffect, useState} from 'react';

const n = v => Math.round(Number(v) || 0).toLocaleString('en-IN');
const RANGES = [[1, 'Last 24 hours'], [7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']];
const time = d => new Date(d).toLocaleString('en-IN', {timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
const dayLabel = d => new Date(`${d}T12:00:00+05:30`).toLocaleDateString('en-IN', {day: 'numeric', month: 'short', weekday: 'short'});

function T({head, rows, empty = 'Nothing in this period.'}) {
  if (!rows.length) return <p className="muted small">{empty}</p>;
  return <div className="tableWrap"><table className="usageTable"><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}
const nums = r => [n(r.calls), n(r.input), n(r.output), r.thinking ? n(r.thinking) : '—', r.neurons ? `≈${n(r.neurons)}` : '—'];
const NUM_HEAD = ['Calls', 'Input tokens', 'Output tokens', 'Thinking', 'Neurons'];

export default function AiUsageTab({api, profiles = [], onOpenVideo}) {
  const [days, setDays] = useState(7);
  const [pid, setPid] = useState('');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  async function load() {
    setBusy(true); setErr('');
    try { setData(await api(`/ai-usage/report?days=${days}${pid ? `&profileId=${pid}` : ''}`, {}, 0)); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  useEffect(() => { load(); }, [days, pid]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = data?.totals || {};
  const cf = data?.cloudflareToday;
  const cfPct = cf ? Math.min(100, Math.round(cf.neurons / cf.free * 100)) : 0;
  const maxDay = Math.max(1, ...(data?.byDay || []).map(d => d.input + d.output));
  const maxNeur = Math.max(1, ...(data?.byDay || []).map(d => d.neurons));
  const recent = (data?.recent || []).slice(0, showAll ? 150 : 30);

  return <div className="usageTab">
    <section className="card">
      <div className="row spread">
        <div><small className="eyebrow">AI USAGE</small><h3>Tokens and neurons</h3></div>
        <div className="row">
          <select value={days} onChange={e => setDays(Number(e.target.value))}>{RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select value={pid} onChange={e => setPid(e.target.value)}><option value="">All profiles</option>{profiles.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}</select>
          <button className="ghost" onClick={load} disabled={busy}>{busy ? 'Loading…' : 'Refresh'}</button>
        </div>
      </div>
      <div className="usageExplain small">
        <p><b>Tokens</b> are counted from each AI's own answer: <b>input</b> = what the app sent (instructions + script), <b>output</b> = what the AI wrote, <b>thinking</b> = extra output some AIs use to reason (billed as output).</p>
        <p><b>Neurons</b> are Cloudflare's unit for its pictures, speech-to-text and text AIs. Cloudflare doesn't report them per call, so the app works them out from Cloudflare's published rates (shown with ≈). <b>10,000 a day are free</b> for your whole Cloudflare account; after that $0.011 per 1,000.</p>
      </div>
      {err && <p className="error">{err}</p>}
    </section>

    {cf && <section className="card">
      <h3>Cloudflare today (free allowance)</h3>
      <div className="usageMeter"><div className={`usageMeterFill ${cfPct >= 100 ? 'over' : cfPct >= 80 ? 'warn' : ''}`} style={{width: `${cfPct}%`}}/></div>
      <p className="small"><b>≈{n(cf.neurons)}</b> of {n(cf.free)} free neurons used ({cfPct}%) over {n(cf.calls)} calls, all profiles and tests together.
        {cf.neurons > cf.free ? <> ≈{n(cf.neurons - cf.free)} over the free amount ≈ ${((cf.neurons - cf.free) * 0.011 / 1000).toFixed(3)}.</> : <> About {n(Math.floor((cf.free - cf.neurons) / 160))} more FLUX klein pictures fit today.</>}
        {' '}Resets {time(cf.resetsAt)} (5:30 AM India time).</p>
    </section>}

    {data && <>
      <section className="card">
        <h3>Totals · {RANGES.find(r => r[0] === days)?.[1].toLowerCase()}{pid ? ` · ${profiles.find(p => p._id === pid)?.name || ''}` : ''}</h3>
        <div className="statGrid">
          <div className="stat"><small>AI calls</small><strong>{n(t.calls)}</strong></div>
          <div className="stat"><small>Input tokens</small><strong>{n(t.input)}</strong></div>
          <div className="stat"><small>Output tokens</small><strong>{n(t.output)}</strong></div>
          <div className="stat"><small>Thinking tokens</small><strong>{n(t.thinking)}</strong></div>
          <div className="stat"><small>Cloudflare neurons</small><strong>≈{n(t.neurons)}</strong></div>
          <div className="stat"><small>Videos</small><strong>{n(data.byVideo.length)}</strong></div>
        </div>
        {data.byVideo.length > 0 && <p className="muted small">Per video on average: {n(t.input / Math.max(1, data.byVideo.length))} input · {n(t.output / Math.max(1, data.byVideo.length))} output tokens · ≈{n(t.neurons / Math.max(1, data.byVideo.length))} neurons (Test tab and background jobs included in the totals).</p>}
      </section>

      <section className="card">
        <h3>Per day (India time)</h3>
        {!data.byDay.length ? <p className="muted small">Nothing in this period.</p> : <div className="usageDays">{data.byDay.map(d => <div key={d.day} className="usageDay">
          <span className="usageDayLabel">{dayLabel(d.day)}</span>
          <span className="usageBars"><i className="tok" style={{width: `${(d.input + d.output) / maxDay * 100}%`}}/><i className="neu" style={{width: `${d.neurons / maxNeur * 100}%`}}/></span>
          <span className="small">{n(d.input)} in · {n(d.output)} out · ≈{n(d.neurons)} neurons · {n(d.calls)} calls</span>
        </div>)}</div>}
        <p className="muted small"><i className="legend tok"/> tokens (input + output) <i className="legend neu"/> neurons</p>
      </section>

      <section className="card"><h3>By AI and model</h3>
        <T head={['AI · model', ...NUM_HEAD]} rows={data.byProvider.map(r => [`${r.provider}${r.model ? ` · ${r.model}` : ''}`, ...nums(r)])}/></section>

      <section className="card"><h3>By task</h3>
        <p className="muted small">Script = writing; Story plan / Quality check / YouTube Skills / Picture plan / Pictures / Picture check / Voice check = the other steps of a video.</p>
        <T head={['Task', ...NUM_HEAD]} rows={data.byTask.map(r => [r.task, ...nums(r)])}/></section>

      <section className="card"><h3>By profile</h3>
        <T head={['Profile', ...NUM_HEAD]} rows={data.byProfile.map(r => [r.name, ...nums(r)])}/></section>

      <section className="card"><h3>By video</h3>
        <p className="muted small">Every run of a video added together (first try, retries, scene changes).</p>
        <T head={['Video', 'Profile', ...NUM_HEAD, '']} rows={data.byVideo.map(r => [<span key="t"><b>{r.title}</b><br/><small className="muted">{String(r.status).toLowerCase().replace(/_/g, ' ')} · {time(r.last)}</small></span>, r.profile || '—', ...nums(r), <button key="o" className="ghost small" onClick={() => onOpenVideo?.(r.videoId)}>Open</button>])} empty="No videos in this period."/></section>

      <section className="card"><h3>Test AI tab</h3>
        {data.tests.calls ? <p className="small">{n(data.tests.runs)} test runs · {n(data.tests.calls)} calls · {n(data.tests.input)} input · {n(data.tests.output)} output tokens{data.tests.neurons ? ` · ≈${n(data.tests.neurons)} neurons` : ''}.</p> : <p className="muted small">No tests in this period.</p>}</section>

      <section className="card"><div className="row spread"><h3>Recent AI calls</h3>{(data.recent || []).length > 30 && <button className="ghost small" onClick={() => setShowAll(v => !v)}>{showAll ? 'Show fewer' : `Show all ${data.recent.length}`}</button>}</div>
        <T head={['When', 'For', 'Task', 'AI · model', 'Input', 'Output', 'Thinking', 'Neurons']} rows={recent.map(r => [time(r.at), <span key="w">{r.where}{r.profile ? <small className="muted"> · {r.profile}</small> : null}</span>, <span key="k" title={r.label}>{r.task}</span>, `${r.provider}${r.model ? ` · ${r.model}` : ''}`, r.input ? n(r.input) : '—', r.output ? n(r.output) : '—', r.thinking ? n(r.thinking) : '—', r.neurons ? `≈${n(r.neurons)}` : '—'])}/></section>
    </>}
  </div>;
}
