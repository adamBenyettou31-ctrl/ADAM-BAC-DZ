/* ADAM BAC DZ: mirror student-owned study state to Supabase.
   Only ADAM study keys are synced; Supabase auth tokens and UI preferences are excluded. */
(()=>{
 'use strict';
 const PREFIXES=['adam_bac_','adamBac','ab_'];
 const allowed=k=>PREFIXES.some(p=>String(k).startsWith(p));
 const nativeSet=Storage.prototype.setItem, nativeRemove=Storage.prototype.removeItem;
 let client=null,userId=null,ready=false,timer=null,queued=false;
 const pending=new Map();
 const changed=()=>{queued=true;if(ready){clearTimeout(timer);timer=setTimeout(flush,500);}};
 Storage.prototype.setItem=function(k,v){nativeSet.call(this,k,v);if(this===localStorage&&allowed(k)){pending.set(String(k),String(v));changed();}};
 Storage.prototype.removeItem=function(k){nativeRemove.call(this,k);if(this===localStorage&&allowed(k)){pending.set(String(k),null);changed();}};
 function localState(){const out={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&allowed(k))out[k]=localStorage.getItem(k);}return out;}
 async function flush(){if(!ready||!client||!userId||!queued)return;queued=false;const state=localState();const {error}=await client.from('student_state').upsert({user_id:userId,state,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error){console.warn('ADAM cloud progress save:',error.message);queued=true;}}
 async function boot(){
  if(!window.supabase?.createClient||!window.ADAM_SUPABASE_URL||!window.ADAM_SUPABASE_ANON_KEY){ready=true;return;}
  client=window.supabase.createClient(window.ADAM_SUPABASE_URL,window.ADAM_SUPABASE_ANON_KEY);
  const {data,error}=await client.auth.getSession();if(error||!data?.session?.user){ready=true;return;}
  userId=data.session.user.id;
  const {data:row,error:readError}=await client.from('student_state').select('state').eq('user_id',userId).maybeSingle();
  if(readError){console.warn('ADAM cloud progress load:',readError.message);ready=true;return;}
  const local=localState(),remote=row?.state&&typeof row.state==='object'?row.state:{};
  const merged={...local,...remote};
  for(const [k,v] of pending.entries()){if(v===null)delete merged[k];else merged[k]=v;}
  pending.clear();
  let restored=false;
  for(const [k,v] of Object.entries(merged)){if(allowed(k)&&typeof v==='string'&&localStorage.getItem(k)!==v){nativeSet.call(localStorage,k,v);restored=true;}}
  ready=true;queued=true;await flush();
  if(restored){
   const nav=performance.getEntriesByType?.('navigation')?.[0];
   if(nav?.type!=='reload'){location.reload();return;}
  }
  client.auth.onAuthStateChange((_event,session)=>{if(!session){ready=false;userId=null;}});
 }
 window.AB_CLOUD_FLUSH=flush;
 boot().catch(e=>{console.warn('ADAM cloud progress:',e);ready=true;});
 window.AB_CLOUD_PROGRESS_READY=new Promise(resolve=>{const check=()=>{if(ready)resolve(true);else setTimeout(check,80)};check()});
})();
