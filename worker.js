import {publicAccountRoute,publicAccountStore,publicAccountsEnabled,initializePublicSchedule,withAccountProfile} from './public-accounts.js';
import {enhanceSimpleNavigation} from './simple-navigation.js';
import {enhanceSchedulePdfImport} from './schedule-pdf-import.js';
import schedulePdfJs from './vendor/schedule-pdf/pdf.min.mjs.txt';
import schedulePdfWorker from './vendor/schedule-pdf/pdf.worker.min.mjs.txt';
import {deputyCookie,deputyToken,deputyPost,teamRead,deputyStoreCall,handleDeputyStore} from './deputy-auth.js';
import {deputyHTML} from './deputy-ui.js';
import {installDeputyOwner} from './deputy-owner.js';
import {createDeputyCoverPolicy} from './deputy-cover-policy.js';
import {enhanceHijriDates} from './schedule-hijri.js';
import {enhanceSchedulePortfolio,validateSchedulePortfolio} from './schedule-portfolio.js';
import {enhanceCoverOperations} from './cover-operations.js';
import {ownAuthDO,ownLoginEnabled,ownLoginRoute,connectOwnLogin,ownScope,linkedOwnerScope} from './own-login.js';
import UI from './ui.js';
import LEGACY_UI from './ui-legacy.js';
import { DurableObject } from 'cloudflare:workers';
const transportStart=UI.indexOf('function createSchedulePeerSync('),transportEnd=UI.indexOf('// Only combine independent edits',transportStart);
if(transportStart<0||transportEnd<0)throw Error('Missing team transport');
const deputyTransport=UI.slice(transportStart,transportEnd).replace('return {start,stop,send,peers};','return {start,stop,send,peers,id};').replace("let next=1600;","let next=endpoint.includes('/login/team')?3000:1600;");
const teamUI=installDeputyOwner(UI.replace('return {start,stop,send,peers};','return {start,stop,send,peers,id};').replace("let next=1600;","let next=endpoint.includes('/login/team')?3000:1600;").replace('function settings(){let s=data.settings;return `','function settings(){let s=data.settings;return `<section class="panel"><h2>فريق المدرسة</h2><p>متابعة الجدول وتوزيع الانتظار بحساب منفصل.</p>${btn("صلاحيات فريق المدرسة","openDeputyAccounts()","primary")}</section>'),createDeputyCoverPolicy);
const baseOpsUI=enhanceHijriDates(enhanceSchedulePortfolio(enhanceCoverOperations(teamUI),true)), baseOpsLegacyUI=enhanceHijriDates(enhanceSchedulePortfolio(enhanceCoverOperations(LEGACY_UI),false));
const opsUI=enhanceSimpleNavigation(enhanceSchedulePdfImport(baseOpsUI)),opsLegacyUI=enhanceSimpleNavigation(enhanceSchedulePdfImport(baseOpsLegacyUI));
const HOST='schedule.athat.app',ISS='https://curly-bonus-2d13.cloudflareaccess.com';
const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const json=(v,status=200)=>Response.json(v,{status,headers});
const safe=v=>JSON.stringify(v).replace(/</g,'\\u003c');
const dec=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const parse=s=>JSON.parse(new TextDecoder().decode(dec(s)));
let jwks=null,until=0;
async function authenticated(req,env){
 try{const token=req.headers.get('Cf-Access-Jwt-Assertion');if(!token||token.length>20000)return false;
 const p=token.split('.');if(p.length!==3)return false;const h=parse(p[0]),c=parse(p[1]),now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||typeof h.kid!=='string'||c.iss!==ISS||!Array.isArray(c.aud)||!c.aud.includes(env.ACCESS_AUD)||typeof c.exp!=='number'||c.exp<=now||(c.nbf&&c.nbf>now)||!c.email||c.email.length>254)return false;
 const email=typeof c.email==='string'?c.email.toLowerCase():'';
 const additional=email!==env.OWNER_EMAIL;
 if(additional&&(!env.ACCESS_UNIFIED_OWNER_EMAIL||email!==env.ACCESS_UNIFIED_OWNER_EMAIL))return false;
 if(!jwks||Date.now()>until||!jwks.some(k=>k.kid===h.kid)){const res=await fetch(ISS+'/cdn-cgi/access/certs');if(!res.ok)return false;jwks=(await res.json()).keys;until=Date.now()+300000;}
 const key=jwks.find(k=>k.kid===h.kid&&k.kty==='RSA');if(!key)return false;
 const pub=await crypto.subtle.importKey('jwk',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(typeof c.sub!=='string'||!c.sub||c.sub.length>160||!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pub,dec(p[2]),new TextEncoder().encode(p[0]+'.'+p[1])))return false;
 if(additional)return await linkedOwnerScope(env);
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ISS+'|'+c.sub))),b=>b.toString(16).padStart(2,'0')).join('');
 }catch{return false;}
}
function valid(x){return x&&x.version===1&&Array.isArray(x.days)&&x.days.length===5&&x.periods===7&&Array.isArray(x.teachers)&&x.teachers.length<=500&&x.teachers.every(t=>typeof t.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(t.id)&&typeof t.name==='string'&&Array.isArray(t.slots)&&t.slots.length===35&&t.slots.every(s=>s&&typeof s.value==='string'&&typeof s.note==='string'))&&new Set(x.teachers.map(t=>t.id)).size===x.teachers.length&&Array.isArray(x.absences)&&x.absences.every(a=>a&&/^[a-zA-Z0-9_-]{1,128}$/.test(a.id)&&/^[a-zA-Z0-9_-]{1,128}$/.test(a.t)&&typeof a.date==='string')&&Array.isArray(x.covers)&&x.covers.every(c=>c&&/^[a-zA-Z0-9_-]{1,128}$/.test(c.id)&&/^[a-zA-Z0-9_-]{1,128}$/.test(c.t)&&/^[a-zA-Z0-9_-]{1,128}$/.test(c.sub)&&Number.isInteger(c.p)&&c.p>=0&&c.p<7&&typeof c.date==='string')&&Array.isArray(x.history)&&x.settings&&typeof x.school==='string'}
const scheduleSignalId=/^[a-f0-9]{32}$/;
const scheduleSignalKey=/^[a-f0-9]{64}$/;
function scheduleSignalDescription(s){
 if(typeof s!=='string'||s.length>35000||!s.startsWith('v=0\r\n')||/[\0]/.test(s))return false;
 const media=s.split('\r\n').filter(line=>line.startsWith('m='));
 return media.length===1&&/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0]);
}
async function scheduleSignalRead(req){
 if(Number(req.headers.get('content-length')||0)>40000||!req.body)throw Error('invalid');
 const reader=req.body.getReader(),chunks=[];let total=0;
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>40000){void reader.cancel().catch(()=>{});throw Error('large');}chunks.push(value);}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
async function schedulePeerSignal(room,req){
 if(req.method!=='POST'||new URL(req.url).pathname!=='/api/peer-signal')return json({error:'not found'},404);
 let x;try{x=await scheduleSignalRead(req)}catch{return json({error:'invalid'},400)}
 if(!x||!['pulse','offer','answer'].includes(x.op)||typeof x.id!=='string'||!scheduleSignalId.test(x.id)||typeof x.key!=='string'||!scheduleSignalKey.test(x.key))return json({error:'invalid'},400);
 const allowed=x.op==='pulse'?['op','id','key','acks']:['op','id','key','to','session','sdp'];
 if(Object.keys(x).some(k=>!allowed.includes(k)))return json({error:'invalid'},400);
 if(x.op==='pulse'&&(!Array.isArray(x.acks)||x.acks.length>32||x.acks.some(a=>typeof a!=='string'||!scheduleSignalId.test(a))))return json({error:'invalid'},400);
 if(x.op!=='pulse'&&(typeof x.to!=='string'||!scheduleSignalId.test(x.to)||x.to===x.id||typeof x.session!=='string'||!scheduleSignalId.test(x.session)||!scheduleSignalDescription(x.sdp)||(x.op==='offer'&&x.id>x.to)||(x.op==='answer'&&x.id<x.to)))return json({error:'invalid'},400);
 const now=Date.now();
 for(const [id,member]of room)if(now-member.seen>45000)room.delete(id);
 let sender=room.get(x.id);
 if(!sender){if(x.op!=='pulse')return json({error:'peer not present'},410);if(room.size>=12)return json({error:'room full'},429);sender={key:x.key,seen:now,messages:[],sent:[],lastPulse:0};room.set(x.id,sender);}
 if(sender.key!==x.key)return json({error:'wrong peer key'},403);
 if(x.op==='pulse'){
  if(now-sender.lastPulse<600)return json({error:'slow down'},429);
  sender.seen=sender.lastPulse=now;const ack=new Set(x.acks);
  sender.messages=sender.messages.filter(m=>now-m.at<=30000&&!ack.has(m.mid)&&room.has(m.from));
  return json({peers:[...room.keys()].filter(id=>id!==x.id).sort(),messages:sender.messages.map(({at,...m})=>m)});
 }
 const to=room.get(x.to);if(!to)return json({error:'peer not present'},410);
 sender.sent=sender.sent.filter(at=>now-at<30000);if(sender.sent.length>=24)return json({error:'slow down'},429);sender.sent.push(now);
 to.messages=to.messages.filter(m=>now-m.at<=30000&&room.has(m.from));if(to.messages.length>=24)return json({error:'mailbox full'},429);
 to.messages.push({mid:crypto.randomUUID().replace(/-/g,''),from:x.id,session:x.session,op:x.op,sdp:x.sdp,at:now});return json({ok:true});
}

export class ScheduleStore extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.authEnv=env;this.storage=ctx.storage;this.sql=ctx.storage.sql;this.sql.exec('CREATE TABLE IF NOT EXISTS schedule (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL, original TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS schedule_snapshots (key TEXT PRIMARY KEY, kind TEXT NOT NULL, revision INTEGER NOT NULL, saved_at TEXT NOT NULL, label TEXT NOT NULL, data TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS local_schedule_migration (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, receipt TEXT NOT NULL)');}
 snapshot(row,kind,key,label){this.sql.exec('INSERT OR IGNORE INTO schedule_snapshots (key,kind,revision,saved_at,label,data) VALUES (?,?,?,?,?,?)',key,kind,row.revision,new Date().toISOString(),label,row.data);}
 prune(kind,limit){this.sql.exec('DELETE FROM schedule_snapshots WHERE kind=? AND key NOT IN (SELECT key FROM schedule_snapshots WHERE kind=? ORDER BY saved_at DESC, revision DESC LIMIT ?)',kind,kind,limit);}
 async legacy(req){const url=new URL(req.url);if(this.migration())return json({error:'local storage only'},410);
 
 if(url.pathname==='/api/backups'){
  if(req.method==='GET'){const key=url.searchParams.get('key');if(key){const rows=this.sql.exec('SELECT key,kind,revision,saved_at,label,data FROM schedule_snapshots WHERE key=?',key).toArray();return rows.length?json({...rows[0],data:JSON.parse(rows[0].data)}):json({error:'not found'},404);}return json({items:this.sql.exec('SELECT key,kind,revision,saved_at,label FROM schedule_snapshots ORDER BY saved_at DESC,revision DESC').toArray()});}
  if(req.method==='POST'){let p;try{const raw=await req.text();if(raw.length>2000)return json({error:'invalid'},400);p=JSON.parse(raw)}catch{return json({error:'invalid'},400)}if(!p||!Number.isInteger(p.revision)||typeof p.label!=='string'||!p.label.trim()||p.label.length>120)return json({error:'invalid'},400);
   return this.storage.transactionSync(()=>{if(this.migration())return json({error:'local storage only'},410);const row=this.sql.exec('SELECT revision,data FROM schedule WHERE id=1').one();if(row.revision!==p.revision)return json({error:'conflict'},409);if(this.sql.exec("SELECT COUNT(*) AS n FROM schedule_snapshots WHERE kind='archive'").one().n>=12)return json({error:'archive limit'},409);const key='archive-'+crypto.randomUUID();this.snapshot(row,'archive',key,p.label.trim());return json({key});});}
  return json({error:'method'},405);
 }
 if(req.method==='GET'){const row=this.sql.exec('SELECT revision,data,original FROM schedule WHERE id=1').toArray()[0];return row?json({revision:row.revision,data:JSON.parse(row.data),original:JSON.parse(row.original)}):json({error:'legacy schedule unavailable'},404);}
 if(req.method==='PUT'){let payload;try{const raw=await req.text();if(new TextEncoder().encode(raw).length>1500000)return json({error:'too large'},413);payload=JSON.parse(raw)}catch{return json({error:'invalid'},400)}
 if(!payload||!Number.isInteger(payload.revision)||payload.revision<0||(!valid(payload.data)||!validateSchedulePortfolio(payload.data,valid)))return json({error:'invalid'},400);
 
 return this.storage.transactionSync(()=>{if(this.migration())return json({error:'local storage only'},410);const row=this.sql.exec('SELECT revision,data FROM schedule WHERE id=1').one();if(row.revision!==payload.revision)return json({error:'conflict'},409);
 const now=new Date(),day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 this.snapshot(row,'recent','rev-'+row.revision,'قبل التعديل');this.snapshot(row,'daily','day-'+day,'بداية يوم التعديل');this.prune('recent',12);this.prune('daily',7);
 const updated=this.sql.exec('UPDATE schedule SET revision=revision+1,data=? WHERE id=1 AND revision=? RETURNING revision',JSON.stringify(payload.data),payload.revision).toArray();return updated.length?json({revision:updated[0].revision}):json({error:'conflict'},409);});}
 return json({error:'method'},405);
 }
 migration(){return this.sql.exec('SELECT revision,receipt FROM local_schedule_migration WHERE id=1').toArray()[0]||null;}
 async fetch(req){
  const url=new URL(req.url);
  if(url.hostname==='school-auth.internal'){try{return await publicAccountStore(this.storage,req,this.authEnv);}catch{return json({error:'unavailable'},503);}}
  if(url.hostname==='school-data.internal'){
   if(req.method==='GET'&&url.pathname==='/state'){initializePublicSchedule(this.sql);return this.legacy(req);}
   if((url.pathname==='/api/schedule'&&req.method==='PUT')||(url.pathname==='/api/backups'&&['GET','POST'].includes(req.method))){initializePublicSchedule(this.sql);return this.legacy(req);}
   return new Response(null,{status:404});
  }
  if(url.hostname==='team.internal')return handleDeputyStore(this,req,this.authEnv,schedulePeerSignal);
  if(url.hostname==='own-login.internal'&&url.pathname.startsWith('/__scheduleauth/'))return ownAuthDO(this.storage,req,this.authEnv);
  if(url.pathname==='/api/peer-signal')return schedulePeerSignal((this.scheduleSignalRoom??=new Map()),req);
  if(url.pathname!=='/api/local-migration')return this.legacy(req);
  if(req.method==='GET'){
   const seal=this.migration(),key=url.searchParams.get('archive'),copy=url.searchParams.get('copy')==='1';
   if(!key&&!copy)return json({sealed:Boolean(seal)});
   if(seal)return json({error:'legacy copy disabled'},410);
   if(key){
    if(!/^[a-zA-Z0-9-]{1,90}$/.test(key))return json({error:'invalid backup key'},400);
    const item=this.sql.exec('SELECT key,kind,revision,saved_at,label,data FROM schedule_snapshots WHERE key=?',key).toArray()[0];
    return item?json({...item,data:JSON.parse(item.data)}):json({error:'missing backup'},404);
   }
   const row=this.sql.exec('SELECT revision,data,original FROM schedule WHERE id=1').toArray()[0];
   if(!row)return json({error:'migration source missing'},404);
   const items=this.sql.exec('SELECT key,kind,revision,saved_at,label FROM schedule_snapshots ORDER BY saved_at DESC,revision DESC').toArray();
   return json({revision:row.revision,data:JSON.parse(row.data),original:JSON.parse(row.original),items});
  }
  if(req.method!=='POST')return json({error:'method'},405);
  let x;try{const reader=req.body?.getReader();if(!reader)return json({error:'invalid'},400);let total=0, buf=[];while(true){const r=await reader.read();if(r.done)break;total+=r.value.length;if(total>512){void reader.cancel().catch(()=>{});return json({error:'invalid'},400)}buf.push(r.value);}x=JSON.parse(await new Blob(buf).text());}catch{return json({error:'invalid'},400)}
  if(!x||Object.keys(x).sort().join(',')!=='receipt,revision'||!Number.isSafeInteger(x.revision)||x.revision<0||typeof x.receipt!=='string'||!(/^[a-f0-9-]{36}$/).test(x.receipt))return json({error:'invalid'},400);
  return this.storage.transactionSync(()=>{
   const last=this.migration();if(last)return last.revision===x.revision&&last.receipt===x.receipt?json({sealed:true}):json({error:'already migrated'},409);
   const state=this.sql.exec('SELECT revision FROM schedule WHERE id=1').toArray()[0];
   if(state?.revision!==x.revision)return json({error:'version changed'},409);
   this.sql.exec('INSERT INTO local_schedule_migration VALUES(1,?,?)',x.revision,x.receipt);return json({sealed:true});
  });
 }
}
const LOGIN_PAGE="<!doctype html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>تسجيل الدخول | جدول الذات</title><style>\n*{box-sizing:border-box}body{margin:0;background:#f1f3ed;color:#202820;font:16px system-ui,sans-serif}main{width:min(92%,480px);margin:clamp(30px,10vh,96px) auto}header{background:#26372a;color:#fff;border-radius:24px 24px 0 0;padding:30px 26px}header span{color:#d1dfc6;font-size:.8rem;letter-spacing:.23em}h1{font-size:2.25rem;margin:10px 0 2px}header p{color:#e3ecde;margin:0}.panel{background:#fff;border:1px solid #d7ded1;border-top:0;border-radius:0 0 24px 24px;padding:26px;box-shadow:0 18px 48px #26372a17}h2{margin:0 0 6px;font-size:1.45rem}.detail{color:#526254;line-height:1.8;margin:0 0 20px}.wordmark{display:flex;align-items:center;gap:12px}.wordmark img{border-radius:12px;background:#fff}.sign{display:flex;min-height:52px;align-items:center;justify-content:center;background:#26372a;color:white;text-decoration:none;font-weight:700;border-radius:12px}.sign:hover{background:#344d37}.sign:focus-visible,.secondary:focus-visible{outline:3px solid #628f4d;outline-offset:3px}.secondary{display:block;text-align:center;padding:16px 0 0;color:#354e3a;font-weight:650}.notice{background:#ecf1e7;padding:10px 12px;border-radius:10px}footer{text-align:center;font-size:.85rem;color:#526254;margin-top:20px}\n</style></head><body><main><header><div class=\"wordmark\"><img src=\"data:image/png;base64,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\" alt=\"\" width=\"46\" height=\"46\"><span lang=\"en\" dir=\"ltr\">ATHAT</span></div><h1>جدول الذات</h1><p>الجداول المدرسية وحصص الانتظار</p></header><section class=\"panel\"><h2>تسجيل الدخول</h2><p class=\"detail\">تابع بحسابك المعتمد. في الخطوة التالية، ترسل Cloudflare رمز تحقق إلى بريدك.</p><a class=\"sign\" href=\"/\">متابعة إلى تسجيل الدخول</a><a class=\"secondary\" href=\"/local\">إعداد الحفظ والمزامنة</a></section><footer>الدخول للحساب المصرّح له فقط</footer></main></body></html>";
const brandedUi=html=>html.replaceAll('جداول الذات','جدول الذات').replaceAll('/cdn-cgi/access/logout','/cdn-cgi/access/logout?returnTo=https%3A%2F%2Fschedule.athat.app%2Flogin');

const OWN_LOGIN_SCRIPT="(() => {\n  const emailForm=document.querySelector('#email-form'), otpForm=document.querySelector('#otp-form'), status=document.querySelector('#auth-message');\n  const post=async(path, data)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(data)});\n  const texts={slow:'انتظر دقيقة على الأقل قبل طلب رمز آخر.',unavailable:'تعذر إرسال الرمز الآن. جرّب لاحقًا أو استخدم طريقة الدخول السابقة.',reload:'حدّث الصفحة وابدأ من جديد.',link_required:'اربط حسابك الحالي قبل طلب الرمز.'};\n  const show=(step)=>{emailForm.hidden=step!=='email';otpForm.hidden=step==='email';(step==='email'?document.querySelector('#owner-email'):document.querySelector('#otp')).focus();};\n  const submit=(form,op)=>{form?.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button:not([type=\"button\"])');if(btn.disabled)return;btn.disabled=true;status.textContent='لحظة…';try{await op();}catch{status.textContent='تعذر الاتصال. تأكد من الإنترنت وجرّب مرة ثانية.';}finally{btn.disabled=false;}});};\n  submit(emailForm,async()=>{\n    const r=await post('/login/request',{email:document.querySelector('#owner-email').value});\n    if(r.ok){show('otp');status.textContent='إذا كان البريد هو حسابك المعتمد، بيصلك الرمز. شيّك على الوارد والبريد غير الهام.';}\n    else{const a=await r.json().catch(()=>({}));status.textContent=texts[a.error]||'ما تم إرسال الرمز. جرّب مرة ثانية.';}\n  });\n  submit(otpForm,async()=>{\n    const input=document.querySelector('#otp');\n    const code=input.value.trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));\n    if(!/^\\d{6}$/.test(code)){status.textContent='أدخل الرمز المكوّن من ٦ أرقام.';return;}\n    const r=await post('/login/verify',{code});if(r.ok){location.replace('/login/workspace');return;}\n    status.textContent='الرمز غير صحيح أو انتهت صلاحيته. تحقّق منه أو اطلب رمزًا جديدًا.';\n  });\n  document.querySelector('#edit-email')?.addEventListener('click',()=>{status.textContent='';show('email');});\n  submit(document.querySelector('#signout-form'),async()=>{const r=await post('/login/signout',{});if(r.ok)location.replace('/login');else status.textContent='تعذّر تسجيل الخروج. جرّب مرة ثانية.';});\n})();\n";
const prefix='/login/workspace';
const internalUiPath=path=>path==='/'?prefix:prefix+path;
function ownUi(html){return html.replaceAll('/cdn-cgi/access/logout?returnTo=https%3A%2F%2Fschedule.athat.app%2Flogin','/login/signout').replace(/\/(api\/(?:schedule|backups|local-migration|peer-signal)|local|brand-icon\.png|manifest\.webmanifest|favicon\.ico)(?=[?'"\\])/g,(_,p)=>internalUiPath('/'+p));}

const teamPath='/login/team';
const teamHeaders={...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'same-origin'};
async function teamRoute(req,env,url){
 const path=url.pathname;
 if(path!==teamPath&&!path.startsWith(teamPath+'/'))return null;
 if(url.protocol!=='https:'&&url.hostname!=='127.0.0.1')return new Response('HTTPS required',{status:403,headers});
 const scope=await linkedOwnerScope(env);
 if(!scope)return new Response('الدخول غير متاح حتى يربط المالك حسابه.',{status:503,headers:teamHeaders});
 const token=deputyToken(req);
 const process=(op,x)=>deputyStoreCall(env,scope,op,x);
 if(path===teamPath&&['GET','HEAD'].includes(req.method)){
  const logged=Boolean(token&&(await process('who',{token})).ok);
  return new Response(req.method==='HEAD'?null:deputyHTML(logged,deputyTransport),{headers:teamHeaders});
 }
 if(!deputyPost(req))return json({error:'origin'},403);
 const op=path.slice(teamPath.length+1);
 let x;try{x=await teamRead(req,40000)}catch{return json({error:'invalid'},400)}
 if(!x||typeof x!=='object'||Array.isArray(x))return json({error:'invalid'},400);
 if(op.startsWith('admin/')){
  const owner=await ownScope(req,env)||await authenticated(req,env);
  if(owner!==scope)return json({error:'unauthorized'},403);
  const a=op.slice(6);
  if(a==='signal')return process('owner-signal',{actor:url.searchParams.get('account'),message:x});
  if(a==='check')return process('owner-check',x);
  if(['list','save','revoke'].includes(a))return process(a,x);
  return json({error:'not found'},404);
 }
 if(op==='signin'){
  const ip=req.headers.get('CF-Connecting-IP')||'unknown';
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('team-rate|'+scope+'|'+ip)));
  const note=Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
  const r=await process('login',{username:x.username,password:x.password,client:note});
  if(!r.ok)return r;
  const content=await r.json();
  return Response.json({ok:true},{headers:{...headers,'Set-Cookie':deputyCookie(content.token)}});
 }
 if(!token)return json({error:'unauthorized'},403);
 if(op==='signal')return process('deputy-signal',{token,message:x});
 if(op==='logout'){
  await process('logout',{token});
  return Response.json({ok:true},{headers:{...headers,'Set-Cookie':deputyCookie('',0)}});
 }
 return json({error:'not found'},404);
}

export default {async fetch(req,env){const url=new URL(req.url);if(url.hostname!==HOST)return new Response('Not found',{status:404,headers});
 const schools=await publicAccountRoute(req,env,url,opsLegacyUI);if(schools)return schools;
 if((req.method==='GET'||req.method==='HEAD')&&(url.pathname==='/login/schedule-pdf/v1/pdf.min.mjs'||url.pathname==='/login/schedule-pdf/v1/pdf.worker.min.mjs')){
  return new Response(req.method==='HEAD'?null:url.pathname.endsWith('/pdf.min.mjs')?schedulePdfJs:schedulePdfWorker,{headers:{...headers,'Cache-Control':'public, max-age=31536000, immutable','Content-Type':'text/javascript; charset=utf-8','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'"}});
 }
if(url.pathname==='/login/team'||url.pathname.startsWith('/login/team/'))return teamRoute(req,env,url);if(url.pathname==='/login'&&!ownLoginEnabled(env)){if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});return new Response(req.method==='HEAD'?null:LOGIN_PAGE,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});}const landing=publicAccountsEnabled(env)&&!env.PUBLIC_SIGNUP_TEST?LOGIN_PAGE.replace('</main>','<div class="panel"><a class="secondary" href="/login/schools">إنشاء حساب مدرسة أو الدخول بكلمة المرور</a></div></main>'):LOGIN_PAGE;const own=await ownLoginRoute(req,env,url,landing,OWN_LOGIN_SCRIPT);if(own)return own;
 if(url.pathname==='/connect-login'&&req.method==='GET'){
   if(!ownLoginEnabled(env))return new Response('Unavailable',{status:503,headers});
   const existing=await authenticated(req,env);if(!existing)return new Response('Access denied',{status:403,headers});
   const linked=await connectOwnLogin(env,existing);if(!linked.ok)return new Response('Account linking failed',{status:linked.status,headers});
   return new Response(null,{status:303,headers:{...headers,Location:'/login'}});
 }
 const personal=url.pathname===prefix||url.pathname.startsWith(prefix+'/');
 const scope=personal?await ownScope(req,env):await authenticated(req,env);
 if(!scope){if(personal&&req.method==='GET'&&[prefix,prefix+'/local'].includes(url.pathname))return new Response(null,{status:303,headers:{...headers,Location:'/login'}});return new Response('Access denied',{status:403,headers});}
 if(personal)url.pathname=url.pathname.slice(prefix.length)||'/';
 
 if((url.pathname==='/brand-icon.png'||url.pathname==='/favicon.ico')&&['GET','HEAD'].includes(req.method)){const bytes=Uint8Array.from(atob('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'),c=>c.charCodeAt(0));return new Response(req.method==='HEAD'?null:bytes,{headers:{...headers,'Content-Type':'image/png'}});}
 const store=env.SCHEDULE.get(env.SCHEDULE.idFromName('owner'));
 if(url.pathname==='/api/backups'||url.pathname==='/api/schedule'){
  const allowed=url.pathname==='/api/backups'?['GET','POST']:['PUT'];
  if(!allowed.includes(req.method))return json({error:'method'},405);
  if(req.method!=='GET'&&(req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json'))return json({error:'origin'},403);
  return store.fetch(new Request('https://internal'+url.pathname+url.search,req));
 }
 if(url.pathname==='/api/peer-signal'||url.pathname==='/api/local-migration'){
  if(req.method==='POST'&&(req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json'))return json({error:'origin'},403);
  if(url.pathname==='/api/peer-signal'&&req.method!=='POST')return json({error:'invalid method'},405);
  return store.fetch(new Request('https://internal'+url.pathname+url.search,req));
 }
  if(url.pathname==='/manifest.webmanifest'&&req.method==='GET')return json({id:'/',name:'جدول الذات',short_name:'جدول الذات',lang:'ar',dir:'rtl',start_url:personal?prefix:'/',scope:personal?prefix:'/',display:'standalone',theme_color:'#26372A',background_color:'#F5F6F1',icons:[{src:(personal?prefix:'')+'/brand-icon.png?v=2',sizes:'192x192',type:'image/png'}]});
 if((url.pathname==='/'||url.pathname==='/local')&&req.method==='GET'){
  const res=await store.fetch(new Request('https://internal/api/local-migration'));if(!res.ok)return new Response('Unavailable',{status:503,headers});
  const {sealed}=await res.json();let body;
  if(url.pathname==='/'&&!sealed){const legacy=await store.fetch(new Request('https://internal/state'));if(!legacy.ok)return new Response('Unavailable',{status:503,headers});
   const state=await legacy.json();body=(personal?ownUi(brandedUi(opsLegacyUI)):brandedUi(opsLegacyUI)).replace('__PRIVATE_ORIGINAL__',()=>safe(state.original)).replace('__PRIVATE_CURRENT__',()=>safe({data:state.data,revision:state.revision}));
  }else body=(personal?ownUi(brandedUi(opsUI)):brandedUi(opsUI)).replace('__PRIVATE_MODE__',()=>safe({scope,sealed}));
  if(personal)body=/<\/body>/i.test(body)?body.replace(/<\/body>/i,'<script defer src="/login/activity.js"></script></body>'):body+'<script defer src="/login/activity.js"></script>';
  const claim=personal?null:parse(req.headers.get('Cf-Access-Jwt-Assertion').split('.')[1]);
  body=withAccountProfile(body,{email:personal?env.OWNER_EMAIL:claim.email,name:typeof claim?.name==='string'?claim.name:null,role:'مالك الحساب',method:personal?'رمز التحقق بالبريد الإلكتروني':'Cloudflare Access',logout:personal?'/login/signout':'/cdn-cgi/access/logout?returnTo=https%3A%2F%2Fschedule.athat.app%2Flogin'});
  return new Response(body,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}});
 }
  return new Response('Not found',{status:404,headers});}};