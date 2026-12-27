// Analytics → AI token usage (26 Dec 2026): input / output tokens of every AI call, as the
// AI APIs counted them, by AI and model, by task and by video.
import {useEffect, useState} from 'react';

const PERIODS = [[1, 'Last 24 hours'], [7, 'Last 7 days'], [30, 'Last 30 days']];
const n = v => Number(v || 0).toLocaleString('en-IN');

function Table({head, rows}) {
  return <div className="tableWrap"><table className="table aiUsageTable"><thead><tr>{head.map((h, i) => <th key={i} className={i ? 'num' : ''}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c}</td>)}</tr>)}</tbody></table></div>;
}

export default function AiUsageCard({api}) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    api(`/ai-usage?days=${days}`, {}, 1).then(d => { if (live) setData(d); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [days]);
  const t = data?.totals;
  const cells = r => [n(r.calls), n(r.input), n(r.output), r.thinking ? n(r.thinking) : '—', r.neurons ? `≈${n(r.neurons)}` : '—'];
  return <section className="card aiUsage">
    <div className="cardHead">
      <div><span className="eyebrow">AI USE</span><h3>AI token usage</h3><p className="muted small">Input and output tokens of every AI call, as each AI's API counted them. Thinking tokens are extra output some AIs use to reason. Cloudflare counts “neurons” instead (pictures, speech-to-text, its text AIs): worked out from its published rates; 10,000 a day are free.</p></div>
      <select value={days} onChange={e => setDays(Number(e.target.value))} aria-label="Period">{PERIODS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select>
    </div>
    {error ? <p className="videoError">{error}</p> : null}
    {!data && !error ? <p className="muted small">Loading…</p> : null}
    {t ? <>
      <div className="statGrid aiUsageTotals">
        <div className="stat"><small>AI calls</small><strong>{n(t.calls)}</strong></div>
        <div className="stat"><small>Input tokens</small><strong>{n(t.input)}</strong></div>
        <div className="stat"><small>Output tokens</small><strong>{n(t.output)}</strong></div>
        <div className="stat"><small>Thinking tokens</small><strong>{n(t.thinking)}</strong></div>
        <div className="stat"><small>Cloudflare neurons</small><strong>≈{n(t.neurons)}</strong></div>
      </div>
      {t.calls ? <>
        <h4 className="subHead">By AI</h4>
        <Table head={['AI and model', 'Calls', 'Input', 'Output', 'Thinking', 'Neurons']} rows={data.byProvider.map(r => [`${r.provider}${r.model ? ` · ${r.model}` : ''}`, ...cells(r)])}/>
        <h4 className="subHead">By task</h4>
        <Table head={['Task', 'Calls', 'Input', 'Output', 'Thinking', 'Neurons']} rows={data.byTask.map(r => [r.task, ...cells(r)])}/>
        {data.byVideo.length ? <><h4 className="subHead">By video (latest)</h4>
          <Table head={['Video', 'Calls', 'Input', 'Output', 'Thinking', 'Neurons']} rows={data.byVideo.map(r => [r.title, ...cells(r)])}/></> : null}
        {data.tests.calls ? <p className="muted small">Test AI tab: {n(data.tests.calls)} calls, {n(data.tests.input)} input and {n(data.tests.output)} output tokens{data.tests.neurons ? `, ≈${n(data.tests.neurons)} neurons` : ''}.</p> : null}
      </> : <p className="muted small">No AI calls recorded in this period yet. Counting starts with this update; earlier videos have no token data.</p>}
    </> : null}
  </section>;
}

// Video details → Overview (27 Dec 2026): this video's AI use — every attempt, by task and by AI.
export function VideoAiUsage({usage}) {
  if (!usage?.totals?.calls) return <div className="videoAiUsage"><h4>AI use</h4><p className="muted small">No AI use recorded for this video (made before counting started, or nothing ran yet).</p></div>;
  const t = usage.totals;
  const cells = r => [n(r.calls), n(r.input), n(r.output), r.neurons ? `≈${n(r.neurons)}` : '—'];
  return <div className="videoAiUsage">
    <h4>AI use</h4>
    <div className="statGrid aiUsageTotals">
      <div className="stat"><small>Input tokens</small><strong>{n(t.input)}</strong></div>
      <div className="stat"><small>Output tokens</small><strong>{n(t.output)}</strong></div>
      <div className="stat"><small>Cloudflare neurons</small><strong>≈{n(t.neurons)}</strong></div>
      <div className="stat"><small>AI calls</small><strong>{n(t.calls)}</strong></div>
    </div>
    <p className="muted small">{t.thinking ? `Plus ${n(t.thinking)} thinking tokens. ` : ''}{usage.attempts > 1 ? `Adds up all ${usage.attempts} runs of this video (retries and scene changes). ` : ''}{t.neurons ? `Neurons ≈ $${(t.neurons * 0.011 / 1000).toFixed(3)} after the 10,000 free a day.` : ''}</p>
    {usage.byTask?.length ? <Table head={['Task', 'Calls', 'Input', 'Output', 'Neurons']} rows={usage.byTask.map(r => [r.task, ...cells(r)])}/> : null}
    {usage.byProvider?.length ? <Table head={['AI and model', 'Calls', 'Input', 'Output', 'Neurons']} rows={usage.byProvider.map(r => [`${r.provider}${r.model ? ` · ${r.model}` : ''}`, ...cells(r)])}/> : null}
  </div>;
}
