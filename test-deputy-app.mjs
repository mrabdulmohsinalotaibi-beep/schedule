import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const mock=process.argv.includes('--mock-network');
function fixtureTransport({endpoint='/api/peer-signal',onMessage=()=>{},onPeer=()=>{},onStatus=()=>{}}={}){
 const rand=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
 const id=rand(16),key=rand(32);let timer,closed=false,roster=new Set();
 const post=(path,body)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 async function loop(){
  try{
   if(!endpoint.includes('/login/team'))return;
   const r=await post(endpoint,{op:'pulse',id,key,acks:[]});
   if(r.status===403||r.status===401){closed=true;onStatus('auth-required');return;}
   if(!r.ok)return;
   const next=new Set((await r.json()).peers);
   for(const p of roster)if(!next.has(p))onPeer(p,false);
   for(const p of next)if(!roster.has(p))onPeer(p,true);
   roster=next;
   const inbox=await post('/__test_transport',{id,kind:'poll'}).then(r=>r.json());
   for(const m of inbox.messages)void onMessage(m.payload,m.sender);
  }finally{if(!closed)timer=setTimeout(loop,700);}
 }
 return {id,start(){void loop()},stop(){closed=true;clearTimeout(timer);},peers:()=>[...roster],send:async(payload,to)=>(await post('/__test_transport',{id,kind:'send',payload,to}).then(r=>r.json())).count};
}
let code=(await fs.readFile('worker.js','utf8')).replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject{}").replace("const HOST='schedule.athat.app'","const HOST='127.0.0.1'").replaceAll("iceServers:[{urls:'stun:stun.l.google.com:19302'}]","iceServers:[]");
if(mock){
 const raw=JSON.parse((await fs.readFile('ui.js','utf8')).trim().slice(15,-1));
 const a=raw.indexOf('function createSchedulePeerSync('),b=raw.indexOf('// Only combine independent edits',a);
 const h=raw.slice(0,a)+fixtureTransport.toString().replace('function fixtureTransport','function createSchedulePeerSync')+'\n'+raw.slice(b);
 code=code.replace("import UI from './ui.js';",'const UI='+JSON.stringify(h)+';');
}
const temp='./worker-test.tmp.mjs';await fs.writeFile(temp,code);
const mod=await import(temp);await fs.unlink(temp);
const dbs=new Map(),maps=new Map(),env={OTP_EMAIL:{send:async()=>{}},OTP_FROM:'test@example.invalid',OTP_MAC_KEY:'3'.repeat(64),ACCESS_AUD:'aud-test',OWNER_EMAIL:'test@example.invalid'};
env.SCHEDULE={idFromName:k=>k,get:k=>{
 if(maps.has(k))return maps.get(k);
 const db=new DatabaseSync(':memory:');dbs.set(k,db);
 const kv=new Map();const storage={get:async k=>kv.get(k),put:async(k,v)=>kv.set(k,v),delete:async k=>kv.delete(k),transaction:async f=>f(storage),sql:{exec:(q,...p)=>{const rows=db.prepare(q).all(...p);return {toArray:()=>rows,one:()=>rows[0]};}},transactionSync:f=>{db.exec('BEGIN');try{const a=f();db.exec('COMMIT');return a}catch(e){db.exec('ROLLBACK');throw e}}};
 const obj=new mod.ScheduleStore({storage},env);
 maps.set(k,obj);return obj;
}};
const kp=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',kp.publicKey),kid:'team-fixture-key'};
const native=globalThis.fetch;globalThis.fetch=(input,init)=>String(input).endsWith('/cdn-cgi/access/certs')?Promise.resolve(Response.json({keys:[jwk]})):native(input,init);
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),jwtBody=enc({alg:'RS256',kid:jwk.kid})+'.'+enc({iss:'https://curly-bonus-2d13.cloudflareaccess.com',aud:[env.ACCESS_AUD],email:env.OWNER_EMAIL,sub:'fixture-user',exp:Math.floor(Date.now()/1000)+600});
const jwt=jwtBody+'.'+Buffer.from(await crypto.subtle.sign({name:'RSASSA-PKCS1-v1_5'},kp.privateKey,new TextEncoder().encode(jwtBody))).toString('base64url');
const RealDate=Date; const frozen='2026-12-10T04:20:00Z', start=RealDate.now(); globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[Date.now()]));}static now(){return RealDate.parse(frozen)+RealDate.now()-start;}};
const now=new Date();
const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const pDay=new Date(date+'T12:00:00Z').getUTCDay();assert.ok(pDay<=4,'Use a school day for integration');
const slot=()=>({value:'',subject:'',note:''});
const base={version:1,school:'مدرسة تجريبية',periods:7,days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],settings:{start:'15:00',duration:45},teachers:['cover-t1','cover-t2'].map((id,i)=>({id,name:'معلم تجريبي '+(i+1),subject:'رياضيات',phone:'PRIVATE_PHONE_TEST',slots:Array.from({length:35},slot)})),covers:[],archivedCovers:[],absences:[{id:'a1',date,t:'cover-t1',periods:[4],reason:'PRIVATE_REASON_TEST'}],history:[]};
base.teachers[0].slots[pDay*7+4]={value:'2/1',subject:'رياضيات',note:''};
env.SCHEDULE.get('owner');const main=dbs.get('owner');
main.prepare('INSERT INTO schedule VALUES(1,4,?,?)').run(JSON.stringify(base),JSON.stringify(base));
const checks=[],frames=new Map(),server=createServer(async(req,res)=>{try{
 const chunks=[];for await(const s of req)chunks.push(s);const body=Buffer.concat(chunks),h=new Headers(req.headers);
 if(mock&&req.url==='/__test_transport'){
  const x=JSON.parse(body),q=frames.get(x.id)||[];frames.set(x.id,q);
  if(x.kind==='send'){const r=frames.get(x.to)||[];r.push({payload:x.payload,sender:x.id});frames.set(x.to,r);}
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(x.kind==='poll'?{messages:q.splice(0)}:{count:1}));return;
 }
 if(h.get('x-test-owner')==='yes')h.set('Cf-Access-Jwt-Assertion',jwt);
 const r=await mod.default.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:h,...(body.length?{body}:{})}),env);
 checks.push([req.url,r.status]);
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
}catch(e){console.error('fixture',e.message);res.writeHead(500);res.end();}});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection']});
const [owner,gate,dep]=await Promise.all([browser.newContext({viewport:{width:390,height:850},extraHTTPHeaders:{'x-test-owner':'yes'}}),browser.newContext({extraHTTPHeaders:{'x-test-owner':'yes'}}),browser.newContext({viewport:{width:390,height:850}})]);
const [a,b,c]=await Promise.all([owner.newPage(),gate.newPage(),dep.newPage()]);
for (const context of [owner,gate,dep]) await context.addInitScript(iso=>{const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:[iso]));}static now(){return D.parse(iso);}};},frozen);
const errors=[];for(const p of [a,b,c])p.on('pageerror',e=>errors.push(e.message));
const password='٤٧٢٦٩٣',post=(e,op,data={})=>e.evaluate(async([op,data])=>{const r=await fetch(op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});return [r.status,await r.json()];},[op,data]);
try{
 assert.equal((await owner.request.get(origin+'/connect-login',{maxRedirects:0})).status(),303);
 await a.goto(origin+'/local');await b.goto(origin+'/local');
 // Synthetic fixture initialization inside this user-owned local workspace; never touches production.
 await a.waitForFunction(()=>Boolean(localVault));
 await a.evaluate(async()=>{
  const migration=await fetch('/api/local-migration?copy=1').then(x=>x.json());
  const receipt=crypto.randomUUID(),r=await fetch('/api/local-migration',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:migration.revision,receipt})});
  if(!r.ok)throw Error('Fixture seal failed');
  const v=makeLocalState(migration.data,migration.original);await persistLocal(v);
 });
 await a.reload();await a.locator('.hero-actions').waitFor();
 await a.evaluate(()=>go('settings'));await a.getByRole('button',{name:'صلاحيات فريق المدرسة',exact:true}).click();
 await a.getByRole('button',{name:'إضافة حساب',exact:true}).click();
 await a.locator('#depUser').fill('test-deputy');await a.locator('#depLabel').fill('وكيل تجريبي');await a.locator('#depPass').fill(password);await a.locator('#apply').click();
 await a.getByText('test-deputy',{exact:true}).waitFor();
 const abd=[...dbs.values()].find(d=>d.prepare("SELECT name FROM sqlite_master WHERE name='team_users'").get());
 assert.ok(abd);const account=abd.prepare('SELECT * FROM team_users').get();assert.notEqual(account.verifier,password);assert.equal(account.verifier.length,64);
 await c.goto(origin+'/login/team');assert.equal((await post(c,'/login/team/signin',{username:'test-deputy',password:'not-the-password'}))[0],401);await c.getByLabel('اسم المستخدم').fill('test-deputy');await c.getByLabel('كلمة المرور').fill('472693');
 await c.getByRole('button',{name:'دخول',exact:true}).click();
 await c.getByRole('heading',{name:'متابعة الجدول والانتظار'}).waitFor();
 assert.equal((await dep.request.get(origin+'/api/backups')).status(),403);
 assert.equal((await post(c,'/login/team/admin/list'))[0],403);
 assert.equal((await post(c,'/login/team/admin/revoke',{actor:account.actor}))[0],403);
 await a.getByRole('button',{name:'فتح المشاركة',exact:true}).click();
 assert.equal(await a.locator('#deputySharing').textContent(),'المشاركة مفتوحة لهذا الجدول لدى وكيل تجريبي. أبقِ الصفحة مفتوحة.');
 try{await c.getByRole('heading',{name:'جدول اليوم للعرض فقط'}).waitFor({timeout:15000});}catch(e){console.log('Browser diagnostics',errors,checks.slice(-36));throw e;}
 assert.doesNotMatch(await c.locator('main').innerText(),/PRIVATE/);
 await c.getByLabel('البديل للحصة 5').selectOption('cover-t2');
 await c.getByRole('button',{name:'إسناد',exact:true}).click();
 await c.getByText('تم حفظ الإسناد',{exact:true}).waitFor();
 assert.equal(await a.evaluate(()=>data.covers[0]?.sub),'cover-t2');
 assert.deepEqual(await a.evaluate(()=>data.teachers),base.teachers);
 assert.equal(main.prepare('SELECT revision FROM schedule').get().revision,4);
 a.once('dialog',d=>d.accept());
 await a.getByRole('button',{name:'إيقاف الحساب',exact:true}).click();
 await a.getByText('موقوف',{exact:true}).waitFor();
 await c.getByText('انتهت الجلسة أو أُلغيت الصلاحية.',{exact:true}).waitFor();
 assert.equal((await dep.request.get(origin+'/login/team')).status(),200);
 await c.reload();await c.getByRole('heading',{name:'دخول فريق المدرسة'}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS browser owner/deputy login, private details excluded, owner endpoints denied, assignment preserved locally, permission revoked; data channel: '+(mock?'test double':'WebRTC'));
}finally{await browser.close();server.close()}
