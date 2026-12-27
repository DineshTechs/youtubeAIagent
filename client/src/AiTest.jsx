// Test AI tab (26 Dec 2026): try the script, picture and voice AIs through the same stages
// a real video uses, then read the script, look at the pictures or listen to the voice.
// Nothing is saved as a video, nothing is uploaded and the topic queue does not move.
import {useEffect, useRef, useState} from 'react';

const KINDS = [['script', 'Script'], ['pictures', 'Pictures'], ['voice', 'Voice']];
const MODES = [['order', 'Your order (like a real video)'], ['one', 'One AI on its own'], ['each', 'Each AI, one by one (compare)']];
const KIND_OF = {script: 'text', pictures: 'image', voice: 'tts'};
const STATUS_TEXT = {waiting: 'Waiting', running: 'Running', done: 'Done', warning: 'Done, with warnings', failed: 'Failed', skipped: 'Skipped', stopped: 'Stopped'};
const STATUS_PILL = {done: 'status-approved', warning: 'status-awaiting_approval', failed: 'status-failed', running: 'status-assets_generating', stopped: 'status-awaiting_approval'};
const STAGE_MARK = {done: '✓', warning: '!', failed: '✕', running: '…', skipped: '–'};
const secs = ms => (ms == null ? '' : ms < 1000 ? `${ms} ms` : ms < 60000 ? `${Math.round(ms / 100) / 10} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);

function Pill({status}) { return <span className={`pill ${STATUS_PILL[status] || ''}`}>{STATUS_TEXT[status] || status}</span>; }

function Stages({stages}) {
  return <ol className="aiTestStages">{stages.map((s, i) => <li key={i} className={`aiTestStage ${s.status}`}>
    <span className="aiTestMark" aria-hidden="true">{STAGE_MARK[s.status] || '·'}</span>
    <div><b>{s.name}</b>{s.ms ? <small className="muted"> · {secs(s.ms)}</small> : null}{s.detail ? <p>{s.detail}</p> : null}</div>
  </li>)}</ol>;
}

function ScriptResult({out}) {
  const [copied, setCopied] = useState(false);
  const text = out.scenes.map(s => s.narration).join('\n\n');
  const copy = async () => { try { await navigator.clipboard.writeText(`${out.title}\n\n${text}`); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setCopied(false); } };
  return <div className="aiTestOutput">
    <div className="row spread"><h4>{out.title || 'Untitled'}</h4><button className="ghost small" onClick={copy}>{copied ? 'Copied' : 'Copy script'}</button></div>
    <div className="aiTestFacts">
      <span className="chip"><small>Hook</small><b title={out.hook}>{out.hook || '—'}</b></span>
      <span className="chip"><small>Length</small><b>{out.words} words (up to about {out.wordsAllowed} for {out.maxSeconds} s)</b></span>
      <span className="chip"><small>Quality check</small><b>{out.qa ? `${out.qa.pass ? 'Passed' : 'Failed'} (${out.qa.score ?? 'n/a'})` : '—'}</b></span>
    </div>
    {out.qa?.notes?.length ? <ul className="plainList aiTestNotes">{out.qa.notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : null}
    <ol className="aiTestScenes">{out.scenes.map(s => <li key={s.sceneNumber}>
      <div className="row spread"><b>Scene {s.sceneNumber}</b><small className="muted">{s.words} words</small></div>
      <p lang="hi">{s.narration}</p>
      {s.visualPrompt ? <small className="muted">Picture: {s.visualPrompt}</small> : null}
    </li>)}</ol>
  </div>;
}

function PicturesResult({out, fileUrl}) {
  return <div className="aiTestOutput">
    {out.cast?.length ? <p className="muted small">Cast (same look in every picture): {out.cast.map(c => `${c.name}: ${c.look}`).join(' · ')}</p> : null}
    <div className="aiTestPictures">{out.pictures.map(p => <figure key={p.file}>
      {p.provider ? <a href={fileUrl(p.file)} target="_blank" rel="noreferrer"><img src={fileUrl(p.file)} alt={`Scene ${p.sceneNumber} test picture`} loading="lazy"/></a> : <div className="aiTestNoPic">Not made</div>}
      <figcaption>
        <b>Scene {p.sceneNumber}</b>{p.match && !p.match.error ? <span className={`pill ${p.match.ok ? 'status-approved' : 'status-awaiting_approval'}`}>{p.match.score}/10</span> : null}
        <small lang="hi">{p.narration}</small>
        {p.match?.shows ? <small className="muted">Shows: {p.match.shows}</small> : null}
        {p.textCheck ? <small className="muted">Text check: {p.textCheck}</small> : null}
      </figcaption>
      {p.remade ? <div className="aiTestRemade"><small>Remade with a correction: {p.remade.match.score}/10 {p.remade.kept ? '(kept)' : '(first picture kept)'}</small><a href={fileUrl(p.remade.file)} target="_blank" rel="noreferrer"><img src={fileUrl(p.remade.file)} alt={`Scene ${p.sceneNumber} remade picture`} loading="lazy"/></a></div> : null}
      <details><summary className="small muted">Picture prompt</summary><small className="muted">{p.prompt}</small></details>
    </figure>)}</div>
  </div>;
}

function VoiceResult({out, fileUrl}) {
  return <div className="aiTestOutput">
    <audio controls preload="metadata" src={fileUrl(out.file)} className="aiTestAudio"/>
    <p className="muted small">{out.provider}{out.voice ? `, voice ${out.voice}` : ''}{out.seconds ? `, ${Math.round(out.seconds * 10) / 10} s` : ''}</p>
    <p lang="hi">{out.text}</p>
  </div>;
}

export default function AiTest({api, apiBase, profiles = [], defaultProfileId = ''}) {
  const [options, setOptions] = useState(null);
  const [kind, setKind] = useState('script');
  const [seriesId, setSeriesId] = useState(defaultProfileId || '');
  const [mode, setMode] = useState('order');
  const [provider, setProvider] = useState('');
  const [topic, setTopic] = useState('');
  const [skills, setSkills] = useState(true);
  const [scenes, setScenes] = useState(2);
  const [text, setText] = useState('');
  const [fromRun, setFromRun] = useState('');
  const [runs, setRuns] = useState([]);
  const [run, setRun] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);

  const profileList = options?.profiles?.length ? options.profiles : profiles.map(p => ({id: String(p._id), name: p.name}));
  const kindOptions = options?.[KIND_OF[kind]] || {order: [], providers: []};
  const nameOf = id => kindOptions.providers.find(p => p.id === id)?.name || id;
  const fileUrl = name => `${apiBase}/ai-test/runs/${run?.id}/files/${encodeURIComponent(name)}`;
  const scriptSources = runs.filter(r => r.kind === 'script' && r.status !== 'running').flatMap(r => r.items.map((it, i) => ({value: `${r.id}:${i}`, label: `${new Date(r.startedAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})} · ${it.target.name}${r.topic ? ` · ${r.topic.slice(0, 40)}` : ''}`, ok: it.status === 'done' || it.status === 'warning'}))).filter(x => x.ok);

  async function loadOptions() { try { setOptions(await api('/ai-test/options', {}, 1)); } catch (e) { setError(e.message); } }
  async function loadRuns() { try { setRuns((await api('/ai-test/runs', {}, 1)).runs || []); } catch { /* list is optional */ } }
  async function open(id) {
    try { const r = await api(`/ai-test/runs/${id}`, {}, 1); setRun(r); if (r.status !== 'running') loadRuns(); return r; }
    catch (e) { setError(e.message); return null; }
  }
  useEffect(() => { loadOptions(); loadRuns(); }, []);
  useEffect(() => { if (!seriesId && profileList[0]) setSeriesId(profileList[0].id); }, [profileList.length]);
  useEffect(() => {
    clearInterval(timer.current);
    if (run?.status === 'running') timer.current = setInterval(() => open(run.id), 2500);
    return () => clearInterval(timer.current);
  }, [run?.id, run?.status]);
  useEffect(() => { setProvider(''); }, [kind]);

  function chooseMode(m) { setMode(m); if (kind === 'script') setSkills(m !== 'each'); }

  async function start() {
    setError(''); setBusy(true);
    try {
      const [id, item] = fromRun ? fromRun.split(':') : [];
      const body = {kind, seriesId, mode, provider, topic, skills, scenes, text, fromRun: id ? {id, item: Number(item)} : null};
      const started = await api('/ai-test/runs', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}, 0);
      await open(started.id); loadRuns();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function stop() { try { await api(`/ai-test/runs/${run.id}/stop`, {method: 'POST'}, 0); await open(run.id); } catch (e) { setError(e.message); } }

  const running = run?.status === 'running';
  const canStart = seriesId && !busy && !running && (mode !== 'one' || provider);
  return <div className="stack aiTest">
    <section className="card">
      <div className="cardHead"><div><h3>Test AI</h3><p className="muted small">Runs the same steps as a real video with your real AIs, then shows the result. Nothing is saved as a video, nothing is uploaded, and your topic queue doesn't move. Tests use your AI quota.</p></div></div>
      <div className="segTabs" role="tablist">{KINDS.map(([id, label]) => <button key={id} role="tab" aria-selected={kind === id} className={kind === id ? 'active' : ''} onClick={() => setKind(id)} disabled={running}>{label}</button>)}</div>
      <div className="formGrid">
        <label className="field"><span>Channel profile</span>
          <select value={seriesId} onChange={e => setSeriesId(e.target.value)} disabled={running}>{profileList.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="field"><span>Which AI</span>
          <select value={mode} onChange={e => chooseMode(e.target.value)} disabled={running}>{MODES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
          <small className="fieldHint">{mode === 'order' ? `In order: ${kindOptions.order.map(nameOf).join(' → ') || 'none set up'}; the next one is tried if one fails.` : mode === 'each' ? `Tests ${kindOptions.providers.filter(p => p.configured).length} AIs one after another, each on its own, so you can compare them.` : 'Only this AI, with no backups.'}</small></label>
        {mode === 'one' ? <label className="field"><span>AI to test</span>
          <select value={provider} onChange={e => setProvider(e.target.value)} disabled={running}><option value="">Choose…</option>{kindOptions.providers.map(p => <option key={p.id} value={p.id} disabled={!p.configured}>{p.name}{p.configured ? '' : ' (no key)'}</option>)}</select></label> : null}
        {kind === 'script' ? <>
          <label className="field wide"><span>Topic</span><input value={topic} onChange={e => setTopic(e.target.value)} placeholder="Leave empty for the next topic in your topic queue" disabled={running}/></label>
          <label className="toggle aiTestWide"><input type="checkbox" checked={skills} onChange={e => setSkills(e.target.checked)} disabled={running}/><span className="toggleTrack"><i/></span><span className="toggleText"><b>Include YouTube Skills</b><small className="muted">The 11 skills change only the title and hook, and add a few minutes per AI.</small></span></label>
        </> : null}
        {kind !== 'script' ? <label className="field"><span>Script to use</span>
          <select value={fromRun} onChange={e => setFromRun(e.target.value)} disabled={running}><option value="">Write a quick script first (your script AI order)</option>{scriptSources.map(s => <option key={s.value} value={s.value}>From script test: {s.label}</option>)}</select>
          {kind === 'voice' ? <small className="fieldHint">Used only when the text below is empty: the first two scenes are read.</small> : null}</label> : null}
        {kind === 'pictures' ? <label className="field"><span>Pictures per AI</span>
          <select value={scenes} onChange={e => setScenes(Number(e.target.value))} disabled={running}>{[1, 2, 3].map(n => <option key={n} value={n}>{n} (scene{n > 1 ? `s 1–${n}` : ' 1'})</option>)}</select></label> : null}
        {kind === 'voice' ? <label className="field wide"><span>Text to read</span><textarea value={text} onChange={e => setText(e.target.value)} placeholder="Type or paste a line, or leave empty to read the first two scenes of a script" disabled={running}/></label> : null}
      </div>
      {error ? <p className="videoError">{error}</p> : null}
      <div className="row wrap">
        {running ? <button className="danger" onClick={stop}>Stop test</button> : <button className="primaryLg" onClick={start} disabled={!canStart}>{busy ? 'Starting…' : 'Start test'}</button>}
        {runs.length ? <select className="aiTestRecent" value="" onChange={e => e.target.value && open(e.target.value)} aria-label="Open an earlier test"><option value="">Earlier tests…</option>{runs.map(r => <option key={r.id} value={r.id}>{new Date(r.startedAt).toLocaleString([], {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})} · {r.kind} · {STATUS_TEXT[r.status] || r.status}</option>)}</select> : null}
      </div>
    </section>

    {run ? <section className="stack">
      <div className="row spread"><h3>{KINDS.find(k => k[0] === run.kind)?.[1]} test{run.profile ? ` · ${run.profile.name}` : ''}</h3><Pill status={run.status}/></div>
      {run.error ? <p className="videoError">{run.error}</p> : null}
      {run.items.map(item => <article key={item.key} className="card aiTestItem">
        <div className="cardHead"><div><h4>{item.target.name}</h4>{item.ms ? <small className="muted">{secs(item.ms)}</small> : null}{item.tokens?.calls ? <small className="muted aiTestTokens">Tokens: {Number(item.tokens.input).toLocaleString('en-IN')} in / {Number(item.tokens.output).toLocaleString('en-IN')} out{item.tokens.thinking ? ` (+${Number(item.tokens.thinking).toLocaleString('en-IN')} thinking)` : ''}{item.tokens.neurons ? ` · ≈${Math.round(item.tokens.neurons).toLocaleString('en-IN')} Cloudflare neurons` : ''} · {item.tokens.calls} AI call{item.tokens.calls > 1 ? 's' : ''}</small> : null}</div><Pill status={item.status}/></div>
        {item.status === 'waiting' ? <p className="muted small">Waits for the AI before it.</p> : <Stages stages={item.stages}/>}
        {item.error ? <p className="videoError">{item.error}</p> : null}
        {item.output && run.kind === 'script' ? <ScriptResult out={item.output}/> : null}
        {item.output && run.kind === 'pictures' ? <PicturesResult out={item.output} fileUrl={fileUrl}/> : null}
        {item.output && run.kind === 'voice' ? <VoiceResult out={item.output} fileUrl={fileUrl}/> : null}
        {item.log?.length ? <details><summary className="small muted">AI messages ({item.log.length})</summary><div className="log">{item.log.map((l, i) => <div key={i} className={`logLine ${l.level}`}><em>{new Date(l.at).toLocaleTimeString()}</em><span>{l.message}</span></div>)}</div></details> : null}
      </article>)}
    </section> : null}
  </div>;
}
