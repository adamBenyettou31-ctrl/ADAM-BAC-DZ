window.kit=async run=>{
 const m=document.getElementById('m');
 try{
  const db=supabase.createClient(ADAM_SUPABASE_URL,ADAM_SUPABASE_ANON_KEY);
  const user=(await db.auth.getSession()).data.session?.user;if(!user){location.replace('index.html');return}
  const get=(n,d)=>{try{return JSON.parse(localStorage.getItem(`ab_${n}_${user.id}`))??d}catch{return d}};
  const set=(n,v)=>{try{localStorage.setItem(`ab_${n}_${user.id}`,JSON.stringify(v))}catch{}};
  await run({db,user,m,get,set});
 }catch(e){console.error(e);m.textContent='تعذر تحميل الصفحة. تحقق من الاتصال ثم أعد المحاولة.'}
};
