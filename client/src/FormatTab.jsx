// One tab per video format (30 Dec 2026): what the format is, which channels make it, its
// queued topics, its quality check, a "make one now" button and its recent videos.
import {useEffect, useState} from 'react';

const STATUS = {AWAITING_APPROVAL: 'Waiting for approval', SCENE_REVIEW: 'Pictures to check', APPROVED: 'Approved', PUBLISHED: 'Published', SCHEDULED: 'Scheduled', FAILED: 'Failed', CANCELLED: 'Cancelled', ASSETS_GENERATING: 'Making pictures', VIDEO_RENDERING: 'Rendering', VIDEO_QA: 'Checking'};
const when = d => (d ? new Date(d).toLocaleString('en-IN', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '');

export default function FormatTab({api, formatKey, onOpenVideo}) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [pid, setPid] = useState('');
  const [topic, setTopic] = useState('');

  async function load() {
    try {
      const j = await api(`/facts/formats/${formatKey}`, {}, 0);
      setData(j);
      setPid(p => (j.profiles.some(x => x.id === p) ? p : (j.profiles.find(x => x.uses) || j.profiles[0])?.id || ''));
    } catch (e) { setMsg(e.message); }
  }
  useEffect(() => { setData(null); setMsg(''); setTopic(''); load(); }, [formatKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const profile = data?.profiles.find(p => p.id === pid);
  async function toggleFormat(p) {
    const next = p.uses ? p.formats.filter(k => k !== formatKey) : [...p.formats, formatKey];
    if (!next.length) { setMsg('A channel needs at least one format.'); return; }
    setBusy(true); setMsg('');
    try {
      await api(`/facts/profile/${p.id}`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({factVideo: {formats: next}})}, 0);
      setMsg(p.uses ? `${p.name} no longer makes this format.` : `${p.name} now makes this format too (the formats take turns). Use "New topic queue" in Fact Videos so its queue has topics for it.`);
      await load();
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function makeNow() {
    if (!profile) return;
    setBusy(true); setMsg('');
    try {
      const j = await api('/agent/generate', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({seriesId: profile.id, topic: topic.trim() || undefined, videoFormat: formatKey})}, 0);
      setMsg(`Started (job ${String(j.jobId).slice(-6)}). It appears in Videos and below when the script is ready.`);
      setTopic('');
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }

  if (!data) return <section className="card"><p className="muted">{msg || 'Loading…'}</p></section>;
  const f = data.format;
  return <div className="stack formatTab">
    <section className="card">
      <h2>{f.nameHi} <span className="muted">· {f.name}</span></h2>
      <p className="muted small">Topics look like: {f.topic}.</p>
      {msg && <p className="formatMsg" role="status">{msg}</p>}
    </section>

    <div className="formatGrid">
      <section className="card">
        <h3>Make one now</h3>
        {!data.profiles.length ? <p className="muted">Create a channel profile first.</p> : <>
          <div className="formGrid">
            <label className="field"><span>Channel</span><select value={pid} onChange={e => setPid(e.target.value)}>{data.profiles.map(p => <option key={p.id} value={p.id}>{p.name} · {p.language}{p.uses ? '' : ' (format not on)'}</option>)}</select></label>
            <label className="field"><span>Topic (optional)</span><input value={topic} onChange={e => setTopic(e.target.value)} placeholder="Empty: the AI picks one"/></label>
          </div>
          <button disabled={busy || !profile} onClick={makeNow}>{busy ? 'Starting…' : `Make a ${f.name.toLowerCase()} video`}</button>
          <p className="muted small">Empty topic: the AI picks a fresh {f.name.toLowerCase()} topic for this channel. Autopilot keeps using the channel's topic queue, with the formats taking turns.</p>
        </>}
      </section>

      <section className="card">
        <h3>Channels</h3>
        <ul className="formatList">{data.profiles.map(p => <li key={p.id}>
          <div><b>{p.name}</b> <span className="muted small">{p.uses ? `makes this format${p.formats.length > 1 ? `, taking turns with ${p.formats.length - 1} other${p.formats.length > 2 ? 's' : ''}` : ''} · ${p.topicsLeft} topic${p.topicsLeft === 1 ? '' : 's'} queued` : 'does not make this format'}{p.youtube ? '' : ' · YouTube not connected'}</span></div>
          <button className={p.uses ? 'ghost small' : 'small'} disabled={busy} onClick={() => toggleFormat(p)}>{p.uses ? 'Turn off' : 'Turn on'}</button>
        </li>)}</ul>
        {profile?.topics?.length ? <><h4>Next topics for {profile.name}</h4><ol className="formatTopics">{profile.topics.slice(0, 8).map((t, i) => <li key={i}>{t}</li>)}</ol></> : null}
      </section>
    </div>

    <section className="card">
      <h3>Quality check for this format</h3>
      <ul className="formatChecks">{f.checks.map(c => <li key={c.id}><b>({c.id})</b> {c.text} {c.fails ? <span className="pill status-failed">fails the script</span> : <span className="pill">note only</span>}</li>)}</ul>
    </section>

    <section className="card">
      <div className="row spread"><h3>Recent {f.name.toLowerCase()} videos</h3><button className="ghost small" onClick={load}>Refresh</button></div>
      {!data.videos.length ? <p className="muted small">None yet.</p> : <table className="usageTable"><thead><tr><th>Made</th><th>Title</th><th>Script check</th><th>Status</th></tr></thead><tbody>
        {data.videos.map(v => <tr key={v.story}><td>{when(v.createdAt)}</td><td>{v.video && onOpenVideo ? <button className="linkish" onClick={() => onOpenVideo(v.video.id)}>{v.title}</button> : v.title}</td><td>{v.score ?? '—'}</td><td>{v.video ? STATUS[v.video.status] || v.video.status : 'Script only'}</td></tr>)}
      </tbody></table>}
    </section>
  </div>;
}
