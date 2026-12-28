// Pure helpers for Telegram notifications (no database access).
import {decryptSecret} from '../secretBox.js';

export const EVENTS=[
  {id:'queued',label:'Video creation started',icon:'🎬',default:true},
  {id:'ready',label:'Ready for review / approval',icon:'✅',default:true},
  {id:'failed',label:'Generation failed or interrupted',icon:'❌',default:true},
  {id:'cancelled',label:'Generation cancelled',icon:'⏹',default:false},
  {id:'retried',label:'Generation continued / re-rendered',icon:'🔁',default:false},
  {id:'approved',label:'Video approved',icon:'👍',default:true},
  {id:'deleted',label:'Video deleted',icon:'🗑',default:true},
  {id:'uploaded',label:'Uploaded / scheduled on YouTube',icon:'📺',default:true},
  {id:'uploadFailed',label:'YouTube upload failed',icon:'⚠️',default:true},
  {id:'autopilot',label:'Autopilot problems (failed or needs attention)',icon:'🤖',default:true},
  // 27 Dec 2026
  {id:'dailyReport',label:'Daily report (videos, views, subscribers, AI use)',icon:'📊',default:true},
  {id:'topics',label:'Topic queue refilled automatically',icon:'🗂',default:true},
  {id:'comments',label:'New viewer comments with a reply to approve',icon:'💬',default:true},
  {id:'storyPlan',label:'Story plans to approve (when "Approve story plans" is on)',icon:'📝',default:true}
];
const EVENT_IDS=new Set(EVENTS.map(e=>e.id));
export function eventSettings(saved={}){return Object.fromEntries(EVENTS.map(e=>[e.id,typeof saved?.[e.id]==='boolean'?saved[e.id]:e.default]));}

// Daily report time (27 Dec 2026): "HH:MM" 24-hour in the profile's time zone; default 8:00 PM.
export const REPORT_TIME='20:00';
export function normalizeReportTime(v){const m=/^(\d{1,2}):(\d{2})$/.exec(String(v??'').trim());if(!m)return null;const h=+m[1],mi=+m[2];return h<24&&mi<60?`${String(h).padStart(2,'0')}:${m[2]}`:null;}
export const reportTimeOf=doc=>normalizeReportTime(doc?.reportTime)||REPORT_TIME;
// Typed in Telegram: "20:30", "8 pm", "8:30pm", "8.30 PM".
export function parseTimeInput(v){
  const m=/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i.exec(String(v??'').trim().replace(/\s+/g,' '));
  if(!m)return null;let h=+m[1];const mi=m[2]?+m[2]:0;const ap=(m[3]||'').toLowerCase();
  if(ap){if(h<1||h>12)return null;if(ap==='pm'&&h!==12)h+=12;if(ap==='am'&&h===12)h=0;}
  else if(!m[2])return null;
  return normalizeReportTime(`${h}:${String(mi).padStart(2,'0')}`);
}
export function timeLabel(t){const n=normalizeReportTime(t);if(!n)return '';let [h,mi]=n.split(':').map(Number);const ap=h>=12?'PM':'AM';h=h%12||12;return `${h}:${String(mi).padStart(2,'0')} ${ap}`;}

// AI use line (27 Dec 2026): {input, output, thinking, calls, neurons}.
const fmtN=n=>Math.round(Number(n)||0).toLocaleString('en-IN');
export function usageHtml(u={}){
  const parts=[];
  if(u.input||u.output)parts.push(`<b>${fmtN(u.input)}</b> tokens in / <b>${fmtN(u.output)}</b> out${u.thinking?` (+${fmtN(u.thinking)} thinking)`:''}`);
  if(u.neurons)parts.push(`⚡ <b>≈${fmtN(u.neurons)}</b> Cloudflare neurons (≈$${((Number(u.neurons)||0)*0.011/1000).toFixed(3)})`);
  return parts.length?`🤖 AI use: ${parts.join(' · ')}${u.calls?` · ${fmtN(u.calls)} calls`:''}`:'';
}

export const esc=s=>String(s??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const TITLES={queued:'Video creation started',ready:'Ready for review',failed:'Generation failed',cancelled:'Generation cancelled',retried:'Generation continued',approved:'Video approved',deleted:'Video deleted',uploaded:'Uploaded to YouTube',uploadFailed:'YouTube upload failed',autopilot:'Autopilot needs attention',dailyReport:'Daily report',topics:'Topic queue',comments:'New comment'};

export function formatMessage(event,c={}){
  const ev=EVENTS.find(e=>e.id===event);
  let head=`${ev?.icon||'ℹ️'} <b>${esc(TITLES[event]||event)}</b>`;
  if(event==='uploaded'&&c.scheduledAt)head=`🗓 <b>Scheduled on YouTube</b>`;
  const lines=[head];
  if(c.title)lines.push(`<b>${esc(c.title)}</b>`);
  const meta=[c.profileName&&`Profile: ${esc(c.profileName)}`,c.topic&&`Topic: ${esc(String(c.topic).slice(0,120))}`,c.durationSec&&`${Math.round(c.durationSec)} s`,c.qaScore!=null&&`QA ${c.qaScore}/100`,c.seoScore!=null&&`SEO ${c.seoScore}/100`].filter(Boolean);
  if(meta.length)lines.push(meta.join(' · '));
  if(event==='ready')lines.push('Open the dashboard to complete the visual review and approve.');
  if(event==='uploaded'){
    if(c.channelTitle)lines.push(`Channel: ${esc(c.channelTitle)}${c.privacyStatus&&!c.scheduledAt?` · ${esc(c.privacyStatus)}`:''}`);
    if(c.scheduledAt)lines.push(`Goes public: ${esc(new Date(c.scheduledAt).toLocaleString('en-IN',{timeZone:c.timezone||'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}))}`);
    if(c.url)lines.push(esc(c.url));
  }
  if(c.usage&&(c.usage.calls||c.usage.neurons))lines.push(usageHtml(c.usage));
  if(c.message&&['failed','cancelled','uploadFailed','retried','autopilot','topics','comments'].includes(event))lines.push(`<i>${esc(String(c.message).slice(0,event==='autopilot'?1500:600))}</i>`);
  return lines.join('\n');
}

// Should this event be sent, given the profile's Telegram settings?
export function shouldSend(settings,event){
  return Boolean(settings?.enabled&&EVENT_IDS.has(event)&&eventSettings(settings.events)[event]&&(settings.chats||[]).length);
}

export function publicSettings(doc={}){
  const d=doc||{};
  return {enabled:Boolean(d.enabled),hasToken:Boolean(d.botToken),tokenUnreadable:Boolean(d.botToken)&&!decryptSecret(d.botToken),botUsername:d.botUsername||'',
    chats:(d.chats||[]).map(c=>({chatId:String(c.chatId),title:c.title||'',type:c.type||''})),events:eventSettings(d.events),eventCatalog:EVENTS.map(({id,label,icon})=>({id,label,icon})),
    sendVideoOnReady:d.sendVideoOnReady!==false,reportTime:reportTimeOf(d),approvePlans:Boolean(d.approvePlans),planWaitMinutes:Number(d.planWaitMinutes)||20,commandsEnabled:d.commandsEnabled===true,lastError:d.lastError||'',lastSentAt:d.lastSentAt||null};
}

