/* Student study state, kept per account in this browser; subject totals also sync to Supabase. */
window.abStudy=(()=>{
 const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
 const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
 let uid='guest',client=null;
 const key=n=>`adam_bac_${n}_${uid}`;
 return{
  init(c,id){client=c;uid=id},
  get:(n,d={})=>read(key(n),d),
  set:(n,v)=>write(key(n),v),
  async mark(subject,unit,i,ok,totalUnits){
   const checks=read(key('checks'),{});checks[`${subject}|${unit}|${i}`]=ok?1:0;write(key('checks'),checks);
   // Any exercise explicitly marked wrong / "أعيده لاحقاً" enters the spaced-review bank.
   if(!ok){
    const bank=read(key('review'),{}),id=`${subject}|${unit}|${i}`,now=Date.now();
    const old=bank[id]||{};
    bank[id]={...old,id,subject,unit,index:i,stage:0,dueAt:now+86400000,mastered:false,createdAt:old.createdAt||new Date(now).toISOString(),lastWrongAt:new Date(now).toISOString(),lastReviewedAt:old.lastReviewedAt||null,reviewCount:old.reviewCount||0};
    write(key('review'),bank);
   }
   const mine=Object.entries(checks).filter(([k])=>k.startsWith(subject+'|'));
   const rec={score:mine.reduce((a,[,v])=>a+v,0),answered:mine.length,total:totalUnits*2,attempts:1,updatedAt:new Date().toISOString()};
   const all=read(key('exercises'),{});all[subject]=rec;write(key('exercises'),all);
   if(!client)return false;
   const {error}=await client.from('student_progress').upsert({user_id:uid,subject,score:rec.score,total:rec.total,answered:rec.answered,attempts:1,updated_at:rec.updatedAt},{onConflict:'user_id,subject'});
   return !error;
  },
  async recordReview(id,recalled){
   const bank=read(key('review'),{}),item=bank[id];if(!item)return false;
   const intervals=[1,3,4,7,14,30],now=Date.now();
   item.reviewCount=(item.reviewCount||0)+1;item.lastReviewedAt=new Date(now).toISOString();item.lastResult=recalled?'remembered':'forgotten';
   if(!recalled){item.stage=0;item.mastered=false;item.dueAt=now+intervals[0]*86400000;}
   else if((item.stage||0)>=intervals.length-1){item.stage=intervals.length;item.mastered=true;item.masteredAt=new Date(now).toISOString();item.dueAt=null;}
   else{item.stage=(item.stage||0)+1;item.mastered=false;item.dueAt=now+intervals[item.stage]*86400000;}
   bank[id]=item;write(key('review'),bank);
   const checks=read(key('checks'),{});checks[id]=recalled?1:0;write(key('checks'),checks);
   const mine=Object.entries(checks).filter(([k])=>k.startsWith(item.subject+'|'));
   const all=read(key('exercises'),{}),old=all[item.subject]||{};
   const rec={score:mine.reduce((a,[,v])=>a+v,0),answered:mine.length,total:old.total||((window.AB_SUBJECTS||[]).find(x=>x.id===item.subject)?.units?.length||0)*2,attempts:old.attempts||1,updatedAt:new Date(now).toISOString()};all[item.subject]=rec;write(key('exercises'),all);
   if(client){const {error}=await client.from('student_progress').upsert({user_id:uid,subject:item.subject,score:rec.score,total:rec.total,answered:rec.answered,attempts:rec.attempts,updated_at:rec.updatedAt},{onConflict:'user_id,subject'});return !error;}
   return true;
  },
  reviewStats(){
   const bank=read(key('review'),{}),items=Object.values(bank),now=Date.now();
   return {bank:items.length,mastered:items.filter(x=>x.mastered).length,due:items.filter(x=>!x.mastered&&Number(x.dueAt)<=now).length,nextAt:items.filter(x=>!x.mastered&&Number(x.dueAt)>now).reduce((a,x)=>Math.min(a,Number(x.dueAt)),Infinity)};
  }
 };
})();
