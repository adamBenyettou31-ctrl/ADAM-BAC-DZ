const langBtn = document.getElementById('langBtn');
let lang = 'ar';
function applyLanguage() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  langBtn.textContent = lang === 'ar' ? 'FR' : 'عربي';
  document.querySelectorAll('[data-ar][data-fr]').forEach(el => { el.innerHTML = el.dataset[lang]; });
  document.querySelectorAll('[data-placeholder-ar][data-placeholder-fr]').forEach(el => { el.placeholder = el.dataset[`placeholder${lang === 'ar' ? 'Ar' : 'Fr'}`]; });
}
langBtn.addEventListener('click', () => { lang = lang === 'ar' ? 'fr' : 'ar'; applyLanguage(); });

const overlay=document.getElementById('authOverlay'), form=document.getElementById('studentAuthForm');
const message=document.getElementById('authMessage'), authButton=document.getElementById('openAuth');
const loginTab=document.getElementById('loginTab'), signupTab=document.getElementById('signupTab');
const submitButton=document.getElementById('authSubmit'), passwordInput=document.getElementById('studentPassword');
let mode='login', supabaseClient=null, currentUser=null;
const tr=(ar,fr)=>lang==='ar'?ar:fr;
const configured=()=>Boolean(window.ADAM_SUPABASE_URL&&window.ADAM_SUPABASE_ANON_KEY&&!window.ADAM_SUPABASE_URL.includes('YOUR_')&&!window.ADAM_SUPABASE_ANON_KEY.includes('YOUR_'));
function showMessage(ar,fr,isError=false){message.textContent=tr(ar,fr);message.classList.add('show');message.style.background=isError?'#fff0f0':'';message.style.color=isError?'#b42318':'';}
function clearMessage(){message.classList.remove('show');message.textContent='';}
function setMode(next){mode=next;loginTab.classList.toggle('active',mode==='login');signupTab.classList.toggle('active',mode==='signup');submitButton.textContent=tr(mode==='login'?'دخول إلى حسابي':'إنشاء الحساب وبدء التجربة',mode==='login'?'Se connecter':'Créer le compte et commencer');passwordInput.autocomplete=mode==='login'?'current-password':'new-password';clearMessage();}
function open(){overlay.classList.add('open');document.body.style.overflow='hidden';}
function close(){overlay.classList.remove('open');document.body.style.overflow='';}
function updateAuthButton(){authButton.textContent=currentUser?tr('حسابي','Mon espace'):tr('حساب التلميذ','Espace élève');}
async function hasActiveSubscription(user){const {data,error}=await supabaseClient.from('subscriptions').select('expires_at').eq('user_id',user.id).maybeSingle();if(error)throw error;return !!data?.expires_at&&new Date(data.expires_at)>new Date();}
async function routeCurrentUser(user){currentUser=user;updateAuthButton();try{location.replace(await hasActiveSubscription(user)?'dashboard.html':'subscribe.html');}catch(e){console.error(e);location.replace('subscribe.html');}}
if(configured()&&window.supabase?.createClient){
 supabaseClient=window.supabase.createClient(window.ADAM_SUPABASE_URL,window.ADAM_SUPABASE_ANON_KEY);
 supabaseClient.auth.getSession().then(({data,error})=>{if(!error&&data.session){currentUser=data.session.user;updateAuthButton();}}).catch(console.warn);
 supabaseClient.auth.onAuthStateChange((_event,session)=>{currentUser=session?.user||null;updateAuthButton();});
}
authButton.addEventListener('click',async()=>{if(!supabaseClient){open();showMessage('تعذر الاتصال بقاعدة البيانات.','Connexion à la base de données impossible.',true);return;}const {data}=await supabaseClient.auth.getSession();if(data?.session?.user?.is_anonymous){setMode('signup');open();showMessage('حوّل حسابك الحالي إلى بريد وكلمة مرور حتى تحتفظ بتقدمك وتدخل من أي جهاز.','Convertis ton compte actuel pour conserver ta progression et te connecter depuis tout appareil.');return;}if(data?.session){await routeCurrentUser(data.session.user);return;}setMode('login');open();});
document.getElementById('closeAuth').addEventListener('click',close);
overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
loginTab.addEventListener('click',()=>setMode('login'));signupTab.addEventListener('click',()=>setMode('signup'));
form.addEventListener('submit',async e=>{
 e.preventDefault();if(!supabaseClient){showMessage('قاعدة البيانات غير متصلة.','La base de données n’est pas connectée.',true);return;}
 const email=document.getElementById('studentEmail').value.trim().toLowerCase(),password=passwordInput.value;
 if(!email||!password){showMessage('أدخل البريد الإلكتروني وكلمة المرور.','Saisis ton adresse e-mail et ton mot de passe.',true);return;}
 if(password.length<8){showMessage('كلمة المرور يجب أن تتكون من 8 أحرف على الأقل.','Le mot de passe doit contenir au moins 8 caractères.',true);return;}
 submitButton.disabled=true;submitButton.textContent=tr('جارٍ المعالجة…','Patientez…');clearMessage();
 try{
  if(mode==='signup'){
   const {data:before}=await supabaseClient.auth.getSession();
   let authUser=null,authSession=null;
   if(before?.session?.user?.is_anonymous){
    // Convert an older anonymous student session in place so its user_id and progress remain unchanged.
    const result=await supabaseClient.auth.updateUser({email,password,data:{...(before.session.user.user_metadata||{}),account_type:'student'}});
    if(result.error)throw result.error;
    const refreshed=await supabaseClient.auth.refreshSession();
    if(refreshed.error)throw refreshed.error;
    authUser=result.data.user;authSession=refreshed.data.session;
   }else{
    const result=await supabaseClient.auth.signUp({email,password,options:{data:{account_type:'student'}}});
    if(result.error)throw result.error;
    authUser=result.data.user;authSession=result.data.session;
   }
   if(!authSession||!authUser)throw new Error('EMAIL_CONFIRMATION_ENABLED');
   const {data:trial,error:trialError}=await supabaseClient.rpc('claim_student_trial');
   if(trialError)throw trialError;
   if(trial?.granted){showMessage('تم إنشاء حسابك وتفعيل تجربة مجانية لمدة 7 أيام.','Compte créé. Ton essai gratuit de 7 jours est activé.');setTimeout(()=>location.replace('dashboard.html'),650);}
   else {showMessage('هذا البريد لا يملك تجربة مجانية جديدة. سنفتح حالة اشتراكك.','Aucun nouvel essai gratuit n’est disponible pour cette adresse.');setTimeout(()=>routeCurrentUser(authUser),700);}
  }else{
   const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});if(error)throw error;
   if(!data.user)throw new Error('تعذر فتح الحساب.');
   const {error:trialError}=await supabaseClient.rpc('claim_student_trial');if(trialError)console.warn('Trial eligibility check:',trialError.message);
   await routeCurrentUser(data.user);
  }
 }catch(error){console.error('Student authentication:',error);const raw=String(error?.message||error);let ar='تعذر إكمال العملية. تحقق من البريد الإلكتروني وكلمة المرور.';if(raw==='EMAIL_CONFIRMATION_ENABLED')ar='إعداد تأكيد البريد ما زال مفعلاً في Supabase. يجب تعطيله حتى يتم إنشاء الحساب والدخول مباشرة دون رسالة.';else if(/already registered|already been registered/i.test(raw))ar='هذا البريد مسجل بالفعل. اختر تسجيل الدخول بدلاً من إنشاء حساب جديد.';else if(/Invalid login credentials/i.test(raw))ar='البريد الإلكتروني أو كلمة المرور غير صحيحة.';else if(/trial|تجربة/i.test(raw))ar='هذا البريد سبق له الاستفادة من التجربة المجانية. فعّل كود اشتراك للمتابعة.';else if(/password should be/i.test(raw))ar='كلمة المرور لا تستوفي شروط الأمان.';showMessage(ar,ar,true);
 }finally{submitButton.disabled=false;submitButton.textContent=tr(mode==='login'?'دخول إلى حسابي':'إنشاء الحساب وبدء التجربة',mode==='login'?'Se connecter':'Créer le compte et commencer');}
});
