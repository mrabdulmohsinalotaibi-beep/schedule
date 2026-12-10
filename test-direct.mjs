import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const mock=process.argv.includes('--mock-network');
let html=JSON.parse(readFileSync('ui.js','utf8').trim().slice(15).replace(/;$/,'')).replace("iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]","iceServers:[]");
if(mock)html=html.replace('function createSchedulePeerSync(', 'function realCreateSchedulePeerSync(').replace('const localMode=', `
function createSchedulePeerSync({onPeer,onMessage}){
 const id=crypto.randomUUID();let timer,previous=new Set(),closed=false;
 const bridge=async form=>{const r=await fetch('/__only_test_datachannel',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,...form})});return r.json()};
 async function loop(){if(closed)return;try{const r=await bridge({type:'poll'});const now=new Set(r.peers);for(const x of now)if(!previous.has(x))onPeer(x,true);for(const x of previous)if(!now.has(x))onPeer(x,false);previous=now;
  for(const m of r.messages)onMessage(m.msg,m.sender);}finally{if(!closed)timer=setTimeout(loop,120)}}
 return {start(){loop()},stop(){closed=true;clearTimeout(timer);},peers:()=>[...previous],send:async(msg,to)=>(await bridge({type:'send',msg,to})).count};
}
const localMode=`);
const legacyUI=JSON.parse(readFileSync('ui-legacy.js','utf8').trim().slice(15).replace(/;$/,''));
const ops=readFileSync('cover-operations.js','utf8').replace(/^import .*attendance-letter-assets\.js';/m,()=>readFileSync('attendance-letter-assets.js','utf8').replace('export const ','const ')).replace('export function enhanceCoverOperations','function enhanceCoverOperations');
const hijri=readFileSync('schedule-hijri.js','utf8').replace('export function enhanceHijriDates','function enhanceHijriDates');
const portfolio=readFileSync('schedule-portfolio.js','utf8').replaceAll('export function ','function ');
const src=readFileSync('worker.js','utf8').replace(/^import .*schedule-hijri\.js';/m,()=>hijri).replace(/^import .*schedule-portfolio\.js';/m,()=>portfolio).replace(/^import .*cover-operations\.js';/m,()=>ops).replace(/^import .*own-login\.js';/m,'const ownAuthDO=()=>{},ownLoginEnabled=()=>false,ownLoginRoute=()=>null,connectOwnLogin=()=>null,ownScope=()=>false;').replace("import UI from './ui.js';",'const UI='+JSON.stringify(html)+';').replace("import LEGACY_UI from './ui-legacy.js';",'const LEGACY_UI='+JSON.stringify(legacyUI)+';').replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject{}").replace("const HOST='schedule.athat.app'","const HOST='127.0.0.1'");
const kp=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',kp.publicKey),kid:'fixture-key'};
const native=globalThis.fetch;globalThis.fetch=(input,init)=>String(input).endsWith('/cdn-cgi/access/certs')?Promise.resolve(Response.json({keys:[jwk]})):native(input,init);
const mod=await import('data:text/javascript;base64,'+Buffer.from(src.replace(/(from\s*['"])\.\/(deputy-[^'"]+)(?=['"])/g,(_,prefix,file)=>prefix+new URL('./'+file,import.meta.url).href)).toString('base64'));
const db=new DatabaseSync(':memory:');
const storage={sql:{exec:(q,...p)=>{const rows=db.prepare(q).all(...p);return {toArray:()=>rows,one:()=>rows[0]};}},transactionSync:f=>{db.exec('BEGIN');try{const a=f();db.exec('COMMIT');return a}catch(e){db.exec('ROLLBACK');throw e}}};
const main=new mod.ScheduleStore({storage},{});
const base={version:1,school:'مدرسة اختبارية فقط',periods:7,days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],settings:{},teachers:['fixture-t1','fixture-t2'].map((id,i)=>({id,name:'معلم تجريبي '+i,subject:'رياضيات',slots:Array.from({length:35},()=>({value:'',subject:'',note:''}))})),covers:[{id:'yesterday-cover',date:'2026-12-08',t:'fixture-t1',sub:'fixture-t2',p:1,completed:true}],archivedCovers:[{id:'previous-term',date:'2026-09-09',t:'fixture-t1',sub:'fixture-t2',p:2,completed:true}],absences:[],history:[]};
db.prepare('INSERT INTO schedule VALUES (1,7,?,?)').run(JSON.stringify(base),JSON.stringify(base));
db.prepare('INSERT INTO schedule_snapshots VALUES (?,?,?,?,?,?)').run('archive-fixture','archive',5,'2026-12-07T01:00:00Z','جدول سابق',JSON.stringify(base));
const env={SCHEDULE:{idFromName:s=>s,get:()=>main},ACCESS_AUD:'aud-test',OWNER_EMAIL:'fixture@example.invalid'};
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),jwtBody=enc({alg:'RS256',kid:jwk.kid})+'.'+enc({iss:'https://curly-bonus-2d13.cloudflareaccess.com',aud:[env.ACCESS_AUD],email:env.OWNER_EMAIL,sub:'fixture-user',exp:Math.floor(Date.now()/1000)+600});
const jwt=jwtBody+'.'+Buffer.from(await crypto.subtle.sign({name:'RSASSA-PKCS1-v1_5'},kp.privateKey,new TextEncoder().encode(jwtBody))).toString('base64url');
const reqLog=[],testRooms=new Map();let testPartition=false;const app=createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const e of req)chunks.push(e);const raw=Buffer.concat(chunks);
  if(mock&&req.url==='/__only_test_datachannel'){
   const x=JSON.parse(raw),now=Date.now(),p=testRooms.get(x.id)||{msgs:[],at:now};
   for(const [id,state]of testRooms)if(now-state.at>2000)testRooms.delete(id);
   p.at=now;testRooms.set(x.id,p);
   let result;
   if(x.type==='poll')result={peers:[...testRooms.keys()].filter(k=>k!==x.id),messages:p.msgs.splice(0)};
   else {let count=0;for(const [id,state]of (testPartition?[]:testRooms))if(id!==x.id&&(!x.to||x.to===id)){state.msgs.push({msg:x.msg,sender:x.id});count++}result={count};}
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(result));return;
  }
  const entry={method:req.method,url:req.url,raw:raw.toString()};reqLog.push(entry);
  const headers=new Headers(req.headers);if(req.headers['x-test-signed-in']==='yes')headers.set('Cf-Access-Jwt-Assertion',jwt);
  const r=await mod.default.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers,...(raw.length?{body:raw}:{})}),env);
  entry.status=r.status;res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }catch(e){res.statusCode=500;res.end('fixture error');console.error(e);}
});
await new Promise(ok=>app.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+app.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection']});
try{
 assert.equal((await fetch(origin)).status,403);
 const contexts=await Promise.all([390,1024].map(width=>browser.newContext({viewport:{width,height:850},acceptDownloads:true,extraHTTPHeaders:{'x-test-signed-in':'yes'}})));
 const [a,b]=await Promise.all(contexts.map(c=>c.newPage()));const errors=[];for(const p of [a,b]){p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(()=>{const Original=RTCPeerConnection;window.testPeer=[];window.RTCPeerConnection=class extends Original{constructor(...x){super(...x);window.testPeer.push(this);}};});}
 await a.goto(origin);
 assert.equal(await a.getByRole('link',{name:'إعداد الحفظ على الجهاز'}).isVisible(),true);
 await a.getByRole('link',{name:'إعداد الحفظ على الجهاز'}).click();
 assert.equal(await a.getByRole('button',{name:'انقل الجدول واحفظه على الجهاز'}).isEnabled(),false);
 await b.goto(origin+'/local');
 await a.getByText(/نجح الاتصال بين الجهازين/).waitFor({timeout:35000});
 await a.getByRole('button',{name:'انقل الجدول واحفظه على الجهاز'}).click();
 await a.locator('.hero-actions').waitFor();assert.deepEqual(await a.locator('.hero-actions button').allTextContents(),['جدول اليوم','سجّل غياب']);
 const oldSaved=await a.evaluate(()=>({covers:data.covers.map(c=>c.id),prior:data.archivedCovers.map(c=>c.id),backups:localRecord.backups.map(x=>x.key)}));
 assert.deepEqual(oldSaved,{covers:['yesterday-cover'],prior:['previous-term'],backups:['archive-fixture']});
 assert.equal(db.prepare('SELECT revision FROM schedule').get().revision,7);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM local_schedule_migration').get().n,1);
 try{await b.locator('.hero-actions').waitFor({timeout:16000});}catch(e){console.log('debug',errors,reqLog.filter(x=>x.method==='POST').map(x=>[x.url,x.status,JSON.parse(x.raw).op,JSON.parse(x.raw).sdp?.split('\r\n').filter(x=>x.startsWith('a=candidate')||x.startsWith('m='))]),await Promise.all([a,b].map(p=>p.evaluate(()=>({status:document.querySelector('#saveStatus').textContent,links:testPeer.map(x=>[x.connectionState,x.iceConnectionState,x.signalingState])})))));throw e;}
 await a.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('تم الحفظ على الجهاز الآخر'),null,{timeout:15000});
 assert.equal(await b.evaluate(()=>data.covers[0].id),'yesterday-cover');
 await a.evaluate(()=>commit('تعديل اختبار فقط',()=>{data.school='مدرسة بعد اختبار المزامنة';}));
 await b.waitForFunction(()=>data.school==='مدرسة بعد اختبار المزامنة',null,{timeout:15000});
 const isSaved=await b.evaluate(async()=>((await localVault.readState()).value.data.school));
 assert.equal(isSaved,'مدرسة بعد اختبار المزامنة');
 if(mock){
  await a.waitForFunction(()=>localRecord.anchor?.id===localRecord.id);
  await b.waitForFunction(()=>localRecord.anchor?.id===localRecord.id);
  testPartition=true;
  await Promise.all([a.evaluate(()=>commit('تعديل أ',()=>data.teachers[0].slots[5]={value:'1/1',note:'',subject:'رياضيات'})),b.evaluate(()=>commit('تعديل ب',()=>data.teachers[0].slots[6]={value:'1/2',note:'',subject:'علوم'}))]);
  await Promise.all([a,b].map(p=>p.waitForFunction(()=>!dirty&&!saving)));
  testPartition=false;
  await Promise.all([a,b].map(p=>p.evaluate(()=>sendSaved())));
  await Promise.all([a,b].map(p=>p.waitForFunction(()=>data.teachers[0].slots[5].value==='1/1'&&data.teachers[0].slots[6].value==='1/2')));
 }

 await a.getByRole('button',{name:'إدارة الجداول',exact:true}).click();
 await a.getByRole('button',{name:'+ جدول جديد',exact:true}).click();
 await a.locator('#portfolioName').fill('جدول تجريبي مستقل');
 await a.locator('#apply').click();
 const other=await a.evaluate(()=>portfolioId);
 await b.waitForFunction(id=>Boolean(localRecord.data.schedulePortfolio?.tables[id]),other);
 assert.equal(await b.evaluate(()=>portfolioId),'primary');
 await a.evaluate(()=>commit('تعديل اختبار معزول',()=>{data.teachers[0].slots[2].value='2/2'}));
 await b.waitForFunction(id=>localRecord.data.schedulePortfolio?.tables[id].data.teachers[0].slots[2].value==='2/2',other);
 assert.equal(await b.evaluate(()=>data.teachers[0].slots[2].value),'');
 await b.evaluate(id=>chooseSchedulePortfolio(id),other);
 assert.equal(await b.evaluate(()=>data.teachers[0].slots[2].value),'2/2');
 assert.equal(await b.evaluate(()=>data.covers.length),0);
 await b.evaluate(()=>chooseSchedulePortfolio('primary'));
 // Disconnect A and prove B opens solely from its own local persisted copy.
 await a.close();await b.reload();await b.locator('.hero-actions').waitFor();assert.equal(await b.evaluate(()=>data.school),'مدرسة بعد اختبار المزامنة');
 assert.equal(await b.evaluate(()=>data.archivedCovers[0].id),'previous-term');

 const pw='SyntheticRestore123!';
 b.on('dialog',d=>d.accept(d.type()==='prompt'?pw:undefined));
 const exported=await b.evaluate(()=>envelopeFromActive());
 const download=b.waitForEvent('download');
 await b.evaluate(()=>go('settings'));
 await b.getByRole('button',{name:'نسخة مشفّرة لجميع الجداول',exact:true}).click();
 const file=await download;
 assert.match(file.suggestedFilename(),/جميع-الجداول/);
 const bytes=await readFile(await file.path());
 assert.equal(bytes.includes(Buffer.from('جدول تجريبي مستقل')),false);
 const blank=await browser.newContext({viewport:{width:390,height:844},extraHTTPHeaders:{'x-test-signed-in':'yes'}});
 await blank.route('**/__only_test_datachannel',r=>r.fulfill({json:{peers:[],messages:[],count:0}}));
 const recovery=await blank.newPage();recovery.on('pageerror',e=>errors.push(e.message));
 let answer='not the password';
 recovery.on('dialog',d=>d.accept(d.type()==='prompt'?answer:undefined));
 await recovery.goto(origin+'/local');
 await recovery.getByRole('button',{name:'استيراد نسخة مشفّرة',exact:true}).waitFor();
 const upload=async()=>{await recovery.locator('#fileInput').setInputFiles([]);await recovery.locator('#fileInput').setInputFiles({buffer:bytes,name:'all.athat',mimeType:'application/octet-stream'});};
 await upload();
 await recovery.getByText(/كلمة المرور غير صحيحة أو الملف تالف/).waitFor();
 assert.equal(await recovery.evaluate(()=>Boolean(localRecord)),false);
 answer=pw;
 await upload();await recovery.getByText('معاينة استعادة جميع الجداول',{exact:true}).waitFor();
 await recovery.locator('#apply').click();
 await recovery.getByText('حدد الموافقة أولًا',{exact:true}).waitFor();
 assert.equal(await recovery.evaluate(()=>Boolean(localRecord)),false);
 await recovery.locator('#confirmPortfolioRestore').check();await recovery.locator('#apply').click();
 await recovery.locator('.schedule-portfolio-bar').waitFor();
 assert.deepEqual(await recovery.evaluate(()=>localRecord.data),exported);
 assert.equal(await recovery.evaluate(()=>Object.keys(localRecord.data.schedulePortfolio.tables).length),1);
 await recovery.reload();await recovery.locator('.schedule-portfolio-bar').waitFor();
 assert.deepEqual(await recovery.evaluate(()=>localRecord.data),exported);
 await blank.close();

 const late=await fetch(origin+'/api/local-migration?copy=1',{headers:{'x-test-signed-in':'yes'}});assert.equal(late.status,410);
 assert.equal(reqLog.some(x=>x.method==='PUT'),false);

 assert.equal(reqLog.some(x=>x.raw.includes('مدرسة بعد اختبار المزامنة')||x.raw.includes('previous-term')),false);
 const legacyWrite=await fetch(origin+'/api/schedule',{method:'PUT',headers:{'x-test-signed-in':'yes',origin,'content-type':'application/json'},body:JSON.stringify({revision:7,data:base})});assert.equal(legacyWrite.status,410);
 assert.equal(JSON.parse(db.prepare('SELECT data FROM schedule').get().data).school,base.school);
 assert.deepEqual(errors,[]);console.log('PASS signed-in migration, legacy frozen, two Chromium profiles, browser reload/old records, no schedule data sent to production HTTP API; transport '+(mock?'test double (sandbox has no ICE candidates)':'real WebRTC'));
}finally{await browser.close();await new Promise(ok=>app.close(ok));globalThis.fetch=native;}
