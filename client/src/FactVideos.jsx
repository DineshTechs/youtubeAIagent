// Channel formats tab (28 Dec 2026, reorganised 30 Dec 2026): for each channel, which video
// formats it makes, how pictures are made and how scripts are checked; then readiness, how a
// video is made, a stock-clip search (only when clips are used) and recent videos per scene.
import {useEffect, useState} from 'react';

const STEPS = [
  ['Topic and format', 'The next topic in the channel\'s queue (each topic is tagged with its format, and the formats take turns), or the one you type on a format\'s tab.'],
  ['Script', 'The script AI writes it with that format\'s rules: true facts explained simply, harsh truths with everyday examples, money points with rupee examples, history answers, or 3 riddles with a countdown; viewers write the answers in the comments.'],
  ['Script check', 'A reviewer AI checks it with that format\'s 7 points. A failed point means the script is fixed (up to 2 rounds) or written again.'],
  ['Pictures', 'An AI picture for every scene (or a stock clip, if you choose clips and have a key).'],
  ['Voice & captions', 'Narration voice, word-by-word captions, music and the narration check.'],
  ['Render & upload', 'Clips are cut or looped to each scene\'s narration, cropped to 9:16, joined, then sent for approval / uploaded like any other video.']
];
const SOURCES = [['pexels,pixabay', 'Pexels, then Pixabay'], ['pixabay,pexels', 'Pixabay, then Pexels'], ['pexels', 'Pexels only'], ['pixabay', 'Pixabay only'], ['ai', 'AI pictures only (no stock clips)']];
const NAME = {pexels: 'Pexels', pixabay: 'Pixabay'};
// 30 Dec 2026: the formats a channel rotates (server: utils/videoFormats.js).
// Default ending lines (server: utils/videoFormats.js).
const CTA_DEFAULTS = {facts: 'ऐसे ही रोचक तथ्यों के लिए चैनल को सब्सक्राइब करें', truths: 'ज़िंदगी की ऐसी ही कड़वी सच्चाइयों के लिए चैनल को सब्सक्राइब करें', money: 'पैसे की ऐसी ही काम की बातों के लिए चैनल को सब्सक्राइब करें', history: 'ऐसे ही "ऐसा क्यों?" के जवाबों के लिए चैनल को सब्सक्राइब करें', quiz: 'रोज़ नई पहेलियों के लिए चैनल को सब्सक्राइब करें, और अपने जवाब कमेंट में ज़रूर लिखिए'};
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
    setForm({niche: profile.niche || '', formats: profile.factVideo?.formats || ['facts'], photoFormats: profile.factVideo?.photoFormats || ['history', 'facts'], ctas: {...(profile.factVideo?.ctas || {})}, sources: profile.factVideo?.aiOnly ? 'ai' : (profile.factVideo?.sources || ['pexels', 'pixabay']).join(','), aiFallback: profile.factVideo?.aiFallback !== false, minClipSeconds: profile.factVideo?.minClipSeconds || 4, preferPortrait: profile.factVideo?.preferPortrait !== false, scriptCheck: profile.factVideo?.scriptCheck === 'simple' ? 'simple' : 'fact'});
  }, [pid, status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!profile || !form) return;
    setBusy(true); setMsg('');
    try {
      await api(`/facts/profile/${profile.id}`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({niche: form.niche, factVideo: {formats: form.formats, photoFormats: form.photoFormats, ctas: form.ctas, ...(form.sources === 'ai' ? {aiOnly: true} : {aiOnly: false, sources: form.sources.split(',')}), aiFallback: form.aiFallback, scriptCheck: form.scriptCheck, minClipSeconds: Number(form.minClipSeconds) || 4, preferPortrait: form.preferPortrait}})}, 0);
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
    const anyKey = keys.pexels || keys.pixabay;
  const file = (vid, name) => (name ? `${storageBase}/storage/videos/${vid}/scenes/${encodeURIComponent(name)}` : null);

  const usingClips = form && form.sources !== 'ai';
  return <div className="factTab">
    <section className="card">
      <div className="row spread"><div><h3>Channel formats &amp; pictures</h3><p className="muted small">Pick a channel, choose which formats it makes (they take turns, one per video), how its pictures are made and how its scripts are checked. Each format also has its own tab in the menu.</p></div>
        <label className="field"><span>Channel</span><select value={pid} onChange={e => setPid(e.target.value)}>{(status?.profiles || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
      {!form ? <p className="muted">{status ? 'No channel profiles yet.' : 'Loading…'}</p> : <>
        <div className="formSection"><h4>1. Formats</h4>
          <div className="row factFormats">{FORMATS.map(([k, name]) => <label key={k} className="row small"><input type="checkbox" checked={form.formats.includes(k)} onChange={e => setForm(f => { const next = e.target.checked ? [...f.formats, k] : f.formats.filter(x => x !== k); return {...f, formats: next.length ? FORMATS.map(x => x[0]).filter(x => next.includes(x)) : f.formats}; })}/> {name}</label>)}</div>
          <p className="muted small">After changing the formats, press <b>New topic queue</b> below so the queue has topics for each of them.</p>
          <div className="factCtas"><b className="small">Ending line for each format</b>
            {FORMATS.filter(([k]) => form.formats.includes(k)).map(([k, name]) => <label key={k} className="field"><span>{name}</span><input value={form.ctas[k] || ''} placeholder={CTA_DEFAULTS[k]} onChange={e => setForm(f => ({...f, ctas: {...f.ctas, [k]: e.target.value}}))}/></label>)}
            <p className="muted small">The last line of every video of that format. Empty = the line shown in grey.</p>
          </div>
          <label className="field"><span>What the channel is about (used for topics)</span><input value={form.niche} onChange={e => setForm(f => ({...f, niche: e.target.value}))} placeholder="e.g. कड़वे सच, पैसे की समझ, भारत का इतिहास और पहेलियाँ"/></label>
        </div>
        <div className="formSection"><h4>2. Pictures</h4>
          <div className="formGrid">
            <label className="field"><span>Where pictures come from</span><select value={form.sources} onChange={e => setForm(f => ({...f, sources: e.target.value}))}>{[...SOURCES].sort((a, b) => (a[0] === 'ai' ? -1 : b[0] === 'ai' ? 1 : 0)).map(([v, t]) => <option key={v} value={v}>{v === 'ai' ? 'AI pictures for every scene (recommended)' : `Stock clips: ${t}`}</option>)}</select></label>
            {usingClips && <label className="field"><span>Shortest clip (seconds)</span><input type="number" min="1" max="15" value={form.minClipSeconds} onChange={e => setForm(f => ({...f, minClipSeconds: e.target.value}))}/></label>}
          </div>
          <div className="factPhotos"><b className="small">Real photos from Unsplash for</b>
            <div className="row factFormats">{FORMATS.filter(([k]) => form.formats.includes(k)).map(([k, name]) => <label key={k} className="row small"><input type="checkbox" checked={form.photoFormats.includes(k)} onChange={e => setForm(f => ({...f, photoFormats: e.target.checked ? [...f.photoFormats, k] : f.photoFormats.filter(x => x !== k)}))}/> {name}</label>)}</div>
            <p className="muted small">{status?.keys?.unsplash ? 'Unsplash key saved. ' : <>No Unsplash key yet: <button className="linkish" onClick={onOpenKeys}>add it in Settings → API keys</button> (free at unsplash.com/developers). </>}Each scene of these formats gets a real photo when one fits, otherwise the picture above. Photographers are credited in the YouTube description. A new key allows 50 searches an hour (about 4 videos).</p>
          </div>
          {usingClips && <div className="row"><label className="toggle"><input type="checkbox" checked={form.aiFallback} onChange={e => setForm(f => ({...f, aiFallback: e.target.checked}))}/><span><b>AI picture when no clip fits</b><small>Off: the video stops instead.</small></span></label>
            <label className="toggle"><input type="checkbox" checked={form.preferPortrait} onChange={e => setForm(f => ({...f, preferPortrait: e.target.checked}))}/><span><b>Prefer vertical clips</b><small>Landscape clips are cropped to 9:16.</small></span></label></div>}
          {usingClips && !anyKey && <p className="formatMsg">No Pexels or Pixabay key is saved, so every scene falls back to an AI picture. <button className="linkish" onClick={onOpenKeys}>Add a key</button> or choose AI pictures.</p>}
        </div>
        <div className="formSection"><h4>3. Script check</h4>
          <label className="field"><span>How scripts are checked</span><select value={form.scriptCheck} onChange={e => setForm(f => ({...f, scriptCheck: e.target.value}))}><option value="fact">AI check with each format's own points (recommended)</option><option value="simple">No AI check (faster, but a wrong fact is not caught)</option></select></label>
          <p className="muted small">The check points of each format are on that format's tab. A failed point means the script is fixed and checked again; a note is improved once if possible.</p>
        </div>
        <div className="row"><button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button className="ghost" onClick={newTopics} disabled={busy}>New topic queue</button>{msg && <span className="muted small">{msg}</span>}</div>
      </>}
    </section>

    <section className="card">
      <h3>Ready to post?</h3>
      {!status || !profile ? <p className="muted">Loading…</p> : <ul className="factChecks">
        <Check ok={profile.youtube}>YouTube channel {profile.youtube ? 'connected' : <>not connected — <button className="linkish" onClick={() => onOpenProfile?.(profile.id)}>connect it in Channel Profiles</button></>}</Check>
        <Check ok={profile.topicsLeft > 0}>{profile.topicsLeft} topics in the queue{profile.topicsLeft ? '' : ' (new ones are added automatically within 15 minutes)'}</Check>
        <Check ok={profile.factVideo?.aiOnly || anyKey}>{profile.factVideo?.aiOnly ? 'AI pictures for every scene (no stock keys needed)' : anyKey ? 'Stock clip key saved' : 'Stock clips chosen but no key saved'}</Check>
        <li className="muted small">Language, length, voice, Telegram and the posting schedule are in <button className="linkish" onClick={() => onOpenProfile?.(profile.id)}>Channel Profiles</button>.</li>
      </ul>}
    </section>

    <details className="card factMore">
      <summary><h3>How a video is made</h3></summary>
      <ol className="factSteps">{STEPS.map(([t, d], i) => <li key={t}><b>{i + 1}. {t}</b><span>{d}</span></li>)}</ol>
    </details>

    {usingClips && <details className="card factMore">
      <summary><h3>Try a stock clip search</h3></summary>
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
    </details>}

    <details className="card factMore">
      <summary><h3>Recent videos: picture of every scene</h3></summary>
      <div className="row"><button className="ghost small" onClick={load}>Refresh</button></div>
      {!videos.length ? <p className="muted">No videos yet.</p> :
        videos.map(v => <div key={v.id} className="factVideo">
          <button className="factVideoHead" onClick={() => setOpenVideo(openVideo === v.id ? '' : v.id)}>
            <b>{v.title || 'Untitled'}</b><small className="muted"> · {String(v.status).toLowerCase().replace(/_/g, ' ')} · {v.scenes.filter(s => s.kind === 'ai-picture').length} AI pictures{v.scenes.some(s => s.kind === 'photo') ? ` · ${v.scenes.filter(s => s.kind === 'photo').length} real photos` : ''}{v.scenes.some(s => s.kind === 'clip') ? ` · ${v.scenes.filter(s => s.kind === 'clip').length} stock clips` : ''}</small>
          </button>
          {openVideo === v.id && <><table className="factScenes"><thead><tr><th>#</th><th>Narration</th><th>Search words</th><th>Used</th></tr></thead><tbody>
            {v.scenes.map(s => <tr key={s.sceneNumber}>
              <td>{s.sceneNumber}</td><td>{s.narration}</td><td><code>{s.stockQuery || '—'}</code></td>
              <td>{s.still ? <img className="factStill" src={file(v.id, s.still)} alt=""/> : null}<div className="small">{s.kind === 'photo' ? <>Unsplash photo{s.photo?.author ? ` by ${s.photo.author}` : ''} {s.photo?.page && <a href={s.photo.page} target="_blank" rel="noreferrer">source ↗</a>}</> : s.kind === 'clip' ? <>{NAME[s.source] || 'Stock'} clip{s.width ? ` ${s.width}×${s.height}` : ''}{s.clipSeconds ? `, ${s.clipSeconds}s` : ''} {s.page && <a href={s.page} target="_blank" rel="noreferrer">source ↗</a>} {s.clip && <a href={file(v.id, s.clip)} target="_blank" rel="noreferrer">play ↗</a>}</> : s.kind === 'ai-picture' ? 'AI picture' : 'not made yet'}</div></td>
            </tr>)}</tbody></table>
            <button className="ghost small" onClick={() => onOpenVideo?.(v.id)}>Open in Videos</button></>}
        </div>)}
    </details>
  </div>;
}
