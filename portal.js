(()=>{
'use strict';
const path=location.pathname.split('/').pop()||'dashboard.html';
const I={
 home:'M3 11l9-8 9 8v10h-6v-6H9v6H3z',book:'M4 4h7v17a3 3 0 0 0-3-2H4zM20 4h-7v17a3 3 0 0 1 3-2h4z',
 pen:'M4 20l4-1L20 7l-3-3L5 16zM14 6l3 3',check:'M5 3h14v18H5zM9 12l2 2 4-5',file:'M6 3h9l4 4v14H6zM9 12h7M9 16h7',
 clock:'M12 3a9 9 0 1 0 .1 0M12 7v5l3 3',cal:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',list:'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
 chart:'M4 20V10M10 20V4M16 20v-7M3 20h18',calc:'M5 3h14v18H5zM8 7h8M8 12h1M12 12h1M16 12h0M8 16h1M12 16h1M16 16h0',
 gear:'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',review:'M20 7v5h-5M4 17v-5h5M5.6 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.4-3'};
const svg=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${I[k]}"/></svg>`;
const groups=[
 [['daily.html','1. اليومي','clock'],['today.html','2. البرنامج','cal'],['lessons.html','3. الدروس','book'],['exercises.html','4. التمارين التدريبية','pen'],['review.html','5. المراجعة','review'],['bac.html','6. مواضيع البكالوريا','file'],['progress.html','7. تقدمي','chart'],['calculator.html','8. حاسبة المعدل','calc']],
 [['subscribe.html','9. الاشتراك','list'],['settings.html','10. إعدادات الموقع','gear']]
];
let active=path;
if(path==='physics.html')active='lessons.html';
else if(path.startsWith('bac-')&&path!=='bac-simulation.html')active='bac.html';
const all=groups.flat();
const link=([href,label,icon])=>`<a href="${href}"${href===active?' class="active" aria-current="page"':''}>${svg(icon)}<span>${label}</span></a>`;
const title=(all.find(i=>i[0]===active)||[,'مساحة التلميذ'])[1];

const side=document.createElement('aside');side.className='ab-sidebar';
side.innerHTML=`<a class="ab-brand" href="today.html"><span class="ab-logo">AB</span><strong>ADAM BAC DZ</strong></a><nav class="ab-nav" aria-label="القائمة الرئيسية">${groups.map(items=>items.map(link).join('')).join('<div class="ab-sep"></div>')}</nav><div class="ab-owner"><span>Créé par</span><strong>Adam Benyettou</strong></div>`;
const tabs=document.createElement('nav');tabs.className='ab-tabs';tabs.setAttribute('aria-label','تنقل سريع');
tabs.innerHTML=[['daily.html','اليومي','clock'],['today.html','البرنامج','cal'],['lessons.html','الدروس','book'],['exercises.html','التمارين','pen'],['review.html','المراجعة','review'],['bac.html','البكالوريا','file']].map(link).join('');
const overlay=document.createElement('div');overlay.className='ab-overlay';
const bar=document.createElement('header');bar.className='ab-appbar';
const pageLang=document.getElementById('langBtn')||document.getElementById('dashLang');
bar.innerHTML=`<div class="ab-tools"><button class="ab-btn-top ab-menu" type="button" aria-label="فتح القائمة">☰</button><span class="ab-title">${title}</span></div><div class="ab-tools"><span class="ab-xp" id="abXp"></span>${pageLang?'<button class="ab-btn-top" type="button" id="abLang">FR</button>':''}<button class="ab-btn-top" type="button" id="abTheme"></button><button class="ab-btn-top" type="button" id="abSignOut">خروج</button></div>`;
document.body.prepend(side,bar,overlay);document.body.append(tabs);
if(path==='subscribe.html'){side.classList.add('ab-nav-pending');tabs.classList.add('ab-nav-pending');}

const THEME_KEY='adam_bac_theme_v2';
const set=t=>{document.documentElement.dataset.abTheme=t;bar.querySelector('#abTheme').textContent=t==='dark'?'نهاري':'ليلي';try{localStorage.setItem(THEME_KEY,t);localStorage.setItem('adam_bac_theme',t);localStorage.setItem('adam_bac_portal_dark',t==='dark'?'1':'0')}catch(e){}};
let saved='dark';try{saved=localStorage.getItem(THEME_KEY)||'dark'}catch(e){}
set(saved);
try{bar.querySelector('#abXp').textContent=(+localStorage.getItem('adam_bac_xp')||0)+' XP'}catch(e){}
bar.querySelector('#abTheme').onclick=()=>set(document.documentElement.dataset.abTheme==='dark'?'light':'dark');
const releasePendingNav=()=>{side.classList.remove('ab-nav-pending');tabs.classList.remove('ab-nav-pending')};
const applyAdminShell=()=>{
 const only=[['subscribe.html','الاشتراك والأكواد','list']];
 side.querySelector('.ab-nav').innerHTML=only.map(link).join('');
 side.querySelector('.ab-nav').setAttribute('aria-label','قائمة الإدارة');
 tabs.innerHTML=only.map(link).join('');
 tabs.setAttribute('aria-label','تنقل الإدارة');
 bar.querySelector('.ab-title').textContent='إدارة الاشتراكات والأكواد';
 bar.querySelector('#abXp').hidden=true;
 document.body.classList.add('ab-admin-mode');
};
bar.querySelector('.ab-menu').onclick=()=>document.body.classList.toggle('ab-open');
overlay.onclick=()=>document.body.classList.remove('ab-open');
if(pageLang)bar.querySelector('#abLang').onclick=e=>{pageLang.click();e.target.textContent=pageLang.textContent};
bar.querySelector('#abSignOut').onclick=async()=>{
 try{
  const c=window.supabase.createClient(window.ADAM_SUPABASE_URL,window.ADAM_SUPABASE_ANON_KEY);
  const {data}=await c.auth.getSession();
  if(data?.session?.user?.is_anonymous){location.replace('index.html');return;}
  try{if(window.AB_CLOUD_PROGRESS_READY)await window.AB_CLOUD_PROGRESS_READY;if(window.AB_CLOUD_FLUSH)await window.AB_CLOUD_FLUSH();}catch(e){console.warn('Cloud progress final save:',e)}
  await c.auth.signOut();
 }catch(e){console.error(e)}
 location.replace('index.html');
};
// حماية الصفحات وفصل مساحة الإدارة عن حساب التلميذ.
(async()=>{
 if(path==='index.html'||path==='reset-password.html'||path==='admin-login.html')return;
 try{
  if(!window.supabase?.createClient||!window.ADAM_SUPABASE_URL||!window.ADAM_SUPABASE_ANON_KEY){
   if(path==='subscribe.html'){releasePendingNav();return;}
   location.replace('index.html');return;
  }
  const c=window.supabase.createClient(window.ADAM_SUPABASE_URL,window.ADAM_SUPABASE_ANON_KEY);
  const {data,error}=await c.auth.getSession();
  if(error||!data?.session){
   if(path==='subscribe.html'){releasePendingNav();return;}
   location.replace('index.html');return;
  }
  const {data:isAdmin,error:adminError}=await c.rpc('is_subscription_admin');
  if(!adminError&&isAdmin===true){
   if(path!=='subscribe.html'){location.replace('subscribe.html');return;}
   applyAdminShell();releasePendingNav();return;
  }
  if(path==='subscribe.html'){releasePendingNav();return;}
  const {data:sub,error:subError}=await c.from('subscriptions').select('expires_at').eq('user_id',data.session.user.id).maybeSingle();
  if(subError||!sub?.expires_at||new Date(sub.expires_at)<=new Date()){location.replace('subscribe.html');return;}
  releasePendingNav();
 }catch(e){
  console.error('ADAM BAC DZ access check:',e);
  if(path==='subscribe.html')releasePendingNav();else location.replace('subscribe.html');
 }
})();
window.addEventListener('storage',e=>{if(e.key===THEME_KEY||e.key==='adam_bac_theme')set(e.newValue||'dark')});
})();
