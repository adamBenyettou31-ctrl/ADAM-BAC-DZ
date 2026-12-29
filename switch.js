/* زر التبديل بين برنامج الموقع والبرنامج الخاص */
(()=>{
 const own=location.pathname.endsWith('manual.html'),K='adam_bac_progmode';
 let pref=null;try{pref=localStorage.getItem(K)}catch{}
 if(!own&&pref==='manual'){location.replace('manual.html');return}
 const box=document.createElement('div');box.style.cssText='display:flex;gap:6px;margin-bottom:14px';
 [['auto','برنامج الموقع','today.html'],['manual','برنامجي الخاص','manual.html']].forEach(([v,label,url])=>{
  const b=document.createElement('button');b.type='button';b.textContent=label;const on=(v==='manual')===own;b.setAttribute('aria-pressed',on);
  b.style.cssText=`flex:1;padding:12px;border-radius:12px;font:inherit;font-weight:700;cursor:pointer;border:1px solid var(--ab-line);background:${on?'#0f766e':'var(--ab-surface)'};color:${on?'#fff':'var(--ab-ink)'}`;
  b.onclick=()=>{try{localStorage.setItem(K,v)}catch{}if(!on)location.href=url};box.append(b)});
 const m=document.querySelector('main');m.parentNode.insertBefore(box,m);
 box.style.maxWidth='980px';box.style.margin='16px auto 0';box.style.padding='0 14px';
})();
