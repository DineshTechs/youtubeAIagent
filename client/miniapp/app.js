// Telegram mini app for the YouTube AI Agent: live status, videos with approve/skip/
// make again/delete, stop or start a video, and Autopilot on/off. Every request sends
// Telegram's signed initData; the server checks it (server/src/routes/miniAppRoutes.js).
(() => {
  const tg = window.Telegram?.WebApp;
  const initData = tg?.initData || '';
  const $ = id => document.getElementById(id);
  const state = {profiles: [], profile: '', tab: 'now', timer: null, open: null, autopilotTz: ''};

  // ---------- helpers ----------
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  async function api(path, {method = 'GET', body} = {}) {
    const r = await fetch(`/api/tg${path}`, {method, headers: {'X-Telegram-Init-Data': initData, ...(body ? {'Content-Type': 'application/json'} : {})}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'});
    let j = {};
    try { j = await r.json(); } catch { /* empty answer */ }
    if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
    return j;
  }
  const notice = (text, error = false) => { const n = $('notice'); n.hidden = !text; n.textContent = text || ''; n.className = `notice${error ? ' error' : ''}`; };
  const haptic = kind => { try { tg?.HapticFeedback?.notificationOccurred(kind); } catch { /* not in Telegram */ } };
  const confirmBox = text => new Promise(res => (tg?.showConfirm ? tg.showConfirm(text, ok => res(Boolean(ok))) : res(window.confirm(text))));
  function ago(d) {
    if (!d) return '';
    const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return new Date(d).toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
  }
  const when = (d, tz) => new Date(d).toLocaleString(undefined, {weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...(tz ? {timeZone: tz} : {})});
  function untilDelete(d) {
    if (!d) return '';
    const hrs = (new Date(d).getTime() - Date.now()) / 3600000;
    return hrs <= 0 ? 'Auto-delete due' : hrs < 24 ? `Auto-deletes in ${Math.ceil(hrs)} h` : `Auto-deletes in ${Math.ceil(hrs / 24)} days`;
  }
  const STATUS = {AWAITING_APPROVAL: ['Waiting for approval', 'wait'], SCENE_REVIEW: ['Scene review', 'wait'], APPROVED: ['Approved', ''], SCHEDULED: ['Scheduled', ''], PUBLISHED: ['Published', ''], UPLOADING: ['Uploading', ''], FAILED: ['Failed', 'bad'], CANCELLED: ['Stopped', 'bad'], NEEDS_ATTENTION: ['Needs attention', 'bad']};
  const statusChip = s => { const [label, cls] = STATUS[s] || [String(s || '').replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()), '']; return h('span', {class: `chip ${cls}`, text: label}); };
  async function act(button, fn, done) {
    button.disabled = true;
    try { await fn(); haptic('success'); notice(done || ''); }
    catch (e) { haptic('error'); notice(e.message, true); }
    finally { button.disabled = false; }
  }

  // ---------- Now: what is being made, Stop, New video ----------
  async function loadStatus() {
    let data;
    try { data = await api('/status'); } catch (e) { notice(e.message, true); return; }
    const many = state.profiles.length > 1;
    const jobs = data.jobs || [];
    const box = $('jobs');
    box.replaceChildren();
    if (!jobs.length) { box.append(h('div', {class: 'empty', text: 'Nothing is being made right now.'})); return; }
    for (const j of jobs) {
      const name = j.video?.title || (j.topic ? `New video about “${j.topic}”` : 'New video (topic from the profile)');
      const quiet = j.status === 'RUNNING' && j.lastHeartbeatAt && Date.now() - new Date(j.lastHeartbeatAt).getTime() > 5 * 60 * 1000;
      const stop = h('button', {class: 'btn danger', type: 'button', disabled: j.stopping, text: j.stopping ? 'Stopping…' : 'Stop'});
      stop.addEventListener('click', async () => {
        if (!(await confirmBox('Stop making this video?'))) return;
        await act(stop, () => api(`/jobs/${j.id}/stop`, {method: 'POST'}), 'Stopping. It ends within a few seconds.');
        loadStatus();
      });
      box.append(h('div', {class: 'row'},
        h('div', {class: 'title', text: `${many && j.profileName ? `${j.profileName}: ` : ''}${name}`}),
        j.status === 'RUNNING'
          ? [h('div', {class: 'bar'}, h('i', {style: `width:${Math.max(2, Math.min(100, j.progress))}%`})), h('div', {class: 'meta', text: `${j.progress}% · ${j.step} · started ${ago(j.startedAt || j.createdAt)}`})]
          : h('div', {class: 'meta', text: `Waiting to start · queued ${ago(j.createdAt)}`}),
        quiet && h('div', {class: 'warn', text: `No activity for ${ago(j.lastHeartbeatAt).replace(' ago', '')}.`}),
        h('div', {class: 'actions'}, stop)));
    }
  }
  $('newForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.submitter || $('newForm').querySelector('button');
    const topic = $('topic').value.trim();
    await act(btn, async () => { await api('/new', {method: 'POST', body: {profileId: state.profile, topic}}); $('topic').value = ''; }, 'Video started. It appears above.');
    loadStatus();
  });

  // ---------- Videos ----------
  async function loadVideos() {
    const box = $('videos');
    let data;
    try { data = await api(`/videos?profile=${encodeURIComponent(state.profile)}`); } catch (e) { notice(e.message, true); return; }
    const list = data.videos || [];
    box.replaceChildren(h('h2', {class: 'head', text: 'Recent videos'}));
    const group = h('div', {class: 'group'});
    box.append(group);
    if (!list.length) { group.append(h('div', {class: 'empty', text: 'No videos yet.'})); return; }
    for (const v of list) group.append(videoRow(v));
  }
  function videoRow(v) {
    const row = h('div', {class: 'row'});
    const meta = [v.durationSec ? `${Math.round(v.durationSec)} s` : '', v.qaScore != null ? `QA ${v.qaScore}/100` : '', ago(v.createdAt), untilDelete(v.autoDeleteAt)].filter(Boolean).join(' · ');
    const head = h('button', {class: 'video', type: 'button', 'aria-expanded': String(state.open === v.id)},
      v.posterUrl ? h('img', {class: 'thumb', src: v.posterUrl, alt: '', loading: 'lazy'}) : h('div', {class: 'thumb'}),
      h('div', {}, h('div', {class: 'title', text: v.title || 'Untitled'}), h('div', {class: 'meta', text: meta}), statusChip(v.status), v.skipped && h('span', {class: 'chip', text: 'Skipped'})));
    const body = h('div', {hidden: state.open !== v.id});
    head.addEventListener('click', () => {
      state.open = state.open === v.id ? null : v.id;
      body.hidden = state.open !== v.id;
      head.setAttribute('aria-expanded', String(!body.hidden));
      if (!body.hidden && !body.childElementCount) fillVideo(body, v);
    });
    if (state.open === v.id) fillVideo(body, v);
    row.append(head, body);
    return row;
  }
  function fillVideo(body, v) {
    if (v.videoUrl) body.append(h('video', {class: 'player', src: v.videoUrl, poster: v.posterUrl || null, controls: true, playsinline: true, preload: 'metadata'}));
    if (v.error) body.append(h('div', {class: 'warn', text: v.error}));
    if ((v.notes || []).length) body.append(h('ul', {class: 'notes'}, v.notes.map(n => h('li', {text: n}))));
    const actions = h('div', {class: 'actions'});
    const add = (label, cls, question, path, done) => {
      const b = h('button', {class: `btn ${cls}`, type: 'button', text: label});
      b.addEventListener('click', async () => {
        if (question && !(await confirmBox(question))) return;
        await act(b, () => api(path, {method: 'POST'}), done);
        loadVideos();
      });
      actions.append(b);
    };
    if (v.canApprove) add('Approve', 'primary', 'Approve this video? You have watched it above.', `/videos/${v.id}/approve`, 'Approved.');
    if (v.canSkip) add('Skip', '', 'Skip this video? Autopilot makes a new one for the next time.', `/videos/${v.id}/skip`, 'Skipped.');
    if (v.canRemake) add('Make again', '', 'Make this video again from scratch (new script, pictures and narration on the same topic)?', `/videos/${v.id}/remake`, 'Making it again. See Now.');
    add('Delete', 'danger', 'Delete this video from the app? This cannot be undone. A video already on YouTube stays there.', `/videos/${v.id}/delete`, 'Deleted.');
    body.append(actions);
  }

  // ---------- Autopilot ----------
  async function loadAutopilot() {
    const box = $('autopilot');
    let a;
    try { a = await api(`/autopilot/${encodeURIComponent(state.profile)}`); } catch (e) { notice(e.message, true); return; }
    state.autopilotTz = a.timezone || '';
    const toggle = h('input', {type: 'checkbox', role: 'switch', 'aria-label': 'Autopilot', checked: a.enabled});
    toggle.addEventListener('change', async () => {
      const on = toggle.checked;
      if (!(await confirmBox(on ? 'Turn Autopilot on? It makes and uploads videos at the set times.' : 'Turn Autopilot off? No new videos are made automatically.'))) { toggle.checked = !on; return; }
      toggle.disabled = true;
      try { await api(`/autopilot/${encodeURIComponent(state.profile)}`, {method: 'POST', body: {enabled: on}}); haptic('success'); notice(on ? 'Autopilot is on.' : 'Autopilot is off.'); }
      catch (e) { toggle.checked = !on; haptic('error'); notice(e.message, true); }
      finally { toggle.disabled = false; loadAutopilot(); }
    });
    const days = (a.days || []).length === 7 ? 'every day' : (a.days || []).map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ');
    box.replaceChildren(
      h('h2', {class: 'head', text: 'Autopilot'}),
      h('div', {class: 'group'},
        h('label', {class: 'row switch'}, h('span', {}, h('div', {class: 'title', text: a.enabled ? 'On' : 'Off'}), h('div', {class: 'meta', text: `${(a.times || []).join(', ') || 'no times set'} · ${days}${a.timezone ? ` · ${a.timezone.replace(/_/g, ' ')}` : ''}`})), toggle),
        !a.youtubeReady && h('div', {class: 'row warn', text: `YouTube is not ready: ${(a.problems || []).join(' ') || 'check Settings → YouTube in the dashboard.'}`})),
      h('h2', {class: 'head', text: 'Next times'}),
      h('div', {class: 'group'}, a.enabled && (a.nextSlots || []).length ? a.nextSlots.map(s => h('div', {class: 'row', text: when(s, state.autopilotTz)})) : h('div', {class: 'empty', text: a.enabled ? 'No upcoming times.' : 'Autopilot is off.'})),
      h('h2', {class: 'head', text: 'Recent'}),
      h('div', {class: 'group'}, (a.runs || []).length ? a.runs.map(r => h('div', {class: 'row'}, h('div', {class: 'title', text: when(r.slotAt, state.autopilotTz)}), statusChip(r.status), r.note && h('div', {class: 'meta', text: r.note}))) : h('div', {class: 'empty', text: 'Nothing yet.'})));
  }

  // ---------- tabs, profiles, start ----------
  function showTab(tab) {
    state.tab = tab;
    for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    for (const t of ['now', 'videos', 'autopilot']) $(`tab-${t}`).hidden = t !== tab;
    notice('');
    clearInterval(state.timer);
    if (tab === 'now') { loadStatus(); state.timer = setInterval(loadStatus, 5000); }
    if (tab === 'videos') loadVideos();
    if (tab === 'autopilot') { loadAutopilot(); state.timer = setInterval(loadAutopilot, 30000); }
  }
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
  $('profile').addEventListener('change', e => { state.profile = e.target.value; state.open = null; showTab(state.tab); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) showTab(state.tab); });

  async function start() {
    tg?.ready(); tg?.expand();
    if (!initData) { notice("Open this from your bot's menu button in Telegram."); for (const t of document.querySelectorAll('.tab, .tabs')) t.hidden = true; return; }
    try {
      const me = await api('/me');
      state.profiles = me.profiles || [];
      state.profile = state.profiles[0]?.id || '';
      const sel = $('profile');
      sel.replaceChildren(...state.profiles.map(p => h('option', {value: p.id, text: p.name})));
      sel.hidden = state.profiles.length < 2;
      showTab('now');
    } catch (e) {
      notice(e.message, true);
      for (const t of document.querySelectorAll('.tab, .tabs')) t.hidden = true;
    }
  }
  start();
})();
