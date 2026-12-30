// Fact Videos tab (28 Dec 2026): the MoneyPrinterTurbo-style fact videos in one place, so
// every step is visible: what is ready, each fact profile's own settings, a live stock-clip
// search, and what every scene of the recent fact videos used (search words, clip, source).
import {useEffect, useState} from 'react';

const STEPS = [
  ['Topic', 'Next topic from the profile\'s queue (refilled with fact topics automatically), or the one you type.'],
  ['Fact script', 'The script AI writes 4–6 true, well-known facts in spoken Hindi: each with why or how, and an everyday comparison. The most surprising fact comes last. Each scene also gets a short English search phrase for its clip.'],
  ['Fact check', 'A reviewer AI checks every fact is true, explained simply, not repeated and free of grammar mistakes (its own check, not the story check). A false or doubtful fact fails the script; it is then fixed or rewritten. Or choose “Simple, like MoneyPrinterTurbo”: no AI check.'],
  ['Stock clips', 'For every scene the phrase is searched on Pexels / Pixabay (in your order). The best vertical HD clip is downloaded; the same clip is never used twice in one video. No clip fits → an AI picture (if allowed). With “AI pictures only”, no clips are searched and every scene gets an AI picture.'],
  ['Voice & captions', 'The same narration voices, word-by-word captions, music and checks as your story videos.'],
  ['Render & upload', 'Clips are cut or looped to each scene\'s narration, cropped to 9:16, joined, then sent for approval / uploaded like any other video.']
];
const SOURCES = [['pexels,pixabay', 'Pexels, then Pixabay'], ['pixabay,pexels', 'Pixabay, then Pexels'], ['pexels', 'Pexels only'], ['pixabay', 'Pixabay only'], ['ai', 'AI pictures only (no stock clips)']];
const NAME = {pexels: 'Pexels', pixabay: 'Pixabay'};
// 30 Dec 2026: the formats a channel rotates (server: utils/videoFormats.js).
const FORMATS = [['facts', 'रोचक तथ्य · Amazing facts'], ['truths', 'कड़वे सच · Harsh truths'], ['money', 'पैसे की समझ · Money sense'], ['history', 'भारत का इतिहास · History & why'], ['quiz', 'पहेलियाँ · Riddles & quiz']];

function Check({ok, children}) { return <li className={ok ? 'ok' : 'missing'}><span aria-hidden="true">{ok ? '✓' : '✕'}</span> {children}</li>; }

export default function FactVideos({api, storageBase = '', onOpenKeys, onOpenProfile, onOpenVideo}) {
  const [status, setStatus] = useState(null);
  const [pid, setPid] = useState('');
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('octopus underwater');
  const [search, setSearch] = useState(null);
  const [videos, setVideos] = useState([]);
  const [openVideo, setOpenVideo] = useState('');

  async function load() {
    try {
      const s = await api('/facts/status', {}, 0); setStatus(s);
      const facts = s.profiles.filter(p => p.videoStyle === 'facts');
      const keep = s.profiles.find(p => p.id === pid);
      const pick = keep || facts[0] || null;
      if (pick && pick.id !== pid) setPid(pick.id);
      const v = await api('/facts/videos', {}, 0); setVideos(v.videos || []);
    } catch (e) { setMsg(e.message); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const profile = status?.profiles.find(p => p.id === pid) || null;
  useEffect(() => {
    if (!profile) { setForm(null); return; }
    setForm({niche: profile.niche || '', formats: profile.factVideo?.formats || ['facts'], sources: profile.factVideo?.aiOnly ? 'ai' : (profile.factVideo?.sources || ['pexels', 'pixabay']).join(','), aiFallback: profile.factVideo?.aiFallback !== false, minClipSeconds: profile.factVideo?.minClipSeconds || 4, preferPortrait: profile.factVideo?.preferPortrait !== false, scriptCheck: profile.factVideo?.scriptCheck === 'simple' ? 'simple' : 'fact'});
  }, [pid, status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!profile || !form) return;
    setBusy(true); setMsg('');
    try {
      await api(`/facts/profile/${profile.id}`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({niche: form.niche, factVideo: {formats: form.formats, ...(form.sources === 'ai' ? {aiOnly: true} : {aiOnly: false, sources: form.sources.split(',')}), aiFallback: form.aiFallback, scriptCheck: form.scriptCheck, minClipSeconds: Number(form.minClipSeconds) || 4, preferPortrait: form.preferPortrait}})}, 0);
      setMsg('Fact video settings saved for this profile.'); await load();
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function newTopics() {
    if (!profile || !window.confirm(`Replace ${profile.name}'s whole topic queue with new topics for its formats? The old unused topics are dropped.`)) return;
    setBusy(true); setMsg('');
    try { const r = await api(`/facts/profile/${profile.id}/refill`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({replace: true}), timeoutMs: 180000}, 0); setMsg(`${r.added || 0} new topics made for this profile's formats.`); await load(); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function runSearch() {
    setBusy(true); setSearch(null);
    try { setSearch(await api(`/facts/search?q=${encodeURIComponent(q)}${pid ? `&profileId=${pid}` : ''}`, {}, 0)); }
    catch (e) { setSearch({error: e.message}); } finally { setBusy(false); }
  }

  const keys = status?.keys || {};
  const factProfiles = (status?.profiles || []).filter(p => p.videoStyle === 'facts');
  const anyKey = keys.pexels || keys.pixabay;
  const file = (vid, name) => (name ? `${storageBase}/storage/videos/${vid}/scenes/${encodeURIComponent(name)}` : null);

  return <div className="factTab">
    <section className="card">
      <small className="eyebrow">FACT VIDEOS · MONEYPRINTERTURBO APPROACH</small>
      <h3>How a fact video is made</h3>
      <p className="muted small">Built into this app (MoneyPrinterTurbo itself is a separate Python app that can't run on your server). Story profiles are not affected by anything here.</p>
      <ol className="factSteps">{STEPS.map(([t, d], i) => <li key={t}><b>{i + 1}. {t}</b><span>{d}</span></li>)}</ol>
    </section>

    <section className="card">
      <h3>Ready to make fact videos?</h3>
      {!status ? <p className="muted">Loading…</p> : <ul className="factChecks">
        {profile?.videoStyle === 'facts' && profile.factVideo?.aiOnly && <Check ok>{profile.name}: AI pictures only — no stock keys needed (Cloudflare FLUX pictures for every scene)</Check>}
        <Check ok={keys.pexels}>Pexels API key {keys.pexels ? 'saved' : <>missing — <button className="linkish" onClick={onOpenKeys}>add it in Settings → API keys</button> (free at pexels.com/api)</>}</Check>
        <Check ok={keys.pixabay}>Pixabay API key {keys.pixabay ? 'saved' : <>missing (optional backup) — <button className="linkish" onClick={onOpenKeys}>add it</button></>}</Check>
        <Check ok={factProfiles.length > 0}>{factProfiles.length ? `Fact profiles: ${factProfiles.map(p => p.name).join(', ')}` : <>No profile uses the fact style yet — pick a profile below and set its style to “Fact video”, or <button className="linkish" onClick={() => onOpenProfile?.('')}>create a new profile</button>.</>}</Check>
        {profile && profile.videoStyle === 'facts' && <Check ok={profile.youtube}>{profile.name}: YouTube channel {profile.youtube ? 'connected' : <>not connected — <button className="linkish" onClick={() => onOpenProfile?.(profile.id)}>connect it in the profile</button></>}</Check>}
        {profile && profile.videoStyle === 'facts' && <Check ok={profile.topicsLeft > 0}>{profile.name}: {profile.topicsLeft} topics in the queue{profile.topicsLeft ? '' : ' (new fact topics are added automatically within 15 minutes)'}</Check>}
      </ul>}
    </section>

    <section className="card">
      <div className="row spread"><h3>Fact video settings</h3>
        <select value={pid} onChange={e => setPid(e.target.value)}>{(status?.profiles || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      {!form ? <p className="muted">No profiles yet.</p> : <>
        <p className="muted small">Only for <b>{profile.name}</b> ({profile.language}, up to {profile.durationSec} s). Language, length, voice and Telegram stay in <button className="linkish" onClick={() => onOpenProfile?.(profile.id)}>Channel Profiles</button>.</p>
        <div className="formGrid">
          <fieldset className="field wide factFormats"><span>Video formats (they take turns, one per video)</span><div className="row">{FORMATS.map(([k, name]) => <label key={k} className="row small"><input type="checkbox" checked={form.formats.includes(k)} onChange={e => setForm(f => { const next = e.target.checked ? [...f.formats, k] : f.formats.filter(x => x !== k); return {...f, formats: next.length ? FORMATS.map(x => x[0]).filter(x => next.includes(x)) : f.formats}; })}/> {name}</label>)}</div></fieldset>
          <label className="field"><span>Niche (what the channel is about)</span><input value={form.niche} onChange={e => setForm(f => ({...f, niche: e.target.value}))} placeholder="e.g. Amazing Science facts"/></label>
          <label className="field"><span>Script check</span><select value={form.scriptCheck} onChange={e => setForm(f => ({...f, scriptCheck: e.target.value}))}><option value="fact">Fact check (recommended)</option><option value="simple">Simple, like MoneyPrinterTurbo (no AI check)</option></select></label>
          <label className="field"><span>Clip sources (in order)</span><select value={form.sources} onChange={e => setForm(f => ({...f, sources: e.target.value}))}>{SOURCES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          {form.sources !== 'ai' && <><label className="field"><span>Shortest clip (seconds)</span><input type="number" min="1" max="15" value={form.minClipSeconds} onChange={e => setForm(f => ({...f, minClipSeconds: e.target.value}))}/></label>
          <label className="toggle"><input type="checkbox" checked={form.aiFallback} onChange={e => setForm(f => ({...f, aiFallback: e.target.checked}))}/><span><b>AI picture when no clip fits</b><small>Off: the video stops instead, so you can change that scene's search words.</small></span></label>
          <label className="toggle"><input type="checkbox" checked={form.preferPortrait} onChange={e => setForm(f => ({...f, preferPortrait: e.target.checked}))}/><span><b>Prefer vertical clips</b><small>Landscape clips are cropped to fill 9:16.</small></span></label></>}
        </div>
        <div className="factCheckBox">
          {form.scriptCheck === 'simple'
            ? <p className="small"><b>Simple check:</b> like MoneyPrinterTurbo, the script is used as the AI wrote it. Only the app's own checks run (long enough, not junk). Cheaper and faster, but a wrong fact is not caught.</p>
            : <><p className="small"><b>Fact check:</b> a reviewer AI (a different AI than the writer when you have one, see Settings → Script reviewer) checks every fact video script on these points. <span className="pill status-failed">fails</span> = the script is fixed (up to 2 rounds) or rewritten; <span className="pill">note</span> = improved once if possible, never fails the video.</p>
              <ul className="factCheckList">{(status?.factCheck || []).map(c => <li key={c.id}><span className={`pill ${c.fails ? 'status-failed' : ''}`}>{c.fails ? 'fails' : 'note'}</span> {c.text}</li>)}</ul>
              <p className="muted small">Story videos (Kalyug) use their own, different story check.</p></>}
        </div>
        <div className="row"><button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save fact video settings'}</button><button className="ghost" onClick={newTopics} disabled={busy} title="Use after changing the formats">New topic queue for these formats</button>{msg && <span className="muted small">{msg}</span>}</div>
      </>}
    </section>

    <section className="card">
      <h3>Try a clip search</h3>
      <p className="muted small">What the app would find for a scene's search words (2–4 English words). Nothing is downloaded.</p>
      <div className="row"><input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && runSearch()} placeholder="e.g. lightning storm night"/><button onClick={runSearch} disabled={busy || !anyKey}>Search</button></div>
      {!anyKey && <p className="muted small">Add a Pexels or Pixabay key first.</p>}
      {search?.error && <p className="error">{search.error}</p>}
      {search?.results?.map(r => <div key={r.source} className="factResults">
        <h4>{NAME[r.source]} · “{search.query}”</h4>
        {r.error ? <p className="error small">{r.error}</p> : r.skipped ? <p className="muted small">{r.skipped}</p> : !r.clips.length ? <p className="muted small">No fitting clip (too short, too small or none found).</p> :
          <div className="factClipGrid">{r.clips.map((c, i) => <a key={c.id} className="factClip" href={c.page || c.url} target="_blank" rel="noreferrer">
            {c.thumb ? <img src={c.thumb} alt="" loading="lazy"/> : <div className="factNoThumb">no preview</div>}
            <small>{i === 0 ? '★ would be used · ' : ''}{c.width}×{c.height} · {c.duration}s{c.height > c.width ? ' · vertical' : ' · cropped'}</small>
          </a>)}</div>}
      </div>)}
    </section>

    <section className="card">
      <div className="row spread"><h3>Recent fact videos</h3><button className="ghost small" onClick={load}>Refresh</button></div>
      {!videos.length ? <p className="muted">No fact videos yet. Create one from the Create tab with a fact profile.</p> :
        videos.map(v => <div key={v.id} className="factVideo">
          <button className="factVideoHead" onClick={() => setOpenVideo(openVideo === v.id ? '' : v.id)}>
            <b>{v.title || 'Untitled'}</b><small className="muted"> · {String(v.status).toLowerCase().replace(/_/g, ' ')} · {v.scenes.filter(s => s.kind === 'clip').length}/{v.scenes.length} stock clips{v.scenes.some(s => s.kind === 'ai-picture') ? ` · ${v.scenes.filter(s => s.kind === 'ai-picture').length} AI pictures` : ''}</small>
          </button>
          {openVideo === v.id && <><table className="factScenes"><thead><tr><th>#</th><th>Narration</th><th>Search words</th><th>Used</th></tr></thead><tbody>
            {v.scenes.map(s => <tr key={s.sceneNumber}>
              <td>{s.sceneNumber}</td><td>{s.narration}</td><td><code>{s.stockQuery || '—'}</code></td>
              <td>{s.still ? <img className="factStill" src={file(v.id, s.still)} alt=""/> : null}<div className="small">{s.kind === 'clip' ? <>{NAME[s.source] || 'Stock'} clip{s.width ? ` ${s.width}×${s.height}` : ''}{s.clipSeconds ? `, ${s.clipSeconds}s` : ''} {s.page && <a href={s.page} target="_blank" rel="noreferrer">source ↗</a>} {s.clip && <a href={file(v.id, s.clip)} target="_blank" rel="noreferrer">play ↗</a>}</> : s.kind === 'ai-picture' ? 'AI picture (no clip fitted)' : 'not made yet'}</div></td>
            </tr>)}</tbody></table>
            <button className="ghost small" onClick={() => onOpenVideo?.(v.id)}>Open in Videos</button></>}
        </div>)}
    </section>
  </div>;
}
