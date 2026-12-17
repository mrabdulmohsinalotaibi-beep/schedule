const uid=/^[a-f0-9]{64}$/;
const origin='https://schedule.athat.app';
const ch='__Host-athat_schedule_flow', sess='__Host-athat_schedule_session';
const te=new TextEncoder(), now=()=>Date.now();
const day=86400000;
const otpTTL=10*60000, sessionTTL=400*day, rememberSeconds=sessionTTL/1000;
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const rand=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async val=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',te.encode(val))));
const hmac=async(key,val)=>hex(new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',te.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']),te.encode(val))));
function eq(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
function newCode(){let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0];}while(n>=4294000000);return String(n%1000000).padStart(6,'0');}
function cookie(r,name){const items=(r.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));const v=items.length===1?items[0].slice(name.length+1):'';return uid.test(v)?v:'';}
function tag(name,value,ttl){return name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+ttl;}
const j=(v,status=200,h={})=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...h}});
const ex=(req)=>req.method==='POST'&&req.headers.get('Origin')===origin&&req.headers.get('Content-Type')?.split(';')[0].trim()==='application/json';
async function body(req){
 const rs=req.body?.getReader();if(!rs)throw Error('missing');let n=0, data=[];
 while(true){const k=await rs.read();if(k.done)break;n+=k.value.length;if(n>1024){void rs.cancel().catch(()=>{});throw Error('large');}data.push(k.value);}
 return JSON.parse(await new Blob(data).text());
}
const ok=()=>j({ok:true});
export async function ownAuthDO(storage,req,env){
 if(req.method!=='POST')return j({},405);
 const op=new URL(req.url).pathname.slice('/__scheduleauth/'.length);
 let x;try{x=await body(req);}catch{return j({},400);}
 if(!x||typeof x!=='object')return j({},400);
 if(op==='link'){
   if(!uid.test(x.scope||''))return j({},400);
   return storage.transaction(async tx=>{const m=await tx.get('ownerScope');
     if(m&&!eq(m,x.scope))return j({error:'identity_conflict'},409);
     if(!m)await tx.put('ownerScope',x.scope);return ok();
   });
 }
 if(op==='ready')return j({linked:uid.test(await storage.get('ownerScope')||'')});
 if(op==='linked-owner-scope'){
   const scope=await storage.get('ownerScope');
   return uid.test(scope||'')?j({scope}):j({},409);
 }
 if(['session','touch','signout'].includes(op)){
   if(!uid.test(x.token||''))return j({},401);
   const k='session:'+await digest(x.token);
   if(op==='signout'){await storage.delete(k);return ok();}
   if(op==='touch')return storage.transaction(async tx=>{
     const m=await tx.get(k),time=now();
     if(!(m?.until>time&&uid.test(m.scope)))return j({},401);
     // Renew at most once a day; read-only auth and background requests never renew.
     if(m.until<time+sessionTTL-day){m.until=time+sessionTTL;await tx.put(k,m);}
     return j({expires:m.until});
   });
   const m=await storage.get(k);return m?.until>now()&&uid.test(m.scope)?j({scope:m.scope,expires:m.until}):j({},401);
 }
 if(!uid.test(x.flow||''))return j({},400);
 const flow=await digest(x.flow), k='otp:'+flow;
 if(op==='request'){
   if(!eq(x.email,env.OWNER_EMAIL))return ok();
   if(!env.OTP_EMAIL||!env.OTP_FROM||typeof env.OTP_MAC_KEY!=='string'||env.OTP_MAC_KEY.length!==64)return j({error:'unavailable'},503);
   const code=newCode(), time=now(), mac=await hmac(env.OTP_MAC_KEY,flow+':'+code);
   const result=await storage.transaction(async tx=>{
     const owner=await tx.get('ownerScope');if(!uid.test(owner||''))return 'link_required';
     const sender=(await tx.get('sendQuota')||[]).filter(t=>time-t<3600000);
     if(sender.length>=8||sender.some(t=>time-t<60000))return 'slow';
     sender.push(time);await tx.put('sendQuota',sender);
     await tx.put(k,{mac,until:time+otpTTL,attempts:0,pending:true});return 'send';
   });
   if(result!=='send')return j({error:result},result==='slow'?429:409);
   try{
     await sendOwnerCode(env,code,mac);
   }catch{await storage.delete(k);return j({error:'unavailable'},503);}
   await storage.transaction(async tx=>{const v=await tx.get(k);if(v?.mac===mac){v.pending=false;await tx.put(k,v);}});
   await prune(storage);return ok();
 }
 if(op==='verify'){
   if(!/^\d{6}$/.test(x.code||'')||typeof env.OTP_MAC_KEY!=='string'||env.OTP_MAC_KEY.length!==64)return j({error:'invalid'},401);
   const mac=await hmac(env.OTP_MAC_KEY,flow+':'+x.code),token=rand(), sessionKey='session:'+await digest(token);
   const passed=await storage.transaction(async tx=>{
     const v=await tx.get(k);if(!v||v.pending)return false;
     if(v.until<=now()||v.attempts>=5){await tx.delete(k);return false;}
     if(!eq(v.mac,mac)){v.attempts++;if(v.attempts>=5)await tx.delete(k);else await tx.put(k,v);return false;}
     const scope=await tx.get('ownerScope');if(!uid.test(scope||''))return false;
     await tx.delete(k);await tx.put(sessionKey,{scope,until:now()+sessionTTL});return true;
   });
   await prune(storage);return passed?j({ok:true,token}):j({error:'invalid'},401);
 }
 return j({},404);
}
async function prune(storage){
 for(const p of ['otp:','session:']){
   const old=await storage.list({prefix:p,limit:128});
   const keys=[...old].filter(([,v])=>v.until<=now()).map(([k])=>k);
   if(keys.length)await storage.delete(keys);
 }
}
export function ownLoginEnabled(env){return Boolean(env.OTP_EMAIL&&env.OTP_FROM&&typeof env.OTP_MAC_KEY==='string'&&env.OTP_MAC_KEY.length===64);}
function call(env,op,payload){const store=env.SCHEDULE.get(env.SCHEDULE.idFromName('owner-login-v1'));return store.fetch(new Request('https://own-login.internal/__scheduleauth/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));}
export function connectOwnLogin(env,scope){return call(env,'link',{scope});}
// Called only after this Worker's own application-audience JWT authenticates an explicitly configured additional owner identity.
export async function linkedOwnerScope(env){
 if(!ownLoginEnabled(env))return false;
 const r=await call(env,'linked-owner-scope',{});
 if(!r.ok)return false;
 const {scope}=await r.json();return uid.test(scope||'')?scope:false;
}
export async function ownScope(req,env){
 if(!ownLoginEnabled(env))return false;
 const token=cookie(req,sess);if(!token)return false;
 const r=await call(env,'session',{token});if(!r.ok)return false;
 const {scope}=await r.json();return uid.test(scope||'')?scope:false;
}
const pageHeaders={'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; img-src data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const skin=original=>original.replace('</style>',`[hidden]{display:none!important}form label{display:block;margin:16px 0 8px;font-weight:700}input,button{width:100%;min-height:48px;font:inherit;border-radius:12px}input{border:1px solid #a6b3a4;padding:10px 12px;color:#202820}button{border:0;background:#26372a;color:#fff;font-weight:700;margin-top:12px;cursor:pointer}button:disabled{opacity:.65}button.plain{background:#eef1eb;color:#26372a}input:focus-visible,button:focus-visible{outline:3px solid #628f4d;outline-offset:2px}#auth-message{line-height:1.6}</style>`);
export async function ownLoginRoute(req,env,url,original,script){
 if(!ownLoginEnabled(env))return null;
 if(url.pathname==='/login/signout'&&req.method==='GET'){
   const card='<form id="signout-form"><button>تأكيد تسجيل الخروج</button></form><p id="auth-message" role="status"></p><a class="secondary" href="/login/workspace">رجوع إلى الجدول</a><script src="/login/auth.js" defer></script>';
   return new Response(skin(original).replace(/<a class="sign" href="\/">.*?<\/a><a class="secondary" href="\/local">.*?<\/a>/,()=>card).replace('تابع بحسابك المعتمد. في الخطوة التالية، ترسل Cloudflare رمز تحقق إلى بريدك.','تسجيل الخروج من هذا المتصفح لا يمسح الجدول المحفوظ.'),{headers:pageHeaders});
 }
 if(url.pathname==='/login'&&['GET','HEAD'].includes(req.method)){
   if(await ownScope(req,env))return new Response(null,{status:303,headers:{...pageHeaders,Location:'/login/workspace'}});
   const ready=await call(env,'ready',{}).then(x=>x.json());
   const contents=ready.linked?`<form id="email-form"><label for="owner-email">البريد الإلكتروني</label><input id="owner-email" type="email" inputmode="email" autocomplete="username" required maxlength="120" dir="ltr"><button>إرسال رمز الدخول</button></form><form id="otp-form" hidden><label for="otp">رمز التحقق</label><input id="otp" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" dir="ltr"><button>دخول</button><button class="plain" type="button" id="edit-email">تغيير البريد أو إعادة الإرسال</button></form><p id="auth-message" role="status" aria-live="polite"></p><script src="/login/auth.js" defer></script>`:`<p class="detail">اربط حسابك الحالي مرة واحدة حتى يظهر لك جدولك المحفوظ على هذا الجهاز وتستمر المزامنة مع أجهزتك.</p><a class="sign" href="/connect-login">ربط حسابي الحالي</a>`;
   const html=skin(original).replace(/<a class="sign" href="\/">.*?<\/a><a class="secondary" href="\/local">.*?<\/a>/,()=>contents+'<a class="secondary" href="/">الدخول بالطريقة السابقة</a>').replace('تابع بحسابك المعتمد. في الخطوة التالية، ترسل Cloudflare رمز تحقق إلى بريدك.',ready.linked?'أرسل رمز تحقق إلى بريد حسابك المعتمد، ثم أدخله هنا.':'الدخول بالبريد والرمز من داخل الموقع.');
   const fresh=cookie(req,ch)||rand();return new Response(req.method==='HEAD'?null:html,{headers:{...pageHeaders,'Set-Cookie':tag(ch,fresh,1800)}});
 }
 if(url.pathname==='/login/activity.js'&&['GET','HEAD'].includes(req.method))
   return new Response(req.method==='HEAD'?null:'('+idleClient.toString()+')();',{headers:{...pageHeaders,'Content-Type':'text/javascript; charset=utf-8'}});
 if(url.pathname==='/login/activity'){
   const touch=req.method==='POST'&&ex(req)&&req.headers.get('Sec-Fetch-Site')!=='cross-site';
   if(!touch&&req.method!=='GET')return j({},403);
   const token=cookie(req,sess);if(!token)return j({},401);
   const r=await call(env,touch?'touch':'session',{token});
   if(r.status===401)return j({},401,{'Set-Cookie':tag(sess,'',0)});
   if(!r.ok)return j({},503);
   const {expires}=await r.json();
   const time=now();
   const ttl=Math.min(rememberSeconds,Math.max(1,Math.ceil((expires-time)/1000)));
   // Older open tabs use the returned timestamp directly with setTimeout.
   // Give them a bounded checkpoint, not the full multi-month expiry.
   const checkpoint=Math.min(expires,time+day);
   return j({expires:checkpoint},200,touch?{'Set-Cookie':tag(sess,token,ttl)}:{});
 }
 if(url.pathname==='/login/auth.js'&&req.method==='GET')return new Response(script,{headers:{...pageHeaders,'Content-Type':'text/javascript; charset=utf-8'}});
 const mapping={'/login/request':'request','/login/verify':'verify','/login/signout':'signout'};
 const op=Object.hasOwn(mapping,url.pathname)?mapping[url.pathname]:null;if(!op)return null;
 if(!ex(req))return j({},403);
 let x;try{x=await body(req);}catch{return j({},400);}
 if(!x||typeof x!=='object')return j({},400);
 if(op==='signout'){
   const token=cookie(req,sess);if(token)await call(env,'signout',{token});return j({ok:true},200,{'Set-Cookie':tag(sess,'',0)});
 }
 const flow=cookie(req,ch);if(!flow)return j({error:'reload'},400);
 if(op==='request') {
   if(typeof x.email!=='string'||x.email.length>120)return j({},400);
   return call(env,op,{flow,email:x.email.trim().toLowerCase()});
 }
 if(typeof x.code!=='string'||!/^\d{6}$/.test(x.code))return j({error:'invalid'},400);
 const result=await call(env,op,{flow,code:x.code});
 if(!result.ok)return j({error:'invalid'},401);
 const {token}=await result.json();if(!uid.test(token||''))return j({},503);
 return j({ok:true},200,{'Set-Cookie':tag(sess,token,rememberSeconds)});
}

function idleClient(){
 let inFlight=false,last=0,queued=false,timer=0,deadline=0,clock=0,closed=false;
 const sleep=60000;
 function reauth(){
  closed=true;clearTimeout(timer);clearTimeout(clock);
  if(document.getElementById('athatSessionEnded'))return;
  const panel=document.createElement('dialog');panel.id='athatSessionEnded';
  panel.addEventListener('cancel',e=>e.preventDefault());
  const title=document.createElement('h2');title.textContent='انتهت جلسة الدخول';
  const note=document.createElement('p');note.textContent='سجّل دخولك من جديد. بيانات الجدول المحفوظة على جهازك ما تنحذف.';
  const a=document.createElement('a');a.href='/login';a.textContent='تسجيل الدخول';
  panel.append(title,note,a);document.body.append(panel);panel.showModal();
 }
 function arm(){clearTimeout(clock);clock=setTimeout(()=>{if(!document.hidden)void ping(false);},Math.max(500,Math.min(86401000,deadline-Date.now()+1000)));}
 function flush(){clearTimeout(timer);timer=setTimeout(()=>{if(queued&&!document.hidden)void ping(true);},Math.max(0,last+sleep-Date.now()));}
 async function ping(touch){
  if(closed||inFlight)return;
  inFlight=true;if(touch){queued=false;last=Date.now();}
  try{
   const r=await fetch('/login/activity',{method:touch?'POST':'GET',credentials:'same-origin',cache:'no-store',...(touch?{headers:{'Content-Type':'application/json'},body:'{}',keepalive:true}:{})});
   if(r.status===401){reauth();return;}
   if(r.ok){const {expires}=await r.json();if(Number.isFinite(expires)){deadline=expires;arm();}}
  }catch{}
  finally{inFlight=false;if(queued&&!document.hidden&&!closed)flush();}
 }
 for(const type of ['pointerdown','keydown','wheel','touchstart'])addEventListener(type,e=>{if(e.isTrusted&&!document.hidden&&!closed){queued=true;flush();}},{capture:true,passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){if(queued&&!inFlight){clearTimeout(timer);void ping(true);}}else if(!closed){queued=true;flush();}});
 // A visible open of the authenticated workspace counts; background signaling never does.
 if(!document.hidden)void ping(true);else void ping(false);
}

async function sendOwnerCode(env,code,fingerprint){
 const subject='رمز تسجيل الدخول إلى جدول الذات';
 const text='رمز الدخول: '+code+'. صالح لمدة عشر دقائق. لا تشارك الرمز مع أحد. إذا لم تطلبه، تجاهل هذه الرسالة.';
 if(typeof env.RESEND_API_KEY==='string'&&/^re_[A-Za-z0-9_-]{10,180}$/.test(env.RESEND_API_KEY)){
  try{
   const r=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(5000),
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'schedule-owner/'+fingerprint},
    body:JSON.stringify({from:'جدول الذات <schedule-activation@mail.athat.app>',to:[env.OWNER_EMAIL],subject,text})});
   if(r.ok){const answer=await r.json();if(typeof answer.id==='string'&&/^[a-f0-9-]{36}$/i.test(answer.id))return;}
   else {void r.body?.cancel().catch(()=>{});}
  }catch{}
 }
 await env.OTP_EMAIL.send({from:{name:'جدول الذات',email:env.OTP_FROM},to:env.OWNER_EMAIL,subject,text});
}
