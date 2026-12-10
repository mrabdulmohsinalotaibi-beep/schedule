import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const path='./';
const ops=fs.readFileSync('cover-operations.js','utf8').replace(/^import .*attendance-letter-assets\.js';/m,()=>fs.readFileSync('attendance-letter-assets.js','utf8').replace('export const ','const ')).replace('export function enhanceCoverOperations','function enhanceCoverOperations');
const readUI=f=>JSON.parse(fs.readFileSync(path+f,'utf8').trim().slice(15).replace(/;$/,''));
const hijri=fs.readFileSync('schedule-hijri.js','utf8').replace('export function enhanceHijriDates','function enhanceHijriDates');
const port=fs.readFileSync('schedule-portfolio.js','utf8').replaceAll('export function ','function ');
const b=(await fs.promises.readFile('./worker.js','utf8'))
.replace(/^import .*schedule-hijri\.js';/m,()=>hijri)
 .replace(/^import .*schedule-portfolio\.js';/m,()=>port)
.replace(/^import .*cover-operations\.js';/m,()=>ops)
.replace(/^import .*own-login\.js';/m,'const ownAuthDO=()=>{},ownLoginEnabled=()=>false,ownLoginRoute=()=>null,connectOwnLogin=()=>null,ownScope=()=>false;')
.replace("import UI from './ui.js';",'const UI='+JSON.stringify(readUI('ui.js'))+';')
.replace("import LEGACY_UI from './ui-legacy.js';",'const LEGACY_UI='+JSON.stringify(readUI('ui-legacy.js'))+';')
.replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject{}")
.replace("const HOST='schedule.athat.app'","const HOST='127.0.0.1'");
const kp=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',kp.publicKey),kid:'audit'};
const native=globalThis.fetch;globalThis.fetch=(u,...x)=>String(u).endsWith('/cdn-cgi/access/certs')?Promise.resolve(Response.json({keys:[jwk]})):native(u,...x);
const mod=await import('data:text/javascript;base64,'+Buffer.from(b.replace(/(from\s*['"])\.\/(deputy-[^'"]+)(?=['"])/g,(_,prefix,file)=>prefix+new URL('./'+file,import.meta.url).href)).toString('base64'));
const db=new DatabaseSync(':memory:'), storage={sql:{exec:(q,...p)=>{const a=db.prepare(q).all(...p);return {toArray:()=>a,one:()=>a[0]};}},transactionSync:f=>{db.exec('BEGIN');try{const r=f();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
const owner=new mod.ScheduleStore({storage},{}), env={SCHEDULE:{idFromName:k=>k,get:()=>owner},OWNER_EMAIL:'audit@example.invalid',ACCESS_AUD:'audit'};
const fixture={version:1,school:'مدرسة تجريبية',periods:7,days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],settings:{start:'07:00',duration:45,breakAfter:3,breakMinutes:20},teachers:[],covers:[],archivedCovers:[],absences:[],history:[]};
const person=(id,name,subject,load)=>({id,name,subject,target:23,slots:Array.from({length:35},(_,i)=>({value:i<load?(id.slice(1)+'/1'):'',note:'',subject:i<load?subject:''}))});
fixture.teachers=[person('t1','يوسف التجريبي','علوم',3),person('t2','بدر التجريبي','',1),person('t3','أحمد التجريبي','علوم',2),person('t4','راشد التجريبي','رياضيات',4)];
fixture.absences=[{id:'a1',date:'2026-11-01',t:'t1'},{id:'a2',date:'2026-11-01',t:'t4',periods:[4]}];
fixture.teachers[0].slots.slice(0,7).forEach(s=>Object.assign(s,{value:'1/1',subject:'علوم'}));
fixture.teachers[3].slots[4]={value:'4/1',note:'',subject:'رياضيات'};
fixture.covers=[
 ...[0,1,2,3,4].map((p)=>({id:'c'+p,date:'2026-11-01',t:'t1',sub:p===3?'t3':'t2',classCode:'1/1',p,completed:p===0})),
 {id:'other',date:'2026-11-01',t:'t4',sub:'t3',classCode:'4/1',p:4,completed:false}
];
fixture.archivedCovers=[{id:'archived1',date:'2026-10-01',coverCount:1}];
db.prepare('INSERT INTO schedule VALUES(1,0,?,?)').run(JSON.stringify(fixture),JSON.stringify(fixture));
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url'), z=enc({alg:'RS256',kid:jwk.kid})+'.'+enc({iss:'https://curly-bonus-2d13.cloudflareaccess.com',aud:[env.ACCESS_AUD],email:env.OWNER_EMAIL,sub:'scope-audit',exp:Math.floor(Date.now()/1000)+600}), jwt=z+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',kp.privateKey,new TextEncoder().encode(z))).toString('base64url');
const server=createServer(async(req,res)=>{try{const buffers=[];for await(const a of req)buffers.push(a);const bytes=Buffer.concat(buffers), headers=new Headers(req.headers);if(req.headers['x-fixture-session']==='yes')headers.set('Cf-Access-Jwt-Assertion',jwt);const response=await mod.default.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers,...(bytes.length?{body:bytes}:{})}),env);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch(e){console.error(e.message);res.writeHead(500);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport:{width:390,height:844},extraHTTPHeaders:{'x-fixture-session':'yes'},acceptDownloads:true});
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));let prompt='',decision=true,dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());return decision?d.accept(d.type()==='prompt'?prompt:undefined):d.dismiss();});
const button=(name)=>page.getByRole('button',{name,exact:true}).first();
const click=name=>button(name).click({timeout:5000});
const fx=async f=>page.evaluate(f);
const save=()=>page.waitForFunction(()=>!dirty&&!saving&&!conflict&&storageOK,{},{timeout:6000});
const read=()=>JSON.parse(db.prepare('SELECT data FROM schedule WHERE id=1').get().data);

try{
 await page.goto(url); await button('إدارة الجداول').waitFor();
 const show=()=>fx(()=>{absenceDate='2026-11-01';go('absence')});
 await show();
 const dialog=page.locator('#modal'), period=dialog.getByLabel('أول حصة يستلمها المعلم بعد حضوره');
 await click('تسجيل حضور المعلم');
 await period.selectOption('0'); await click('حفظ');
 await dialog.getByRole('alert').getByText('لا يمكن إلغاء انتظار مؤكّد التنفيذ.').waitFor();
 assert.deepEqual(read().covers, fixture.covers);
 await period.selectOption('3');
 await click('حفظ'); await dialog.getByRole('alert').getByText('حدّد ما نُفّذ').waitFor();
 assert.deepEqual(read().absences,fixture.absences);
 await dialog.locator('#returnOutcome0').selectOption('done');
 await dialog.locator('#returnOutcome1').selectOption('not-done');
 await click('حفظ'); await save();
 let state=read();
 assert.deepEqual(state.absences[0].periods,[0,1,2]);
 assert.equal(state.absences[0].returned.from,3);
 assert.deepEqual(state.absences[0].returned.canceled.map(c=>[c.p,c.why]),[[3,'return'],[4,'return'],[2,'not-done']]);
 assert.deepEqual(state.absences[1],fixture.absences[1]);
 assert.deepEqual(state.archivedCovers,fixture.archivedCovers);
 assert.deepEqual(state.covers.map(c=>[c.id,c.completed]),[['c0',true],['c1',true],['other',false]]);
 const before=await fx(()=>({
   b:coverCounts('t2'), a:coverCounts('t3'), school:schoolCloseout(absenceDate,absenceDate).totals,
   tasks:coverTasks().map(c=>[c.tid,c.p])
 }));
 assert.equal(before.b.week,2); assert.equal(before.b.year,2);
 assert.equal(before.b.weekDone,2); assert.equal(before.a.week,1); assert.equal(before.a.year,1);
 assert.deepEqual(before.school,[4,3,2,1]); assert.deepEqual(before.tasks,[['t1',0],['t1',1],['t1',2],['t4',4]]);
 await page.getByRole('heading',{name:'الحضور أثناء الدوام'}).waitFor();
 assert.match(await page.getByRole('heading',{name:'الحضور أثناء الدوام'}).locator('..').innerText(),/أُلغي لحضور المعلم/);
 await page.reload();await button('إدارة الجداول').waitFor();await show();
 await page.getByRole('heading',{name:'الحضور أثناء الدوام'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'تسجيل حضور المعلم',exact:true}).count(),1);
 await page.goto(url+'/local');
 const syncTest=await page.evaluate(()=>{
  const a={id:'x',date:'2026-11-01',t:'t1',periods:[0,1,2,3]};
  const c={id:'c',t:'t1',sub:'t2',p:3,date:a.date};
  const shared={teachers:[{id:'t1',slots:[]},{id:'t2',slots:[]}],absences:[a],covers:[]};
  const returned={...shared,absences:[{...a,periods:[0,1,2],returned:{from:3}}]};
  return reconcileSchedule(shared,returned,{...shared,covers:[c]}).conflicts;
 });
 assert.ok(syncTest?.length);
 assert.deepEqual(errors,[]);
 console.log('PASS: mobile browser 390px: reject confirmed cancellation; partial absence, positive confirmation, unperformed/canceled counts, unchanged other staff and archive, month closeout, reload, direct-sync race guard.');
}finally{await context.close();await browser.close();server.close()}
