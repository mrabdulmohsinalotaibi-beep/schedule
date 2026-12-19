import {createHmac, scryptSync, timingSafeEqual} from 'node:crypto';
const enc=new TextEncoder(), HOUR=3600000, DAY=24*HOUR, TOKEN_TTL=25*60000, SESSION_TTL=30*DAY;
const base='/login/schools', app=base+'/app', cookieName='__Secure-athat-school';
const resendFrom='schedule-activation@mail.athat.app';
const resendKey=env=>typeof env.RESEND_API_KEY==='string'&&/^re_[A-Za-z0-9_-]{10,180}$/.test(env.RESEND_API_KEY);
const h64=/^[0-9a-f]{64}$/;
const coreHeaders={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow'};
const J=(x={},status=200,h={})=>Response.json(x,{status,headers:{...coreHeaders,...h}});
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const random=(size=32)=>hex(crypto.getRandomValues(new Uint8Array(size)));
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(enc.encode(a),enc.encode(b));
const cookie=(v='',age=0)=>cookieName+'='+v+'; Path='+base+'; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const fail=(code='invalid',n=400)=>J({error:code},n);
const go=(location,h={})=>new Response(null,{status:303,headers:{...coreHeaders,...h,Location:location}});
const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
function addr(v){
 if(typeof v!=='string')return null;
 v=v.trim().toLowerCase();
 if(v.length>254||!/^[\w.!#$%&'*+/=?^\x60{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(v))return null;
 const [local,domain]=v.split('@');if(local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..'))return null;
 return {raw:v,id:domain==='gmail.com'||domain==='googlemail.com'?local.split('+')[0].replaceAll('.','')+'@gmail.com':v};
}
function reserved(email,env){return [env.OWNER_EMAIL,env.ACCESS_UNIFIED_OWNER_EMAIL].some(v=>addr(v)?.id===email);}
export function publicAccountsEnabled(env){return env.PUBLIC_SIGNUP_ENABLED==='1'&&h64.test(env.PUBLIC_APP_PEPPER||'')&&resendKey(env);}
const safePass=p=>typeof p==='string'&&Array.from(p).length>=15&&enc.encode(p).length<=256;
const hashPass=(password,salt,pepper)=>scryptSync(createHmac('sha256',pepper).update('school-password:'+password).digest(),salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024}).toString('hex');
async function read(req,max){
 const n=req.headers.get('Content-Length');if(n&&Number(n)>max)throw Error('large');
 const reader=req.body?.getReader();if(!reader)throw Error('missing');
 let size=0;const chunks=[];
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>max){await reader.cancel();throw Error('large')}chunks.push(r.value);}}
 finally{reader.releaseLock();}
 const body=JSON.parse(await new Blob(chunks).text());if(!body||typeof body!=='object'||Array.isArray(body))throw Error('bad');return body;
}
const validJson=(req,url)=>req.method==='POST'&&req.headers.get('Origin')===url.origin&&req.headers.get('Content-Type')?.split(';')[0].trim()==='application/json';
const stub=(env,key)=>env.SCHEDULE.get(env.SCHEDULE.idFromName(key));
const inside=(env,key,op,x)=>stub(env,key).fetch(new Request('https://school-auth.internal/'+op,{method:'POST',body:JSON.stringify(x)}));
const ident=async(email,env)=>digest('public-school-email:'+env.PUBLIC_APP_PEPPER+':'+email);
const authKey=key=>'school-account-v1:'+key;
const accountCall=(env,key,op,x)=>h64.test(key)?inside(env,authKey(key),op,x):Promise.resolve(fail());
const quota=(k,t,limit,ms)=>k?.until>t?(k.n>=limit?null:{until:k.until,n:k.n+1}):{until:t+ms,n:1};
const sessionMac=(key,token,env)=>createHmac('sha256',env.PUBLIC_APP_PEPPER).update('school-session:'+key+':'+token).digest('hex');
function sessionCookie(req,env){
 const raw=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'='));
 if(raw.length!==1)return null;
 const [key,token,mac,...extra]=raw[0].slice(cookieName.length+1).split('.');
 return !extra.length&&h64.test(key)&&h64.test(token)&&h64.test(mac)&&same(mac,sessionMac(key,token,env))?{key,token}:null;
}
async function sessionDetails(req,env){
 const c=sessionCookie(req,env);if(!c)return null;
 const res=await accountCall(env,c.key,'session',{token:c.token});
 if(!res.ok)return null;
 const details=await res.json();return h64.test(details.tenant)?details:null;
}
async function session(req,env){return (await sessionDetails(req,env))?.tenant||null;}
async function issueSession(storage,ver,current,replace=null,email=null){
 const token=random(),tag=await digest(token),now=Date.now();
 const out=await storage.transaction(async tx=>{
  const record=await tx.get('record');
  if(replace){
   const flow=await tx.get('challenge');
   if(!flow||flow.until<=now||flow.purpose!==replace.flow.purpose||!same(flow.tag,replace.flow.tag)||(ver?(record?.ver!==ver):!!record))return null;
   await tx.delete('challenge');
  }else if(!record||record.ver!==ver||!same(current,record.hash))return null;
  const fresh=replace?.record||record;
  const entries=(replace?[]:fresh.sessions||[]).filter(x=>x.until>now).slice(-7);
  await tx.put('record',{...fresh,email:fresh.email||email||null,sessions:[...entries,{tag,until:now+SESSION_TTL}]});
  return fresh.tenant;
 });
 return out?J({token}):fail('invalid',401);
}
// Durable Object entry. The outer Worker is the only caller of this internal host.
export async function publicAccountStore(storage,req,env){
 if(req.method!=='POST'||!publicAccountsEnabled(env))return fail('unavailable',503);
 const op=new URL(req.url).pathname.slice(1);
 let x;try{x=await read(req,8192)}catch{return fail();}
 const now=Date.now();
 if(op==='quota'){
  const slots={login:[20,600000],verify:[12,600000],begin:[6,HOUR],mailGlobal:[80,DAY],mailBurst:[2,1000]};
  if(!Object.hasOwn(slots,x.kind))return fail();
  const k='quota:'+x.kind, [limit,ms]=slots[x.kind];
  const allowed=await storage.transaction(async tx=>{const next=quota(await tx.get(k),now,limit,ms);if(!next)return false;await tx.put(k,next);return true;});
  return allowed?J():fail('slow',429);
 }
 if(op==='session'||op==='signout'){
  if(!h64.test(x.token||''))return fail('invalid',401);
  const tag=await digest(x.token);
  if(op==='signout'){
   await storage.transaction(async tx=>{const a=await tx.get('record');if(a)await tx.put('record',{...a,sessions:a.sessions.filter(s=>!same(s.tag,tag))});});
   return J();
  }
  const r=await storage.get('record');return r?.sessions?.some(s=>s.until>now&&same(s.tag,tag))?J({tenant:r.tenant,email:r.email||null}):fail('invalid',401);
 }
 if(op==='begin'){
  const email=addr(x.email);
  if(!email||reserved(email.id,env)||!['signup','reset'].includes(x.purpose))return J({ok:true});
  const ticket=random(),tag=await digest(ticket);
  const allow=await storage.transaction(async tx=>{
   const r=await tx.get('record'), k='quota:send', q=await tx.get(k);
   if((x.purpose==='signup'&&r)||(x.purpose==='reset'&&!r)||q?.next>now)return false;
   const next=quota(q,now,3,HOUR);if(!next)return false;
   await tx.put(k,{...next,next:now+60000});
   await tx.put('challenge',{tag,until:now+TOKEN_TTL,purpose:x.purpose,email:email.raw});
   return true;
  });
  if(!allow)return J({ok:true});
  const url='https://schedule.athat.app'+base+'/confirm#'+encodeURIComponent(email.raw)+':'+ticket;
  const what=x.purpose==='signup'?'تفعيل حسابك':'إعادة تعيين كلمة المرور';
  try{
   const message=await fetch('https://api.resend.com/emails',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'schedule-account/'+tag},
    body:JSON.stringify({from:'جدول الذات <'+resendFrom+'>',to:[email.raw],subject:what+' في جدول الذات',text:what+' عبر الرابط التالي خلال ٢٥ دقيقة:\n\n'+url+'\n\nتجاهل الرسالة إذا لم تطلبها.'})
   });
   if(!message.ok){void message.body?.cancel().catch(()=>{});throw Error('mail unavailable');}
   const result=await message.json();
   if(typeof result.id!=='string'||!/^[a-f0-9-]{36}$/i.test(result.id))throw Error('mail unconfirmed');
  }catch{
   await storage.transaction(async tx=>{const c=await tx.get('challenge');if(same(c?.tag,tag))await tx.delete('challenge');});
   return fail('mail_unavailable',503);
  }
  return J({ok:true});
 }
 if(op==='login'){
  if(typeof x.password!=='string'||!x.password||enc.encode(x.password).length>256)return fail('invalid',401);
  const probe=await storage.get('record');
  if(probe){
   const allowed=await storage.transaction(async tx=>{const k='quota:password',q=quota(await tx.get(k),now,10,600000);if(!q)return false;await tx.put(k,q);return true;});
   if(!allowed)return fail('slow',429);
  }
  const hash=hashPass(x.password,probe?.salt||'a'.repeat(64),env.PUBLIC_APP_PEPPER);
  return probe&&same(probe.hash,hash)?issueSession(storage,probe.ver,hash,null,addr(x.email)?.id||null):fail('invalid',401);
 }
 if(op==='verify'){
  if(!h64.test(x.token||'')||!safePass(x.password))return fail('password');
  const flow=await storage.get('challenge'),r=await storage.get('record'),tag=await digest(x.token);
  if(!flow||flow.until<=now||!same(flow.tag,tag)||(flow.purpose==='signup'&&r)||(flow.purpose==='reset'&&!r))return fail('expired',401);
  const salt=random(),hash=hashPass(x.password,salt,env.PUBLIC_APP_PEPPER);
  return issueSession(storage,r?.ver??null,null,{flow,record:{salt,hash,ver:random(),tenant:r?.tenant||random(),email:flow.email||r?.email||addr(x.email)?.id||null}});
 }
 return fail('not_found',404);
}

const pageCss='*{box-sizing:border-box}body{margin:0;padding:32px 16px;background:#f4f7f1;color:#24382b;font:17px/1.65 system-ui,sans-serif}main{max-width:470px;margin:4vh auto;border:1px solid #d3ded2;border-radius:20px;background:white;padding:clamp(18px,5vw,32px)}h1{font-size:1.62em;margin:.35em 0}p{margin:.4em 0 1em}label{display:grid;gap:5px;margin:.9em 0}input,button{min-height:46px;font:inherit;border:1px solid #bccbbe;border-radius:10px;padding:8px 12px}button{width:100%;background:#244733;color:#fff;font-weight:700;border-color:#244733;cursor:pointer}button:disabled{opacity:.65}a{color:#1a5537}nav{display:flex;gap:10px 15px;flex-wrap:wrap}#message{min-height:1.5em;margin:1em 0 0}.eyebrow{color:#355541;font-size:.9em}';
function screen(kind,headOnly=false){
 const pages={
  login:['دخول المدارس','سجّل بالإيميل وكلمة المرور للوصول إلى جدول مدرستك.', 'email password', 'تسجيل الدخول'],
  signup:['إنشاء حساب مدرسة','ابدأ بإيميلك. نرسل لك رابطًا لتأكيد البريد واختيار كلمة المرور.', 'email', 'إرسال رابط التفعيل'],
  reset:['استعادة كلمة المرور','نرسل رابط استعادة إذا كان الإيميل مسجلًا.', 'email', 'إرسال رابط الاستعادة'],
  confirm:['اختيار كلمة المرور','اختر كلمة مرور طويلة لا تستخدمها في حسابات أخرى.', 'new', 'حفظ كلمة المرور'],
  logout:['تسجيل الخروج','تسجيل الخروج لا يحذف جدولك.', '', 'تسجيل الخروج']
 };
 const [title,intro,fields,label]=pages[kind];
 const user=fields.includes('email')?'<label>الإيميل<input type="email" name="email" dir="ltr" maxlength="254" required autocomplete="username"></label>':'';
 const pw=fields.includes('password')?'<label>كلمة المرور<input type="password" name="password" maxlength="256" required autocomplete="current-password"></label>':'';
 const choose=fields==='new'?'<label>كلمة المرور الجديدة <small>١٥ حرفًا على الأقل</small><input type="password" name="password" minlength="15" maxlength="256" required autocomplete="new-password"></label><label>تأكيد كلمة المرور<input type="password" name="repeat" minlength="15" maxlength="256" required autocomplete="new-password"></label>':'';
 const nav=kind==='login'?'<a href="'+base+'/signup">إنشاء حساب</a><a href="'+base+'/reset">نسيت كلمة المرور؟</a><a href="/login">الدخول السابق للمالك</a>':kind==='logout'?'<a href="'+app+'">الرجوع إلى الجدول</a>':'<a href="'+base+'">الرجوع لتسجيل الدخول</a>';
 const html='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+' | جدول الذات</title><style>'+pageCss+'</style><main><div class="eyebrow">جدول الذات</div><h1>'+title+'</h1><p>'+intro+'</p><form id="account" data-kind="'+kind+'" autocomplete="on">'+user+pw+choose+'<button type="submit">'+label+'</button></form><p id="message" role="status" aria-live="polite"></p><nav>'+nav+'</nav></main><script src="'+base+'/account.js" defer></script></html>';
 return new Response(headOnly?null:html,{headers:{...coreHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}
function accountPage(){
 const form=document.querySelector('#account'),kind=form.dataset.kind,message=document.querySelector('#message'),button=form.querySelector('button');
 let verified=null;
 if(kind==='confirm'){
  const hit=location.hash.slice(1).match(/^([^:]+):([a-f0-9]{64})$/);
  try{if(hit)verified={email:decodeURIComponent(hit[1]),token:hit[2]}}catch{}
  history.replaceState(null,'',location.pathname);
  if(!verified){button.disabled=true;message.textContent='هذا الرابط غير صالح. اطلب رابطًا جديدًا من صفحة الدخول.';}
 }
 const base='/login/schools';
 const msgs={invalid:'تعذّر الدخول. تأكّد من الإيميل وكلمة المرور.',slow:'محاولات كثيرة. انتظر قليلًا ثم أعد المحاولة.',password:'استخدم كلمة مرور من ١٥ حرفًا على الأقل.',expired:'انتهت صلاحية الرابط أو تم استخدامه. اطلب رابطًا جديدًا.',mail_unavailable:'تعذّر إرسال رسالة التفعيل الآن. حاول لاحقًا.'};
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(button.disabled)return;
  const input=Object.fromEntries(new FormData(form)),op=kind==='confirm'?'verify':kind==='logout'?'signout':kind;
  if(verified){if(input.password!==input.repeat){message.textContent='كلمتا المرور غير متطابقتين.';return;}Object.assign(input,verified);delete input.repeat;}
  button.disabled=true;message.textContent='جارٍ التحقق…';
  try{
   const r=await fetch(base+'/auth/'+op,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(input)}),j=await r.json();
   if(!r.ok){message.textContent=msgs[j.error]||'تعذّر إكمال الطلب الآن.';return;}
   if(op==='login'||op==='verify'||op==='signout'){location.replace(op==='signout'?base:base+'/app');return;}
   message.textContent='إذا كان الإيميل مؤهلًا، يصلك رابط خلال دقائق. راجع البريد غير المرغوب فيه أيضًا.';
  }catch{message.textContent='تعذّر الاتصال. جرّب مرة ثانية.';}
  finally{button.disabled=false;}
 });
}
const workspaceHeaders={...coreHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const safeJSON=x=>JSON.stringify(x).replace(/</g,'\\u003c');
export function freshPublicSchedule(){
 return {version:1,school:'جدولي المدرسي',days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],periods:7,settings:{start:'07:00',duration:45,breakAfter:3,breakMinutes:20},teachers:[],absences:[],covers:[],archivedCovers:[],history:[]};
}
export function initializePublicSchedule(sql){
 const seed=JSON.stringify(freshPublicSchedule());
 sql.exec('INSERT OR IGNORE INTO schedule (id,revision,data,original) VALUES (1,0,?,?)',seed,seed);
}

export function withAccountProfile(html,{email,role,method,logout,reset,name}){
 const field=(label,value,dir='auto')=>'<div class="ath-account-field"><dt>'+esc(label)+'</dt><dd dir="'+dir+'">'+esc(value)+'</dd></div>';
 const launch='<button type="button" id="athAccountOpen" class="ath-account-trigger" aria-haspopup="dialog"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3.5"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg><span>الملف الشخصي</span></button>';
 const profile='<dialog id="athAccountDialog" class="ath-account-dialog" aria-labelledby="athAccountTitle" dir="rtl"><div class="ath-account-head"><h2 id="athAccountTitle">الملف الشخصي</h2><button type="button" id="athAccountClose" autofocus aria-label="إغلاق الملف الشخصي">×</button></div><dl>'+
 (name?field('الاسم',name):'')+field('البريد الإلكتروني',email||'أعد تسجيل الدخول لإظهار البريد',email?'ltr':'rtl')+field('نوع الحساب',role)+field('طريقة تسجيل الدخول',method)+field('حالة الحساب','موثّق')+
 '<div class="ath-account-field"><dt>المدرسة</dt><dd id="athAccountSchool">—</dd></div></dl><div class="ath-account-actions">'+(reset?'<a href="'+esc(reset)+'" target="_blank" rel="noopener">إعادة تعيين كلمة المرور</a>':'')+'<a href="'+esc(logout)+'">تسجيل الخروج</a></div></dialog>';
 const styles='<style>.ath-account-trigger{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;padding:8px 12px;border:1px solid #b6c5b4;border-radius:10px;background:#fff;color:#26372a;font-weight:700;white-space:nowrap;cursor:pointer}.ath-account-trigger:focus-visible,.ath-account-dialog button:focus-visible,.ath-account-dialog a:focus-visible{outline:3px solid #69964c;outline-offset:2px}.ath-account-dialog{width:min(92vw,470px);max-height:85dvh;overflow:auto;border:1px solid #c2d0bc;border-radius:18px;padding:20px;color:#26372a;background:#fff;box-shadow:0 18px 60px #17281835}.ath-account-dialog::backdrop{background:#17281880}.ath-account-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.ath-account-head h2{margin:0}.ath-account-head button{min-width:44px;min-height:44px;font-size:22px}.ath-account-dialog dl{display:grid;gap:8px;margin:18px 0}.ath-account-field{background:#f3f6f0;border:1px solid #dbe4d6;padding:10px 12px;border-radius:9px}.ath-account-field dt{color:#526254;font-size:.85rem}.ath-account-field dd{margin:3px 0 0;overflow-wrap:anywhere;font-weight:650;text-align:start}.ath-account-actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between}.ath-account-actions a{color:#31553d;font-weight:650;padding:10px 4px}.ath-account-actions a:last-child{color:#a13030}@media(max-width:480px){.ath-account-trigger{gap:4px;padding:7px;font-size:.8rem}.ath-account-trigger svg{width:17px;height:17px}.ath-account-dialog{padding:16px}}@media print{.ath-account-trigger,.ath-account-dialog{display:none!important}}</style>';
 const runtime='<script>(()=>{const d=document.getElementById("athAccountDialog"),b=document.getElementById("athAccountOpen");if(!d||!b)return;b.addEventListener("click",()=>{document.getElementById("athAccountSchool").textContent=document.getElementById("schoolName")?.textContent||"غير محددة";if(!d.open)d.showModal()});document.getElementById("athAccountClose").addEventListener("click",()=>d.close());d.addEventListener("close",()=>b.focus());})();</script>';
 return html.replace('</head>',()=>styles+'</head>').replace('</header>',()=>launch+'</header>').replace('</body>',()=>profile+runtime+'</body>');
}

export function publicWorkspaceHTML(legacy,state){
 // Rewrite every protected owner URL before injecting tenant-controlled data.
 return legacy.replaceAll('/cdn-cgi/access/logout','/login/schools/logout')
  .replace(/(["'\x60])(?:\/api\/(?:schedule|backups|monitor-signal)|\/manifest\.webmanifest)(?=[?"'\x60])/g,m=>m[0]+app+m.slice(1))
  .replace('__PRIVATE_ORIGINAL__',()=>safeJSON(state.original))
  .replace('__PRIVATE_CURRENT__',()=>safeJSON({data:state.data,revision:state.revision}));
}
export async function publicAccountRoute(req,env,url,legacy){
 if(url.pathname!==base&&!url.pathname.startsWith(base+'/'))return null;
 if(!publicAccountsEnabled(env))return new Response('تسجيل المدارس غير متاح الآن.',{status:503,headers:coreHeaders});
 const isGet=['GET','HEAD'].includes(req.method),op=url.pathname.slice(base.length);
 if(isGet&&op==='/account.js')return new Response(req.method==='HEAD'?null:'('+accountPage.toString()+')();',{headers:{...coreHeaders,'Content-Type':'text/javascript; charset=utf-8'}});
 if(isGet&&['','/signup','/reset','/confirm','/logout'].includes(op)){
  if(op===''&&await session(req,env))return go(app);
  return screen(op.slice(1)||'login',req.method==='HEAD');
 }
 if(op.startsWith('/auth/')){
  if(!validJson(req,url))return fail('origin',403);
  const task=op.slice(6);
  if(!['signout','signup','reset','login','verify'].includes(task))return fail('not_found',404);
  if(task==='signout'){
   const c=sessionCookie(req,env);if(c)await accountCall(env,c.key,'signout',{token:c.token});
   return J({ok:true},200,{'Set-Cookie':cookie()});
  }
  let x;try{x=await read(req,4096)}catch{return fail();}
  const mail=addr(x.email);
  if(!mail)return fail('invalid');
  if(env.PUBLIC_SIGNUP_TEST&&mail.raw!==env.PUBLIC_SIGNUP_TEST)return fail('unavailable',503);
  if(!env.PUBLIC_SIGNUP_TEST&&mail.raw.endsWith('@resend.dev'))return fail('invalid',400);
  if(reserved(mail.id,env))return task==='signup'||task==='reset'?J({ok:true}):fail('invalid',401);
  const ip=req.headers.get('CF-Connecting-IP'),kind=task==='signup'||task==='reset'?'begin':task;
  if(!ip)return fail('unavailable',503);
  const net=await ident('ip:'+ip,env);
  const guard=await inside(env,'school-auth-limit-v1:'+net,'quota',{kind});
  if(!guard.ok)return guard;
  const key=await ident(mail.id,env);
  if(kind==='begin'){
   const burst=await inside(env,'school-auth-mail-burst-v1','quota',{kind:'mailBurst'});if(!burst.ok)return burst;
   const global=await inside(env,'school-auth-mail-budget-v1','quota',{kind:'mailGlobal'});
   if(!global.ok)return global;
   return accountCall(env,key,'begin',{email:mail.raw,purpose:task});
  }
  const r=await accountCall(env,key,task,{password:x.password,token:x.token,email:mail.id});
  if(!r.ok)return r;
  const {token}=await r.json();if(!h64.test(token))return fail('unavailable',503);
  return J({ok:true},200,{'Set-Cookie':cookie(key+'.'+token+'.'+sessionMac(key,token,env),SESSION_TTL/1000)});
 }
 if(url.pathname!==app&&!url.pathname.startsWith(app+'/'))return fail('not_found',404);
 const account=await sessionDetails(req,env),tenant=account?.tenant;
 if(!tenant)return isGet&&url.pathname===app?go(base):fail('unauthorized',401);
 const store=stub(env,'school-data-v1:'+tenant),sub=url.pathname.slice(app.length);
 if(isGet&&sub===''){
  const r=await store.fetch(new Request('https://school-data.internal/state'));
  if(!r.ok)return fail('unavailable',503);
  return new Response(req.method==='HEAD'?null:withAccountProfile(publicWorkspaceHTML(legacy,await r.json()),{email:account.email,role:'صاحب حساب المدرسة',method:'البريد الإلكتروني وكلمة المرور',logout:base+'/logout',reset:base+'/reset'}),{headers:workspaceHeaders});
 }
 if(isGet&&sub==='/manifest.webmanifest')return J({id:app,name:'جدول الذات',start_url:app,scope:base+'/',display:'standalone',lang:'ar',dir:'rtl'},200,{'Content-Type':'application/manifest+json'});
 if(sub==='/api/monitor-signal')return fail('unavailable',403);
 if(sub!=='/api/schedule'&&sub!=='/api/backups')return fail('not_found',404);
 if(req.method==='GET'&&sub==='/api/backups')return store.fetch(new Request('https://school-data.internal'+sub+url.search));
 if((sub==='/api/schedule'&&req.method==='PUT'||sub==='/api/backups'&&req.method==='POST')&&req.headers.get('Origin')===url.origin&&req.headers.get('Content-Type')?.split(';')[0].trim()==='application/json'){
  let x;try{x=await read(req,sub==='/api/backups'?2000:1500000)}catch{return fail('invalid',400);}
  return store.fetch(new Request('https://school-data.internal'+sub,{method:req.method,body:JSON.stringify(x)}));
 }
 return fail('method',405);
}
