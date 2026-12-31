// Schedule tab (31 Dec 2026): every channel's posting times, day by day, and what happened
// or will happen at each one. Data: GET /api/autopilot/schedule.
import {useEffect, useState} from 'react';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const RANGES = [['0-7', 'Next 7 days'], ['2-7', 'Last 2 days + next 7'], ['7-0', 'Last 7 days'], ['0-14', 'Next 14 days']];
const KIND = {slot: 'Autopilot', manual: 'Made by you', booked: 'Booked by you', planned: 'Autopilot'};

function dayTitle(date, today, timeZone) {
  const d = new Date(`${date}T12:00:00Z`);
  const label = d.toLocaleDateString('en-IN', {weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC'});
  const diff = Math.round((d - new Date(`${today}T12:00:00Z`)) / 86400000);
  return diff === 0 ? `Today, ${label}` : diff === 1 ? `Tomorrow, ${label}` : diff === -1 ? `Yesterday, ${label}` : label;
}
const timeOf = (iso, timeZone) => new Date(iso).toLocaleTimeString('en-IN', {timeZone, hour: '2-digit', minute: '2-digit'});

export default function Schedule({api, onOpenVideo, onEditProfile}) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const [range, setRange] = useState('0-7');
  const [pid, setPid] = useState('');

  async function load() {
    const [back, ahead] = range.split('-');
    try { setData(await api(`/autopilot/schedule?back=${back}&ahead=${ahead || 1}`, {}, 0)); setMsg(''); }
    catch (e) { setMsg(/404|Cannot GET/i.test(e.message) ? 'The backend is running the previous version — restart it to see this page.' : e.message); }
  }
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [range]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <section className="card"><p className="muted">{msg || 'Loading…'}</p></section>;
  const tz = data.timezone;
  const days = data.days.map(d => ({...d, items: d.items.filter(i => !pid || i.profileId === pid)})).filter(d => d.items.length);
  const upcoming = data.days.flatMap(d => d.items).filter(i => new Date(i.at) > new Date(data.now) && (!pid || i.profileId === pid));

  return (
    <>
      <section className="card">
        <div className="cardHead">
          <div><h2>Posting times</h2><p className="muted small">Times are India time. Autopilot starts making each video before its time, then posts it at the time.</p></div>
          <div className="cardActions"><button className="ghost small" onClick={load}>Refresh</button></div>
        </div>
        <div className="schedChannels">
          {data.profiles.map(p => (
            <div key={p.id} className="chip schedChannel">
              <div className="row spread nowrap"><b>{p.name}</b><span className={`pill ${p.enabled ? 'tone-done' : ''}`}>{p.enabled ? 'Autopilot on' : 'Autopilot off'}</span></div>
              <small>{p.enabled ? `${p.times.join(', ')} · ${p.days.length === 7 ? 'every day' : p.days.map(d => DAY_NAMES[d]).join(', ')} · starts ${p.leadMinutes} min early` : 'No automatic posts'}</small>
              {onEditProfile && <button className="ghost small" onClick={() => onEditProfile(p.id)}>Change times</button>}
            </div>
          ))}
        </div>
        {msg && <p className="muted small">{msg}</p>}
      </section>

      <section className="card">
        <div className="row spread">
          <h3>{upcoming.length ? `${upcoming.length} coming up` : 'Nothing coming up'}</h3>
          <div className="row">
            <label className="field inline"><span>Channel</span><select value={pid} onChange={e => setPid(e.target.value)}><option value="">All channels</option>{data.profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="field inline"><span>Show</span><select value={range} onChange={e => setRange(e.target.value)}>{RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          </div>
        </div>
        {!days.length && <p className="muted">No posting times in this period. Turn Autopilot on for a channel in Channel Profiles → Autopilot.</p>}
        {days.map(d => (
          <div key={d.date} className={`schedDay ${d.date === data.today ? 'today' : ''}`}>
            <h4>{dayTitle(d.date, data.today, tz)}</h4>
            {d.items.map((i, n) => (
              <div key={`${i.profileId}-${i.at}-${n}`} className={`schedRow ${new Date(i.at) < new Date(data.now) ? 'past' : ''}`}>
                <b className="schedTime">{timeOf(i.at, tz)}</b>
                <span className="schedName">{i.profileName}<small className="muted">{KIND[i.kind]}</small></span>
                <span className="schedWhat">
                  <span className={`pill tone-${i.tone}`}>{i.label}</span>
                  {i.title && <span className="schedTitle">{i.title}</span>}
                </span>
                <span className="schedLinks">
                  {i.videoId && onOpenVideo && <button className="ghost small" onClick={() => onOpenVideo(i.videoId)}>Open</button>}
                  {i.youtubeVideoId && <a className="ghost small" href={`https://www.youtube.com/watch?v=${i.youtubeVideoId}`} target="_blank" rel="noreferrer">YouTube</a>}
                </span>
              </div>
            ))}
          </div>
        ))}
      </section>
    </>
  );
}
