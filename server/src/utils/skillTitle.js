// 26 Dec 2026: the package skill's "winner" can be the title followed by its reasoning
// ("… – यह शीर्षक सबसे स्पष्ट और क्लिक‑योग्य है, जबकि थंबनेल …"), which became the video title.
// Keeps only the title: quotes and a "Title:" label removed, an explanation after a dash, colon
// or bracket cut off, and nothing over YouTube's 100-character limit.
const TITLE_TALK=/शीर्षक|थंबनेल|क्लिक|क्योंकि|जबकि|सबसे स्पष्ट|\b(title|thumbnail|click|because|while|best|clearest|ctr|winner|chosen|recommended)\b/i;
export function cleanSkillTitle(raw){
  let t=String(raw||'').replace(/\s+/g,' ').trim();
  if(!t) return '';
  t=t.replace(/^(title|शीर्षक)\s*[:：-]\s*/i,'').replace(/^["“”'‘’«»]+|["“”'‘’«»]+$/g,'').trim();
  for(const sep of [/\s[–—-]\s/,/\s\(/,/:\s/]){
    const m=t.match(sep); if(!m) continue;
    const head=t.slice(0,m.index).trim(), tail=t.slice(m.index+m[0].length);
    if(head.length>=8&&TITLE_TALK.test(tail)) t=head;
  }
  t=t.replace(/^["“”'‘’«»]+|["“”'‘’«»]+$/g,'').trim();
  if(t.length>100){const cut=t.slice(0,100);const sp=cut.lastIndexOf(' ');t=(sp>60?cut.slice(0,sp):cut).replace(/[\s,;:–—-]+$/,'');}
  return t;
}
