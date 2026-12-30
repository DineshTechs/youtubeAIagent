// Hindi Story Studio (30 Dec 2026): make original short stories in stages (concept → outline
// → story → checks → scenes), edit every part, export them, keep them in a library and send a
// finished one to the video pipeline. Separate from the Fact Videos tab and from Autopilot.
import {useEffect, useRef, useState} from 'react';

const STAGES = [['concept', 'Concept'], ['outline', 'Outline'], ['write', 'Story'], ['check', 'Checks'], ['scenes', 'Scenes']];
const SECTIONS = [['concept', 'Concept'], ['outline', 'Outline'], ['story', 'Story'], ['validation', 'Validation'], ['characters', 'Characters'], ['scenes', 'Scenes'], ['prompts', 'Image prompts'], ['log', 'Log']];
const STATUS = {queued: 'Queued', generating: 'Being made', ready: 'Ready', 'needs-review': 'Needs review', failed: 'Failed'};
const STATUS_PILL = {queued: 'status-planned', generating: 'status-script_generated', ready: 'status-approved', 'needs-review': 'status-awaiting_approval', failed: 'status-failed'};
const AREA_LABELS = {grammar: 'Grammar', coherence: 'Coherence', logic: 'Logic', continuity: 'Characters', engagement: 'Engagement', hook: 'Hook', pacing: 'Pacing', repetition: 'No repetition', ending: 'Ending', completeness: 'Completeness', category: 'Fits category', duration: 'Fits duration', language: 'Hindi language'};
const EMPTY_CHAR = {name: '', age: '', gender: '', role: '', personality: '', appearance: '', clothing: '', speakingStyle: '', relationships: '', background: ''};
const countWords = t => String(t || '').replace(/[।॥.,!?;:"“”'‘’()\[\]—–-]/g, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
const fmtSec = s => (s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`);
const when = d => (d ? new Date(d).toLocaleString('en-IN', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '');

function Score({label, value}) {
  const v = Number(value);
  if (!Number.isFinite(v)) return null;
  return <div className="studioScore"><span>{label}</span><div className="studioBar"><i className={v >= 85 ? 'good' : v >= 70 ? 'warn' : 'bad'} style={{width: `${Math.max(2, Math.min(100, v))}%`}}/></div><b>{v}</b></div>;
}

export default function StoryStudio({api, apiBase = '/api', onOpenVideo}) {
  const [opts, setOpts] = useState(null);
  const [view, setView] = useState('stories');
  const [stories, setStories] = useState([]);
  const [filter, setFilter] = useState({q: '', category: '', status: '', library: false});
  const [openId, setOpenId] = useState('');
  const [detail, setDetail] = useState(null);
  const [section, setSection] = useState('story');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState({categoryKey: 'moral', language: 'hi', style: 'simple', durationSec: 60, custom: '', audience: '', templateKey: '', structureKey: '', tone: '', endingStyle: 'auto', characterNotes: '', idea: '', count: 1, mode: 'original', classicKey: '', setting: 'modern'});
  const [draft, setDraft] = useState(null);       // editable copy of the open story
  const [instruction, setInstruction] = useState('');
  const [endStyle, setEndStyle] = useState('happy');
  const [sendTo, setSendTo] = useState('');
  const pollRef = useRef(null);

  async function loadOptions() { try { const o = await api('/studio/options'); setOpts(o); } catch (e) { setMsg(e.message); } }
  async function loadStories() {
    try {
      const p = new URLSearchParams();
      if (filter.q) p.set('q', filter.q); if (filter.category) p.set('category', filter.category); if (filter.status) p.set('status', filter.status); if (filter.library) p.set('library', '1');
      const j = await api(`/studio/stories?${p}`); setStories(j.stories || []);
    } catch (e) { setMsg(e.message); }
  }
  async function loadDetail(id = openId, keepDraft = false) {
    if (!id) return;
    try {
      const j = await api(`/studio/stories/${id}`);
      setDetail(j);
      if (!keepDraft) setDraft(toDraft(j.story));
    } catch (e) { setMsg(e.message); }
  }
  useEffect(() => { loadOptions(); }, []);
  useEffect(() => { loadStories(); }, [filter.category, filter.status, filter.library]);
  useEffect(() => { if (openId) loadDetail(openId); else { setDetail(null); setDraft(null); } }, [openId]);
  // While anything is being made, refresh every 4 s.
  const making = stories.some(s => s.status === 'queued' || s.status === 'generating') || ['queued', 'generating'].includes(detail?.story?.status);
  useEffect(() => {
    clearInterval(pollRef.current);
    if (making) pollRef.current = setInterval(() => { loadStories(); if (openId && ['queued', 'generating'].includes(detail?.story?.status)) loadDetail(openId); }, 4000);
    return () => clearInterval(pollRef.current);
  }, [making, openId, detail?.story?.status]);
  // When a story finishes, load its final text into the editor.
  const lastStatus = useRef('');
  useEffect(() => { const st = detail?.story?.status; if (lastStatus.current && ['queued', 'generating'].includes(lastStatus.current) && !['queued', 'generating'].includes(st)) setDraft(toDraft(detail.story)); lastStatus.current = st || ''; }, [detail?.story?.status]);

  const toDraft = s => ({title: s.title || '', hook: s.hook || '', paragraphs: [...(s.paragraphs || [])], characters: (s.characters || []).map(c => ({...EMPTY_CHAR, ...c, age: c.age ?? ''})), scenes: (s.scenes || []).map(c => ({...c})), tags: (s.tags || []).join(', ')});
  const story = detail?.story;
  const settings = opts?.settings;
  const wpm = settings?.wpm || 135;
  const seconds = Number(form.durationSec === 'custom' ? form.custom : form.durationSec) || 60;
  const category = opts?.categories?.find(c => c.key === form.categoryKey);
  const classicsHere = (opts?.classics || []).filter(c => c.categories.includes(form.categoryKey));
  const selectedClassic = (opts?.classics || []).find(c => c.key === form.classicKey);
  const textDirty = draft && story && (draft.hook !== (story.hook || '') || draft.paragraphs.join('\n\n') !== (story.paragraphs || []).join('\n\n'));
  const dirty = draft && story && (textDirty || draft.title !== (story.title || '') || JSON.stringify(draft.characters) !== JSON.stringify((story.characters || []).map(c => ({...EMPTY_CHAR, ...c, age: c.age ?? ''}))) || JSON.stringify(draft.scenes.map(s => s.imagePrompt)) !== JSON.stringify((story.scenes || []).map(s => s.imagePrompt)) || draft.tags !== (story.tags || []).join(', '));
  const busyStory = !story || ['queued', 'generating'].includes(story.status);

  async function generate(e) {
    e.preventDefault(); setBusy('generate'); setMsg('');
    try {
      const body = {...form, durationSec: seconds}; delete body.custom;
      const j = await api('/studio/stories', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}, 0);
      setMsg(j.stories.length > 1 ? `${j.stories.length} stories queued; they are made one after another.` : 'Story queued. Each stage appears as it finishes.');
      await loadStories(); setOpenId(String(j.stories[0]._id)); setSection('log');
    } catch (err) { setMsg(err.message); } finally { setBusy(''); }
  }
  async function act(name, fn, done) { setBusy(name); setMsg(''); try { const j = await fn(); if (done) setMsg(typeof done === 'function' ? done(j) : done); return j; } catch (err) { setMsg(err.message); return null; } finally { setBusy(''); } }
  const post = (path, body) => api(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body || {}), timeoutMs: 240000}, 0);
  async function aiAction(action, extra = {}, done) {
    if (dirty && !window.confirm('You have unsaved edits. The AI works on the saved text; continue and lose them?')) return;
    const j = await act(action, () => post(`/studio/stories/${story._id}/action`, {action, instruction, ...extra}), done);
    if (j?.story) { setDetail(d => ({...d, story: j.story})); setDraft(toDraft(j.story)); loadStories(); }
  }
  async function saveEdits() {
    const body = {title: draft.title, hook: draft.hook, paragraphs: draft.paragraphs, characters: draft.characters.map(c => ({...c, age: c.age === '' ? undefined : Number(c.age)})), scenes: draft.scenes.map(s => ({sceneNumber: s.sceneNumber, imagePrompt: s.imagePrompt})), tags: draft.tags.split(',').map(t => t.trim()).filter(Boolean)};
    const j = await act('save', () => api(`/studio/stories/${story._id}`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}), 'Saved.');
    if (j?.story) { setDetail(d => ({...d, story: j.story})); setDraft(toDraft(j.story)); loadStories(); }
  }
  async function retry(stage) {
    const j = await act('retry', () => post(`/studio/stories/${story._id}/retry`, stage ? {stage} : {}), j => `Running again from “${STAGES.find(s => s[0] === j.from)?.[1] || j.from}”.`);
    if (j) { setSection('log'); loadDetail(story._id); loadStories(); }
  }
  async function toggleLibrary() {
    const j = await act('library', () => api(`/studio/stories/${story._id}`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({inLibrary: !story.inLibrary})}), story.inLibrary ? 'Removed from the library.' : 'Saved to the library.');
    if (j?.story) { setDetail(d => ({...d, story: j.story})); loadStories(); }
  }
  async function remove() {
    if (!window.confirm(`Delete “${story.title || 'this story'}”? This cannot be undone.`)) return;
    if (await act('delete', () => api(`/studio/stories/${story._id}`, {method: 'DELETE'}), 'Deleted.')) { setOpenId(''); loadStories(); }
  }
  async function send(force = false) {
    if (!sendTo) { setMsg('Pick a channel profile for the video.'); return; }
    setBusy('send'); setMsg('');
    try {
      const j = await post(`/studio/stories/${story._id}/send`, {seriesId: sendTo, force});
      setMsg('Sent to video: pictures, voice and render are being made. You can follow it in Videos.');
      loadDetail(story._id, true);
      if (onOpenVideo && window.confirm('Open the video now?')) onOpenVideo(j.videoId);
    } catch (err) {
      if (/narrates in/.test(err.message) && window.confirm(`${err.message}\n\nSend anyway?`)) { setBusy(''); return send(true); }
      setMsg(err.message);
    } finally { setBusy(''); }
  }
  async function copyScript() {
    const text = [draft.title, '', ...draft.paragraphs].join('\n\n');
    try { await navigator.clipboard.writeText(text); setMsg('Script copied.'); } catch { setMsg('Could not copy; select the text and copy it yourself.'); }
  }
  async function copyText(t) { try { await navigator.clipboard.writeText(t); setMsg('Copied.'); } catch { setMsg('Could not copy.'); } }

  if (!opts) return <section className="card"><h2>Hindi Story Studio</h2><p className="muted">{msg || 'Loading…'}</p></section>;

  return <div className="stack studio">
    <section className="card">
      <div className="row spread">
        <div><h2>Hindi Story Studio</h2><p className="muted small">Original stories, or public-domain classics retold, made in stages: concept, story spine and outline, full story, a critic and a Hindi language check (revised up to {settings.maxRevisions} times below {settings.threshold}/100), then scenes with picture prompts. Edit anything, export it, or send it to a video.</p></div>
        <div className="studioViews" role="tablist">{[['stories', 'Stories'], ['catalog', 'Categories & templates'], ['settings', 'Studio settings']].map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'small' : 'ghost small'} onClick={() => setView(k)}>{l}</button>)}</div>
      </div>
      {msg && <p className="studioMsg" role="status">{msg}</p>}
    </section>

    {view === 'settings' && <StudioSettings opts={opts} api={api} onSaved={s => { setOpts(o => ({...o, settings: s})); setMsg('Studio settings saved.'); }} onError={setMsg}/>}
    {view === 'catalog' && <Catalog opts={opts} api={api} reload={loadOptions} onMsg={setMsg}/>}

    {view === 'stories' && <div className="studioLayout">
      <div className="stack">
        <form className="card" onSubmit={generate}>
          <h3>New story</h3>
          <div className="formGrid">
            <label className="field wide"><span>Story source</span><select value={form.mode} onChange={e => setForm(f => ({...f, mode: e.target.value, classicKey: ''}))}><option value="original">Original story (a classic of the same kind is used as a reference for completeness)</option><option value="adapt">Adapt a classic (public-domain Panchatantra, Jataka, Akbar-Birbal, Aesop…)</option></select></label>
            {form.mode === 'adapt' && <label className="field wide"><span>Classic to adapt</span><select value={form.classicKey} onChange={e => setForm(f => ({...f, classicKey: e.target.value}))}><option value="">{classicsHere.length ? `Any from this category (${classicsHere.length})` : 'Pick one (none in this category)'}</option>{(classicsHere.length ? classicsHere : opts.classics).map(c => <option key={c.key} value={c.key}>{c.titleHi} · {c.title} ({c.source})</option>)}{classicsHere.length > 0 && <optgroup label="Other classics">{opts.classics.filter(c => !classicsHere.includes(c)).map(c => <option key={c.key} value={c.key}>{c.titleHi} · {c.title} ({c.source})</option>)}</optgroup>}</select></label>}
            {form.mode === 'adapt' && <label className="field"><span>Setting</span><select value={form.setting} onChange={e => setForm(f => ({...f, setting: e.target.value}))}><option value="modern">Today's India (people instead of animals and kings)</option><option value="classic">Traditional (as in the original)</option></select></label>}
            {form.mode === 'adapt' && selectedClassic && <p className="muted small field wide">Moral: {selectedClassic.moral}</p>}
            <label className="field"><span>Category</span><select value={form.categoryKey} onChange={e => setForm(f => ({...f, categoryKey: e.target.value}))}>{opts.categories.filter(c => !c.archived).map(c => <option key={c.key} value={c.key}>{c.nameHi ? `${c.nameHi} · ` : ''}{c.name}</option>)}</select></label>
            <label className="field"><span>Language</span><select value={form.language} onChange={e => setForm(f => ({...f, language: e.target.value}))}>{opts.languages.map(l => <option key={l.key} value={l.key}>{l.name}</option>)}</select></label>
            <label className="field"><span>Narration style</span><select value={form.style} onChange={e => setForm(f => ({...f, style: e.target.value}))} disabled={form.language !== 'hi'}><option value="simple">Simple conversational Hindi</option><option value="standard">Standard Hindi</option><option value="hinglish">Hindi with natural Hinglish dialogue</option></select></label>
            <label className="field"><span>Duration</span><select value={String(form.durationSec)} onChange={e => setForm(f => ({...f, durationSec: e.target.value === 'custom' ? 'custom' : Number(e.target.value)}))}>{opts.durations.map(d => <option key={d} value={d}>{fmtSec(d)}</option>)}<option value="custom">Custom…</option></select></label>
            {form.durationSec === 'custom' && <label className="field"><span>Seconds (15–600)</span><input type="number" min="15" max="600" value={form.custom} onChange={e => setForm(f => ({...f, custom: e.target.value}))}/></label>}
            <label className="field"><span>Template</span><select value={form.templateKey} onChange={e => setForm(f => ({...f, templateKey: e.target.value}))}><option value="">Category default{category?.templateKey ? ` (${opts.templates.find(t => t.key === category.templateKey)?.name || category.templateKey})` : ''}</option>{opts.templates.filter(t => !t.archived).map(t => <option key={t.key} value={t.key}>{t.name}</option>)}</select></label>
            <label className="field"><span>Structure</span><select value={form.structureKey} onChange={e => setForm(f => ({...f, structureKey: e.target.value}))}><option value="">Let the AI choose</option>{opts.structures.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
            <label className="field"><span>Ending</span><select value={form.endingStyle} onChange={e => setForm(f => ({...f, endingStyle: e.target.value}))}>{Object.entries(opts.endings).map(([k, v]) => <option key={k} value={k}>{k === 'auto' ? 'Best fit' : v.replace(/^an? /, '').replace(/^./, c => c.toUpperCase())}</option>)}</select></label>
            <label className="field"><span>Target audience</span><input value={form.audience} placeholder="e.g. Hindi viewers 18–35" onChange={e => setForm(f => ({...f, audience: e.target.value}))}/></label>
            <label className="field"><span>Emotional tone</span><input value={form.tone} placeholder={category?.tone || 'e.g. warm, hopeful'} onChange={e => setForm(f => ({...f, tone: e.target.value}))}/></label>
            <label className="field wide"><span>Idea (optional)</span><textarea rows="2" value={form.idea} placeholder="e.g. एक चायवाला जो हर सुबह एक अजनबी को मुफ़्त चाय देता है" onChange={e => setForm(f => ({...f, idea: e.target.value}))}/></label>
            <label className="field wide"><span>Characters (optional)</span><textarea rows="2" value={form.characterNotes} placeholder="e.g. रवि, 24, चायवाला, सफ़ेद कुर्ता; उसकी माँ शांति, 55" onChange={e => setForm(f => ({...f, characterNotes: e.target.value}))}/></label>
            <label className="field"><span>Number of stories</span><select value={form.count} onChange={e => setForm(f => ({...f, count: Number(e.target.value)}))}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
          </div>
          <p className="muted small">About {Math.round(seconds * wpm / 60)} words for {fmtSec(seconds)} at {wpm} words a minute. Each story takes about 6–14 AI calls.</p>
          <button disabled={busy === 'generate' || (form.durationSec === 'custom' && !(Number(form.custom) >= 15)) || (form.mode === 'adapt' && !form.classicKey && !classicsHere.length)}>{busy === 'generate' ? 'Queuing…' : form.count > 1 ? `Generate ${form.count} stories` : 'Generate story'}</button>
        </form>

        <section className="card">
          <div className="row spread"><h3>Stories</h3><label className="row small"><input type="checkbox" checked={filter.library} onChange={e => setFilter(f => ({...f, library: e.target.checked}))}/> Library only</label></div>
          <div className="row nowrap studioFilters">
            <input placeholder="Search title, premise or tag" value={filter.q} onChange={e => setFilter(f => ({...f, q: e.target.value}))} onKeyDown={e => { if (e.key === 'Enter') loadStories(); }}/>
            <select value={filter.category} onChange={e => setFilter(f => ({...f, category: e.target.value}))}><option value="">All categories</option>{opts.categories.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}</select>
            <select value={filter.status} onChange={e => setFilter(f => ({...f, status: e.target.value}))}><option value="">Any status</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          {!stories.length && <p className="muted small">No stories yet. Fill in “New story” and press Generate.</p>}
          <ul className="studioList">{stories.map(s => <li key={s._id}><button className={`studioItem${openId === String(s._id) ? ' active' : ''}`} onClick={() => { setOpenId(String(s._id)); setSection(['queued', 'generating', 'failed'].includes(s.status) ? 'log' : 'story'); }}>
            <b>{s.title || (s.status === 'failed' ? 'Story (failed)' : 'New story…')}</b>
            <span className="row small"><span className={`pill ${STATUS_PILL[s.status] || ''}`}>{STATUS[s.status] || s.status}{s.status === 'generating' && s.currentStage ? `: ${STAGES.find(x => x[0] === s.currentStage)?.[1] || s.currentStage}` : ''}</span>{s.quality?.score != null && <span>{s.quality.score}/100</span>}<span className="muted">{opts.categories.find(c => c.key === s.categoryKey)?.name || s.categoryKey} · {fmtSec(s.durationSec)}</span>{s.inLibrary && <span title="In the library">★</span>}{s.sentToVideo?.videoId && <span title="Sent to video">🎬</span>}</span>
          </button></li>)}</ul>
        </section>
      </div>

      <div className="stack">
        {!story && <section className="card"><h3>Story editor</h3><p className="muted">Open a story from the list, or generate a new one.</p></section>}
        {story && draft && <section className="card studioEditor">
          <div className="row spread">
            <div className="studioTitle"><input aria-label="Title" value={draft.title} onChange={e => setDraft(d => ({...d, title: e.target.value}))} disabled={busyStory}/>
              <span className="row small"><span className={`pill ${STATUS_PILL[story.status] || ''}`}>{STATUS[story.status]}</span>{story.quality?.score != null && <b>{story.quality.score}/100</b>}<span className="muted">{countWords(draft.paragraphs.join(' '))} words · about {fmtSec(Math.round(countWords(draft.paragraphs.join(' ')) * 60 / (story.wpm || wpm)))} · {story.revisions || 0} revision{story.revisions === 1 ? '' : 's'}{story.usage?.calls ? ` · ${story.usage.calls} AI calls, ${(story.usage.input + story.usage.output).toLocaleString('en-IN')} tokens` : ''}</span></span></div>
            <div className="row">
              {dirty && <button className="small" disabled={!!busy} onClick={saveEdits}>{busy === 'save' ? 'Saving…' : 'Save edits'}</button>}
              <button className="ghost small" onClick={copyScript} disabled={!draft.paragraphs.length}>Copy script</button>
              {['json', 'txt', 'csv'].map(f => <a key={f} className="button ghost small studioExport" href={`${apiBase}/studio/stories/${story._id}/export?format=${f}`} download>{f.toUpperCase()}</a>)}
              <button className="ghost small" disabled={busyStory || !!busy} onClick={toggleLibrary}>{story.inLibrary ? '★ In library' : '☆ Save to library'}</button>
              <button className="danger ghost small" disabled={busyStory || !!busy} onClick={remove}>Delete</button>
            </div>
          </div>

          <div className="studioStages">{STAGES.map(([k, l]) => { const st = story.stages?.[k]?.status || 'pending'; return <span key={k} className={`studioStage ${st}`} title={story.stages?.[k]?.error || (story.stages?.[k]?.provider ? `By ${story.stages[k].provider}` : '')}>{st === 'done' ? '✓' : st === 'failed' ? '✕' : st === 'running' ? '…' : '○'} {l}</span>; })}
            {!busyStory && <span className="row small">{story.status === 'failed' && <button className="small" disabled={!!busy} onClick={() => retry()}>Retry failed stage</button>}
              <select aria-label="Run again from" defaultValue="" onChange={e => { if (e.target.value) { retry(e.target.value); e.target.value = ''; } }} disabled={!!busy}><option value="">Run again from…</option>{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></span>}
          </div>
          {story.error && <p className="studioMsg bad">{story.error}</p>}
          {(story.validationStale || story.scenesStale) && !busyStory && <p className="studioMsg warn">The text changed after {story.validationStale && story.scenesStale ? 'the checks and scenes were' : story.validationStale ? 'the checks were' : 'the scenes were'} made. {story.validationStale && <button className="small" disabled={!!busy || dirty} onClick={() => aiAction('check', {}, 'Checked again.')}>{busy === 'check' ? 'Checking…' : 'Check again'}</button>} {story.scenesStale && <button className="small" disabled={!!busy || dirty} onClick={() => aiAction('rebuild-scenes', {}, 'Scenes rebuilt.')}>{busy === 'rebuild-scenes' ? 'Rebuilding…' : 'Rebuild scenes'}</button>}</p>}

          <div className="studioSections" role="tablist">{SECTIONS.map(([k, l]) => <button key={k} role="tab" aria-selected={section === k} className={section === k ? 'small' : 'ghost small'} onClick={() => setSection(k)}>{l}{k === 'validation' && story.quality?.score != null ? ` ${story.quality.score}` : ''}{k === 'scenes' && story.scenes?.length ? ` (${story.scenes.length})` : ''}</button>)}</div>

          {section === 'concept' && <div className="studioSection">{story.concept ? <dl className="studioDl">
            {story.concept.basedOn ? <><dt>Based on</dt><dd>{story.concept.basedOn} — public domain, retold in new words</dd></> : null}<dt>Premise</dt><dd>{story.concept.premise}</dd><dt>Conflict</dt><dd>{story.concept.conflict}</dd><dt>Emotional impact</dt><dd>{story.concept.emotionalImpact || '—'}</dd><dt>Expected ending</dt><dd>{story.concept.expectedEnding}</dd>
            <dt>Category</dt><dd>{opts.categories.find(c => c.key === story.categoryKey)?.name || story.categoryKey}</dd><dt>Template / structure</dt><dd>{opts.templates.find(t => t.key === story.templateKey)?.name || 'Category default'} · {opts.structures.find(s => s.key === story.structureKey)?.name || story.structureKey || '—'}</dd>
            <dt>Settings</dt><dd>{opts.languages.find(l => l.key === story.language)?.name} · {story.style} · {fmtSec(story.durationSec)} (about {story.targetWords} words) · ending: {story.endingStyle}{story.audience ? ` · for ${story.audience}` : ''}{story.tone ? ` · ${story.tone}` : ''}</dd>
            {story.idea && <><dt>Your idea</dt><dd>{story.idea}</dd></>}
          </dl> : <p className="muted">No concept yet.</p>}</div>}

          {section === 'outline' && <div className="studioSection">{story.outline ? <><p><b>Hook:</b> {story.outline.hook}</p>{story.outline.spine && <><h4>Story spine</h4><ol className="studioBeats">{[['onceUponATime', 'Once upon a time'], ['everyDay', 'Every day'], ['oneDay', 'One day'], ['becauseOfThat', 'Because of that'], ['becauseOfThatAgain', 'Because of that'], ['untilFinally', 'Until finally (climax)'], ['everSinceThen', 'Ever since then (new normal)']].map(([k, l]) => <li key={k}><b>{l}</b> {story.outline.spine[k]}</li>)}</ol></>}{story.outline.promises?.length ? <><h4>Set-ups and pay-offs</h4><ul className="studioIssues">{story.outline.promises.map((p, i) => <li key={i}>{p.setup} <span className="muted">→ {p.payoff}</span></li>)}</ul></> : null}<h4>Beats</h4><ol className="studioBeats">{story.outline.beats.map((b, i) => <li key={i}><b>{b.label || b.key}</b> {b.summary}{b.characters?.length ? <span className="muted small"> ({b.characters.join(', ')})</span> : null}</li>)}</ol><button className="ghost small" disabled={busyStory || !!busy} onClick={() => window.confirm('Write the story again from this outline? The current text is replaced.') && retry('write')}>Write the story again from this outline</button></> : <p className="muted">No outline yet.</p>}</div>}

          {section === 'story' && <div className="studioSection">
            {!draft.paragraphs.length ? <p className="muted">{busyStory ? 'The story is being written…' : 'No story text yet.'}</p> : <>
              <label className="field"><span>Hook (the first line)</span><input value={draft.hook} disabled={busyStory} onChange={e => setDraft(d => ({...d, hook: e.target.value}))}/></label>
              <label className="field"><span>Instruction for the AI buttons (optional)</span><input value={instruction} placeholder="e.g. make the dialogue more natural, add a detail about the tea stall" onChange={e => setInstruction(e.target.value)}/></label>
              <div className="row">
                <button className="ghost small" disabled={busyStory || !!busy} onClick={() => aiAction('improve-hook', {}, 'New hook written.')}>{busy === 'improve-hook' ? 'Writing…' : 'Improve the hook'}</button>
                <select aria-label="New ending" value={endStyle} onChange={e => setEndStyle(e.target.value)}>{Object.entries(opts.endings).filter(([k]) => k !== 'auto').map(([k]) => <option key={k} value={k}>{k}</option>)}</select>
                <button className="ghost small" disabled={busyStory || !!busy} onClick={() => aiAction('change-ending', {endingStyle: endStyle}, 'New ending written.')}>{busy === 'change-ending' ? 'Writing…' : 'Change the ending'}</button>
                <button className="ghost small" disabled={busyStory || !!busy} onClick={() => aiAction('shorten', {}, 'Shortened.')}>{busy === 'shorten' ? 'Shortening…' : 'Shorten'}</button>
                <button className="ghost small" disabled={busyStory || !!busy} onClick={() => aiAction('expand', {}, 'Expanded.')}>{busy === 'expand' ? 'Expanding…' : 'Expand'}</button>
              </div>
              {draft.paragraphs.map((p, i) => <div key={i} className="studioPara">
                <textarea rows={Math.max(3, Math.ceil(p.length / 70))} value={p} disabled={busyStory} onChange={e => setDraft(d => ({...d, paragraphs: d.paragraphs.map((x, j) => (j === i ? e.target.value : x))}))}/>
                <div className="row small"><span className="muted">¶ {i + 1} · {countWords(p)} words</span><button className="ghost small" disabled={busyStory || !!busy} onClick={() => aiAction('rewrite-paragraph', {index: i}, `Paragraph ${i + 1} rewritten.`)}>{busy === 'rewrite-paragraph' ? 'Rewriting…' : 'Rewrite with AI'}</button>
                  <button className="ghost small" disabled={busyStory} onClick={() => setDraft(d => ({...d, paragraphs: d.paragraphs.filter((_, j) => j !== i)}))} title="Remove this paragraph">Remove</button></div>
              </div>)}
              <button className="ghost small" disabled={busyStory} onClick={() => setDraft(d => ({...d, paragraphs: [...d.paragraphs, '']}))}>Add a paragraph</button>
              <label className="field"><span>Tags (comma separated)</span><input value={draft.tags} onChange={e => setDraft(d => ({...d, tags: e.target.value}))}/></label>
            </>}
          </div>}

          {section === 'validation' && <div className="studioSection">{story.quality ? <>
            <div className="row spread"><p><b className={story.quality.pass ? 'good' : 'warnText'}>{story.quality.score}/100 — {story.quality.pass ? 'passes' : `below the bar of ${story.quality.threshold}`}</b>{story.quality.penalty ? <span className="muted small"> (includes −{story.quality.penalty} from the app's own checks)</span> : null}</p>
              <button className="ghost small" disabled={busyStory || !!busy || dirty} onClick={() => aiAction('check', {}, 'Checked again.')}>{busy === 'check' ? 'Checking…' : 'Check again'}</button></div>
            <p className="muted small">Score = 70% story critic + 30% Hindi language check, minus the app's own findings; every area must also reach {story.quality.minArea || 0}. An AI score is a guide, not a guarantee of correct grammar or facts.{story.critic?.provider ? ` Critic: ${story.critic.provider}.` : ''}{story.languageCheck?.provider ? ` Language: ${story.languageCheck.provider}.` : ''}</p>
            {story.quality.blocking?.length ? <p className="studioMsg bad">Does not pass: {story.quality.blocking.join(' ')}</p> : null}
            <div className="studioScores">{Object.entries(AREA_LABELS).map(([k, l]) => <Score key={k} label={l} value={story.quality[k]}/>)}</div>
            <h4>Story critic</h4>{story.critic?.issues?.length ? <ul className="studioIssues">{story.critic.issues.map((x, i) => <li key={i}><b>{x.area}</b>{x.where ? <> · “{x.where}”</> : null}: {x.problem}{x.fix ? <span className="muted"> → {x.fix}</span> : null}</li>)}</ul> : <p className="muted small">No problems listed.</p>}
            {story.critic?.strengths?.length ? <p className="small"><b>Strengths:</b> {story.critic.strengths.join(' · ')}</p> : null}
            <h4>Hindi language check</h4>{story.languageCheck?.issues?.length ? <ul className="studioIssues">{story.languageCheck.issues.map((x, i) => <li key={i}><b>{x.type}</b>: “{x.text}” → “{x.fix}”{x.why ? <span className="muted"> ({x.why})</span> : null}</li>)}</ul> : <p className="muted small">No mistakes listed (score {story.languageCheck?.score ?? '—'}).</p>}
            <h4>App's own checks</h4>{story.deterministic?.issues?.length ? <ul className="studioIssues">{story.deterministic.issues.map((x, i) => <li key={i} className={x.severity === 'error' ? 'bad' : ''}><b>{x.type}</b>: {x.message}{x.text ? <span className="muted"> “{x.text}”</span> : null}</li>)}</ul> : <p className="muted small">Nothing found ({story.deterministic?.stats?.words ?? 0} words, {story.deterministic?.stats?.sentences ?? 0} sentences).</p>}
            {detail.validations?.length > 1 && <><h4>Earlier checks</h4><ul className="studioIssues">{detail.validations.map(v => <li key={v._id}>{when(v.createdAt)} · {v.reason}: <b>{v.score}</b>{v.pass ? ' ✓' : ''}</li>)}</ul></>}
          </> : <p className="muted">Not checked yet.</p>}</div>}

          {section === 'characters' && <div className="studioSection">
            <p className="muted small">These are used in every scene's picture prompt, so a person looks the same throughout. Write looks and clothes in English. After changing them, rebuild the scenes.</p>
            {draft.characters.map((c, i) => <fieldset key={i} className="studioChar"><legend>{c.name || `Character ${i + 1}`}</legend><div className="formGrid">
              {[['name', 'Name'], ['age', 'Age'], ['gender', 'Gender'], ['role', 'Role'], ['personality', 'Personality'], ['speakingStyle', 'Speaking style'], ['appearance', 'Appearance (English)'], ['clothing', 'Clothing (English)'], ['relationships', 'Relationships'], ['background', 'Background']].map(([k, l]) => <label key={k} className={`field${['appearance', 'background'].includes(k) ? ' wide' : ''}`}><span>{l}</span><input type={k === 'age' ? 'number' : 'text'} value={c[k] ?? ''} disabled={busyStory} onChange={e => setDraft(d => ({...d, characters: d.characters.map((x, j) => (j === i ? {...x, [k]: e.target.value} : x))}))}/></label>)}
            </div><button className="danger ghost small" disabled={busyStory} onClick={() => setDraft(d => ({...d, characters: d.characters.filter((_, j) => j !== i)}))}>Remove</button></fieldset>)}
            <button className="ghost small" disabled={busyStory || draft.characters.length >= 8} onClick={() => setDraft(d => ({...d, characters: [...d.characters, {...EMPTY_CHAR}]}))}>Add a character</button>
          </div>}

          {section === 'scenes' && <div className="studioSection">
            {!story.scenes?.length ? <p className="muted">No scenes yet.</p> : <ol className="studioScenes">{story.scenes.map(s => <li key={s.sceneNumber}>
              <div className="row spread"><b>Scene {s.sceneNumber}</b><span className="muted small">{s.durationSec} s · {s.cameraAngle || '—'} · {s.mood || '—'}</span></div>
              <p>{s.narration}</p>
              <p className="small"><span className="muted">Who:</span> {(s.charactersPresent || []).join(', ') || '—'} · <span className="muted">Where:</span> {s.location || '—'}{s.background ? ` · ${s.background}` : ''}</p>
              <p className="small"><span className="muted">Picture:</span> {s.visualDescription}</p>
              <button className="ghost small" disabled={busyStory || !!busy || story.scenesStale} onClick={() => aiAction('regenerate-scene', {sceneNumber: s.sceneNumber}, `Scene ${s.sceneNumber}: new picture prompt.`)}>{busy === 'regenerate-scene' ? 'Working…' : 'New picture for this scene'}</button>
            </li>)}</ol>}
          </div>}

          {section === 'prompts' && <div className="studioSection">
            {!draft.scenes.length ? <p className="muted">No scenes yet.</p> : <>
              <div className="row"><button className="ghost small" onClick={() => copyText(draft.scenes.map(s => `Scene ${s.sceneNumber}: ${s.imagePrompt}`).join('\n\n'))}>Copy all prompts</button><span className="muted small">Edit a prompt here, then Save edits. Pictures are 9:16.</span></div>
              {draft.scenes.map((s, i) => <label key={s.sceneNumber} className="field"><span>Scene {s.sceneNumber} <button type="button" className="linkish small" onClick={() => copyText(s.imagePrompt)}>Copy</button></span><textarea rows="4" value={s.imagePrompt || ''} disabled={busyStory} onChange={e => setDraft(d => ({...d, scenes: d.scenes.map((x, j) => (j === i ? {...x, imagePrompt: e.target.value} : x))}))}/></label>)}
            </>}
          </div>}

          {section === 'log' && <div className="studioSection">
            <ul className="studioLog">{[...(story.log || [])].reverse().map((l, i) => <li key={i} className={l.level}><span className="muted small">{when(l.at)}</span> {l.message}</li>)}</ul>
            {detail.history?.length ? <><h4>AI steps</h4><table className="usageTable"><thead><tr><th>When</th><th>Step</th><th>AI</th><th>Result</th><th>Time</th></tr></thead><tbody>{detail.history.map(h => <tr key={h._id}><td>{when(h.createdAt)}</td><td>{h.stage}{h.action ? ` · ${h.action}` : ''}{h.attempt > 1 ? ' (retry)' : ''}</td><td>{h.provider || '—'}</td><td>{h.ok ? '✓' : <span className="bad">{h.error || 'failed'}</span>}</td><td>{h.ms ? `${(h.ms / 1000).toFixed(1)} s` : ''}</td></tr>)}</tbody></table></> : null}
          </div>}

          {!busyStory && story.scenes?.length > 0 && <div className="studioSend">
            <h4>Make a video from this story</h4>
            {story.sentToVideo?.videoId ? <p className="small">Sent {when(story.sentToVideo.at)}. {onOpenVideo && <button className="linkish small" onClick={() => onOpenVideo(String(story.sentToVideo.videoId))}>Open the video</button>}</p> : null}
            <div className="row nowrap"><select value={sendTo} onChange={e => setSendTo(e.target.value)}><option value="">Channel profile (voice, look, upload)…</option>{opts.profiles.filter(p => p.videoStyle !== 'facts').map(p => <option key={p.id} value={p.id}>{p.name} · {p.language}</option>)}</select>
              <button disabled={!!busy || dirty || story.scenesStale || !sendTo} onClick={() => send()}>{busy === 'send' ? 'Sending…' : story.sentToVideo?.videoId ? 'Send again' : 'Send to video'}</button></div>
            <p className="muted small">The story's scenes and picture prompts are used as they are; the profile's voice, captions, music and upload settings make the video. No new script is written.</p>
          </div>}
        </section>}
      </div>
    </div>}
  </div>;
}

function StudioSettings({opts, api, onSaved, onError}) {
  const [s, setS] = useState(opts.settings);
  const [busy, setBusy] = useState(false);
  const configured = opts.providers.filter(p => p.configured);
  async function save() { setBusy(true); try { onSaved(await api('/studio/settings', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(s)})); } catch (e) { onError(e.message); } finally { setBusy(false); } }
  const setStage = (k, patch) => setS(x => ({...x, stages: {...x.stages, [k]: {...x.stages[k], ...patch}}}));
  return <section className="card">
    <h3>Studio settings</h3>
    <div className="formGrid four">
      <label className="field"><span>Quality bar (score out of 100)</span><input type="number" min="50" max="100" value={s.threshold} onChange={e => setS(x => ({...x, threshold: Number(e.target.value)}))}/></label>
      <label className="field"><span>Every area at least</span><input type="number" min="0" max="95" value={s.minArea} onChange={e => setS(x => ({...x, minArea: Number(e.target.value)}))}/></label>
      <label className="field"><span>Automatic revisions (0–3)</span><input type="number" min="0" max="3" value={s.maxRevisions} onChange={e => setS(x => ({...x, maxRevisions: Number(e.target.value)}))}/></label>
      <label className="field"><span>Narration speed (words a minute)</span><input type="number" min="80" max="200" value={s.wpm} onChange={e => setS(x => ({...x, wpm: Number(e.target.value)}))}/></label>
    </div>
    <p className="muted small">A story passes when its score reaches the bar and every area (logic, completeness, hook…) reaches the minimum. Hindi narration is usually 125–145 words a minute. Each revision costs one rewrite and two checks.</p>
    <h4>Which AI does each stage</h4>
    <p className="muted small">“Automatic” uses your Script AI order (Settings → AI providers); the critic and language check use your Script check order, so a different AI reviews the writer. A cheaper model for the concept and a stronger one for writing and checks keeps costs down. The model field is optional (empty = the model set for that AI).</p>
    <table className="usageTable studioStageTable"><thead><tr><th>Stage</th><th>AI</th><th>Model (optional)</th><th>If it fails, try the others</th></tr></thead><tbody>
      {opts.stages.map(({key, label}) => { const st = s.stages[key] || {provider: 'auto'}; const p = opts.providers.find(x => x.id === st.provider); return <tr key={key}><td>{label}</td>
        <td><select value={st.provider} onChange={e => setStage(key, {provider: e.target.value, model: ''})}><option value="auto">Automatic</option>{configured.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
        <td><input value={st.model || ''} disabled={st.provider === 'auto'} placeholder={p?.model || ''} onChange={e => setStage(key, {model: e.target.value})}/></td>
        <td><input type="checkbox" checked={st.fallback !== false} disabled={st.provider === 'auto'} onChange={e => setStage(key, {fallback: e.target.checked})}/></td></tr>; })}
    </tbody></table>
    {!configured.length && <p className="studioMsg warn">No script AI has a key yet. Add one in Settings → AI providers.</p>}
    <button disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save Studio settings'}</button>
  </section>;
}

function Catalog({opts, api, reload, onMsg}) {
  const [cat, setCat] = useState(null);   // category being edited (or new)
  const [tpl, setTpl] = useState(null);   // template being edited (or new)
  const [busy, setBusy] = useState(false);
  const json = (method, body) => ({method, headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  async function run(fn, done) { setBusy(true); try { await fn(); await reload(); onMsg(done); return true; } catch (e) { onMsg(e.message); return false; } finally { setBusy(false); } }
  const saveCat = () => run(() => (cat.isNew ? api('/studio/categories', json('POST', cat)) : api(`/studio/categories/${cat.key}`, json('PUT', cat))), 'Category saved.').then(ok => ok && setCat(null));
  const saveTpl = () => run(() => (tpl.isNew ? api('/studio/templates', json('POST', tpl)) : api(`/studio/templates/${tpl.key}`, json('PUT', tpl))), 'Template saved.').then(ok => ok && setTpl(null));
  const archive = (kind, item) => run(() => (item.archived ? api(`/studio/${kind}/${item.key}`, json('PUT', {archived: false})) : api(`/studio/${kind}/${item.key}`, {method: 'DELETE'})), item.archived ? 'Shown again.' : 'Hidden (stories that use it are kept).');
  const templateName = k => opts.templates.find(t => t.key === k)?.name || '';
  return <div className="studioLayout">
    <section className="card">
      <div className="row spread"><h3>Categories</h3><button className="small" onClick={() => setCat({isNew: true, key: '', name: '', nameHi: '', structureKey: 'classic', templateKey: '', tone: '', notes: ''})}>Add category</button></div>
      {cat && <div className="studioEdit">
        <div className="formGrid">
          {cat.isNew && <label className="field"><span>Key (letters, no spaces)</span><input value={cat.key} onChange={e => setCat(c => ({...c, key: e.target.value}))}/></label>}
          <label className="field"><span>Name</span><input value={cat.name} onChange={e => setCat(c => ({...c, name: e.target.value}))}/></label>
          <label className="field"><span>Hindi name</span><input value={cat.nameHi || ''} onChange={e => setCat(c => ({...c, nameHi: e.target.value}))}/></label>
          <label className="field"><span>Default structure</span><select value={cat.structureKey} onChange={e => setCat(c => ({...c, structureKey: e.target.value}))}>{opts.structures.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
          <label className="field"><span>Default template</span><select value={cat.templateKey || ''} onChange={e => setCat(c => ({...c, templateKey: e.target.value}))}><option value="">None (use the structure)</option>{opts.templates.filter(t => !t.archived).map(t => <option key={t.key} value={t.key}>{t.name}</option>)}</select></label>
          <label className="field"><span>Tone</span><input value={cat.tone || ''} onChange={e => setCat(c => ({...c, tone: e.target.value}))}/></label>
          <label className="field wide"><span>Rules for the writer</span><textarea rows="2" value={cat.notes || ''} onChange={e => setCat(c => ({...c, notes: e.target.value}))}/></label>
        </div>
        <div className="row"><button className="small" disabled={busy} onClick={saveCat}>Save</button><button className="ghost small" onClick={() => setCat(null)}>Cancel</button></div>
      </div>}
      <ul className="studioCatalog">{opts.categories.map(c => <li key={c.key} className={c.archived ? 'archived' : ''}><div><b>{c.name}</b>{c.nameHi ? <span className="muted"> · {c.nameHi}</span> : null}<div className="muted small">{opts.structures.find(s => s.key === c.structureKey)?.name}{c.templateKey ? ` · ${templateName(c.templateKey)}` : ''}{c.builtIn ? ' · built-in' : ''}{c.archived ? ' · hidden' : ''}</div></div>
        <span className="row"><button className="ghost small" onClick={() => setCat({...c})}>Edit</button><button className="ghost small" disabled={busy} onClick={() => archive('categories', c)}>{c.archived ? 'Show' : c.builtIn ? 'Hide' : 'Delete'}</button></span></li>)}</ul>
    </section>
    <section className="card">
      <div className="row spread"><h3>Templates</h3><button className="small" onClick={() => setTpl({isNew: true, key: '', name: '', structureKey: 'classic', notes: '', beats: [{key: 'hook', label: 'Hook', guidance: ''}, {key: 'middle', label: 'Middle', guidance: ''}, {key: 'ending', label: 'Ending', guidance: ''}]})}>Add template</button></div>
      {tpl && <div className="studioEdit">
        <div className="formGrid">
          {tpl.isNew && <label className="field"><span>Key (letters, no spaces)</span><input value={tpl.key} onChange={e => setTpl(t => ({...t, key: e.target.value}))}/></label>}
          <label className="field"><span>Name</span><input value={tpl.name} onChange={e => setTpl(t => ({...t, name: e.target.value}))}/></label>
          <label className="field"><span>Structure family</span><select value={tpl.structureKey} onChange={e => setTpl(t => ({...t, structureKey: e.target.value}))}>{opts.structures.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
        </div>
        <h4>Beats, in order</h4>
        {tpl.beats.map((b, i) => <div key={i} className="row nowrap studioBeatEdit"><input aria-label="Beat name" value={b.label} placeholder="Beat name" onChange={e => setTpl(t => ({...t, beats: t.beats.map((x, j) => (j === i ? {...x, label: e.target.value, key: x.key || e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 30)} : x))}))}/><input aria-label="Guidance" value={b.guidance} placeholder="What happens in this beat" onChange={e => setTpl(t => ({...t, beats: t.beats.map((x, j) => (j === i ? {...x, guidance: e.target.value} : x))}))}/>
          <button className="ghost small" disabled={i === 0} onClick={() => setTpl(t => { const a = [...t.beats]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return {...t, beats: a}; })} aria-label="Move up">↑</button>
          <button className="danger ghost small" disabled={tpl.beats.length <= 3} onClick={() => setTpl(t => ({...t, beats: t.beats.filter((_, j) => j !== i)}))} aria-label="Remove beat">✕</button></div>)}
        <div className="row"><button className="ghost small" disabled={tpl.beats.length >= 16} onClick={() => setTpl(t => ({...t, beats: [...t.beats, {key: '', label: '', guidance: ''}]}))}>Add beat</button><button className="small" disabled={busy} onClick={saveTpl}>Save</button><button className="ghost small" onClick={() => setTpl(null)}>Cancel</button></div>
      </div>}
      <ul className="studioCatalog">{opts.templates.map(t => <li key={t.key} className={t.archived ? 'archived' : ''}><div><b>{t.name}</b><div className="muted small">{t.beats.map(b => b.label).join(' → ')}{t.builtIn ? ' · built-in' : ''}{t.archived ? ' · hidden' : ''}</div></div>
        <span className="row"><button className="ghost small" onClick={() => setTpl({...t, beats: t.beats.map(b => ({...b}))})}>Edit</button><button className="ghost small" disabled={busy} onClick={() => archive('templates', t)}>{t.archived ? 'Show' : t.builtIn ? 'Hide' : 'Delete'}</button></span></li>)}</ul>
      <h4>Structures</h4>
      <ul className="studioCatalog">{opts.structures.map(s => <li key={s.key}><div><b>{s.name}</b></div></li>)}</ul>
    </section>
  </div>;
}
