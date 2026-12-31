// The "Schedule" tab (31 Dec 2026): every channel's posting times, day by day, with what
// happened or will happen at each one. Pure: the controller loads the data.
import {normalizeAutopilot,passedBeforeChange,dayOf} from './autopilotRules.js';
import {zoned,zonedToUtc} from '../uploadSettings.js';

const RUN_STATE={
  WAITING:['wait','Waiting for the previous video to be posted'],
  GENERATING:['busy','Making the video'],
  APPROVED:['busy','Approved, uploading'],
  NEEDS_ATTENTION:['warn','Needs you: not posted automatically'],
  MOVED:['muted','Moved to another time'],
  FAILED:['bad','Failed'],
  SKIPPED:['muted','Skipped'],
  PUBLISHED:['done','Posted'],
  SCHEDULED:['done','Uploaded']
};

// Slot times between `from` and `to` (Dates) for one profile's settings.
export function slotsBetween(settings,from,to){
  const out=[];const start=zoned(from,settings.timezone);
  for(let add=0;add<=Math.ceil((to-from)/86400000)+1;add++){
    const base=new Date(Date.UTC(start.y,start.m-1,start.d+add));
    if(!settings.days.includes(base.getUTCDay()))continue;
    for(const t of settings.times){const [h,mi]=t.split(':').map(Number);const at=zonedToUtc(base.getUTCFullYear(),base.getUTCMonth()+1,base.getUTCDate(),h,mi,settings.timezone);if(at>=from&&at<=to)out.push(at);}
  }
  return out;
}

export function buildSchedule({profiles,runs,videos,from,to,now=new Date(),timezone='Asia/Kolkata'}){
  const items=[];const usedVideos=new Set();
  const byId=new Map(profiles.map(p=>[String(p._id),p]));
  const vById=new Map(videos.map(v=>[String(v._id),v]));
  const runKeys=new Set();
  for(const r of runs){
    const p=byId.get(String(r.seriesId));if(!p)continue;
    const v=r.videoId?vById.get(String(r.videoId)):null;if(v)usedVideos.add(String(v._id));
    runKeys.add(`${r.seriesId}|${new Date(r.slotAt).getTime()}`);
    let [tone,label]=RUN_STATE[r.status]||['muted',r.status];
    const at=new Date(r.manual&&v?.scheduledAt?v.scheduledAt:r.slotAt);
    if(r.status==='SCHEDULED')label=at>now?'Uploaded, goes public at this time':'Posted';
    if(r.status==='SKIPPED'&&r.error)label=r.error.replace(/^Skipped:\s*/,'Skipped: ');
    items.push({profileId:String(p._id),profileName:p.name,at,kind:r.manual?'manual':'slot',tone,label,title:v?.title||'',videoId:v?String(v._id):null,youtubeVideoId:r.youtubeVideoId||v?.youtubeVideoId||null,runId:String(r._id)});
  }
  for(const v of videos){
    if(usedVideos.has(String(v._id))||!v.scheduledAt||v.youtubeDeletedAt)continue;
    const p=byId.get(String(v.seriesId));if(!p)continue;
    const at=new Date(v.scheduledAt);
    items.push({profileId:String(p._id),profileName:p.name,at,kind:'booked',tone:'done',label:at>now?'Booked by you, goes public at this time':'Posted',title:v.title||'',videoId:String(v._id),youtubeVideoId:v.youtubeVideoId||null,runId:null});
  }
  for(const p of profiles){
    const s=normalizeAutopilot(p.autopilot,{timezone:p.uploadSettings?.timezone});
    if(!s.enabled)continue;
    for(const at of slotsBetween(s,from,to)){
      if(runKeys.has(`${p._id}|${at.getTime()}`))continue;
      const startAt=new Date(at.getTime()-s.leadMinutes*60000);
      let tone='plan',label=`Planned: starts making at ${startAt.toLocaleTimeString('en-IN',{timeZone:s.timezone,hour:'2-digit',minute:'2-digit'})}`;
      if(at<=now){tone='muted';label=passedBeforeChange(at,s)?'Not made: the time was added after it had passed':'Not made';}
      else if(startAt<=now)label='Starting now';
      items.push({profileId:String(p._id),profileName:p.name,at,kind:'planned',tone,label,title:'',videoId:null,youtubeVideoId:null,runId:null});
    }
  }
  const inRange=items.filter(i=>i.at>=from&&i.at<=to).sort((a,b)=>a.at-b.at);
  const days=new Map();
  for(const i of inRange){const d=dayOf(i.at,timezone);if(!days.has(d))days.set(d,[]);days.get(d).push({...i,at:i.at.toISOString()});}
  return {
    now:now.toISOString(),timezone,today:dayOf(now,timezone),
    profiles:profiles.map(p=>{const s=normalizeAutopilot(p.autopilot,{timezone:p.uploadSettings?.timezone});return {id:String(p._id),name:p.name,enabled:s.enabled,times:s.times,days:s.days,timezone:s.timezone,leadMinutes:s.leadMinutes};}),
    days:[...days.entries()].map(([date,list])=>({date,items:list}))
  };
}
