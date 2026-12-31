import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAutopilot,stampScheduleChange,passedBeforeChange,dayIsFull,dayOf,dueSlots} from '../src/services/autopilot/autopilotRules.js';

const IST=(s)=>new Date(s+'+05:30');

test('CurioRift case: moving 19:30 to 18:30 at 20:28 makes no catch-up video for 18:30', () => {
  const prev=normalizeAutopilot({enabled:true,times:['19:30']});
  const now=IST('2026-12-31T20:28:00');
  const next=stampScheduleChange(prev,normalizeAutopilot({enabled:true,times:['18:30']}),now);
  assert.equal(next.changedAt,now.toISOString());
  const due=dueSlots(next,now);
  assert.equal(due.length,1); // still inside the 2-hour window...
  assert.equal(passedBeforeChange(due[0],next),true); // ...but it had passed when the time was changed
  // Tomorrow's 18:30 is made normally.
  assert.equal(passedBeforeChange(IST('2027-01-01T18:30:00'),next),false);
});

test('changedAt is kept when only other settings change, renewed when Autopilot is turned on', () => {
  const t0=new Date('2026-12-01T00:00:00Z');
  const a=stampScheduleChange(null,normalizeAutopilot({enabled:true,times:['12:30']}),t0);
  const b=stampScheduleChange(a,normalizeAutopilot({...a,minQaScore:80}),new Date('2026-12-05T00:00:00Z'));
  assert.equal(b.changedAt,t0.toISOString());
  const off=stampScheduleChange(b,normalizeAutopilot({...b,enabled:false}),new Date('2026-12-06T00:00:00Z'));
  assert.equal(off.changedAt,t0.toISOString());
  const on=stampScheduleChange(off,normalizeAutopilot({...off,enabled:true}),new Date('2026-12-07T00:00:00Z'));
  assert.equal(on.changedAt,'2026-12-07T00:00:00.000Z');
});

test('the app being off still catches up a missed slot when the schedule did not change', () => {
  const s=stampScheduleChange(null,normalizeAutopilot({enabled:true,times:['12:30']}),IST('2026-12-01T09:00:00'));
  const now=IST('2026-12-31T13:30:00');
  const due=dueSlots(s,now);
  assert.equal(due.length,1);
  assert.equal(passedBeforeChange(due[0],s),false);
});

test('a day never gets more automatic videos than it has set times', () => {
  const s=normalizeAutopilot({enabled:true,times:['18:30']});
  const slot=IST('2026-12-31T18:30:00');
  const posted={slotAt:IST('2026-12-31T19:30:00'),status:'SCHEDULED',manual:false};
  assert.equal(dayIsFull(slot,[posted],s),true);
  assert.equal(dayIsFull(slot,[{...posted,status:'SKIPPED'}],s),false);
  assert.equal(dayIsFull(slot,[{...posted,manual:true}],s),false);
  assert.equal(dayIsFull(slot,[{...posted,slotAt:IST('2026-12-30T19:30:00')}],s),false);
  const two=normalizeAutopilot({enabled:true,times:['12:30','19:30']});
  assert.equal(dayIsFull(IST('2026-12-31T19:30:00'),[{...posted,slotAt:IST('2026-12-31T12:30:00')}],two),false);
  assert.equal(dayOf(IST('2026-12-31T23:59:00'),'Asia/Kolkata'),'2026-12-31');
});

import {buildSchedule,slotsBetween} from '../src/services/autopilot/scheduleView.js';
test('Schedule tab: runs, booked videos and planned slots, grouped by day', () => {
  const now=IST('2026-12-31T20:30:00');
  const from=IST('2026-12-31T00:00:00'),to=IST('2027-01-02T23:59:00');
  const curio={_id:'c1',name:'CurioRift',autopilot:{enabled:true,times:['18:30'],changedAt:IST('2026-12-31T20:28:00').toISOString()}};
  const off={_id:'t1',name:'तथ्यलोक',autopilot:{enabled:false,times:['12:30']}};
  const runs=[{_id:'r1',seriesId:'c1',slotAt:IST('2026-12-31T19:30:00'),status:'SCHEDULED',videoId:'v1',youtubeVideoId:'abc'}];
  const videos=[{_id:'v1',seriesId:'c1',title:'Black holes',scheduledAt:IST('2026-12-31T19:30:00')},{_id:'v2',seriesId:'t1',title:'Bees',scheduledAt:IST('2027-01-01T10:00:00')}];
  const s=buildSchedule({profiles:[curio,off],runs,videos,from,to,now});
  assert.deepEqual(s.days.map(d=>d.date),['2026-12-31','2027-01-01','2027-01-02']);
  const today=s.days[0].items;
  assert.equal(today.length,2);
  assert.match(today[0].label,/the time was added after it had passed/); // 18:30
  assert.equal(today[1].label,'Posted');assert.equal(today[1].title,'Black holes');
  const jan1=s.days[1].items;
  assert.equal(jan1[0].kind,'booked');assert.equal(jan1[0].profileName,'तथ्यलोक');
  assert.match(jan1[1].label,/Planned: starts making at 05:00 pm/i);
  assert.equal(s.profiles.find(p=>p.id==='t1').enabled,false);
  assert.equal(slotsBetween(normalizeAutopilot({times:['12:30','19:30'],days:[1]}),from,to).length,0); // 31 Dec is Thursday
});
