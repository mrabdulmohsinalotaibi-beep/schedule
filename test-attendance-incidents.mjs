import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const path='./';
const ops=fs.readFileSync('cover-operations.js','utf8').replace('export function enhanceCoverOperations','function enhanceCoverOperations');
const readUI=f=>JSON.parse(fs.readFileSync(path+f,'utf8').trim().slice(15).replace(/;$/,''));
const port=fs.readFileSync('schedule-portfolio.js','utf8').replaceAll('export function ','function ');
const b=(await fs.promises.readFile('./worker.js','utf8'))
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
const mod=await import('data:text/javascript;base64,'+Buffer.from(b).toString('base64'));
const db=new DatabaseSync(':memory:'), storage={sql:{exec:(q,...p)=>{const a=db.prepare(q).all(...p);return {toArray:()=>a,one:()=>a[0]};}},transactionSync:f=>{db.exec('BEGIN');try{const r=f();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
const owner=new mod.ScheduleStore({storage},{}), env={SCHEDULE:{idFromName:k=>k,get:()=>owner},OWNER_EMAIL:'audit@example.invalid',ACCESS_AUD:'audit'};
const fixture={version:1,school:'مدرسة تجريبية',periods:7,days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],settings:{start:'07:00',duration:45,breakAfter:3,breakMinutes:20},teachers:[],covers:[],archivedCovers:[],absences:[],history:[]};
const date='2026-12-09';
const slot=(value='',subject='')=>({value,note:'',subject});
const person=(id,name,phone='')=>({id,name,subject:'علوم',phone,target:23,slots:Array.from({length:35},()=>slot())});
fixture.teachers=[person('t1','الغائب'),person('t2','المكلّف السابق','0500000001'),person('t3','البديل المتاح'),person('t4','معلم الحصة','0500000002'),person('t5','معلم آخر')];
fixture.teachers[0].slots[21]=slot('1/1','علوم');
fixture.teachers[0].slots[22]=slot('1/1','علوم');
fixture.teachers[3].slots[21]=slot('1/2','علوم');
fixture.teachers[4].coverExempt=true;
fixture.absences=[{id:'a1',date,t:'t1',periods:[0,1]}];
fixture.covers=[{id:'withdrawal',date,t:'t1',sub:'t2',p:0,completed:false,classCode:'1/1',subject:'علوم'},{id:'keep',date,t:'t1',sub:'t2',p:1,completed:false,classCode:'1/1',subject:'علوم'}];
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
 const setTime=t=>page.clock.setFixedTime(new Date('2026-12-09T'+t+':00+03:00'));
 await setTime('07:12');await page.goto(url);await button('إدارة الجداول').waitFor();
 await fx(()=>go('master','3'));
 await page.locator('#content .master tbody tr').nth(3).getByRole('button',{name:/1\/2/}).click();
 await click('رصد تأخر أو عدم دخول');
 await page.locator('#incidentDelay').fill('13');await page.locator('#incidentVerified').check();await page.locator('#apply').click();
 assert.match(await page.locator('#modalError').innerText(),/لم يحن/);
 assert.equal(read().attendanceIncidents,undefined);
 await page.locator('#incidentDelay').fill('7');await page.locator('#apply').click();await save();
 const delay=Object.values(read().attendanceIncidents)[0];assert.equal(delay.delay,7);
 assert.equal(delay.kind,'delay');assert.deepEqual(read().teachers,fixture.teachers);
 const sms=page.locator('#attendanceSmsLink');assert.match(await sms.getAttribute('href'),/^sms:\+966500000002$/);
 await page.locator('#attendanceSms').fill('تنبيه تجريبي للتحقق من الرسالة');
 const smsText=await sms.evaluate(a=>{a.addEventListener('click',e=>e.preventDefault());a.click();return a.getAttribute('href');});
 assert.match(decodeURIComponent(smsText),/تنبيه تجريبي/);
 await page.locator('#letterSchoolMark').setInputFiles({name:'school.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEAUAAAAASUVORK5CYII=','base64')});
 const pending=page.waitForEvent('download');await click('تنزيل خطاب PDF');
 const pdf=await fs.promises.readFile(await (await pending).path());
 if(process.env.ATTENDANCE_TEST_PDF)await fs.promises.writeFile(process.env.ATTENDANCE_TEST_PDF,pdf);
 assert.match(pdf.toString('latin1'),/\/MediaBox \[0 0 595\.28 841\.89\]/);assert.match(pdf.toString('latin1'),/\/Count 1\b/);
 await page.locator('#apply').click();
 await page.evaluate(d=>{absenceDate=d;go('absence')},date);
 const old=await fx(()=>coverCounts('t2').day);assert.equal(old,2);
 await page.locator('#content table').nth(1).getByRole('row').nth(1).getByRole('button',{name:'رصد انسحاب'}).click();
 await page.locator('#apply').click();assert.match(await page.locator('#modalError').innerText(),/أكّد التحقق/);
 assert.equal(read().covers.length,2);
 await page.locator('#incidentVerified').check();await page.locator('#apply').click();await save();
 let persisted=read(),incident=Object.values(persisted.attendanceIncidents).find(x=>x.kind==='withdrawal');
 assert.equal(incident.replacement,'البديل المتاح');
 assert.ok(!persisted.covers.some(x=>x.id==='withdrawal'));
 assert.deepEqual(persisted.covers.find(x=>x.id==='keep'),fixture.covers[1]);
 assert.equal(persisted.covers.find(x=>x.p===0).sub,'t3');
 assert.equal(await fx(()=>coverCounts('t2').day),1);
 assert.match(await page.getByRole('row').filter({hasText:'المكلّف السابق'}).last().innerText(),/حادثة انسحاب/);
 assert.equal(await fx(()=>coverCandidates('t1',0,absenceDate,[]).some(x=>x.t.id==='t2')),false);
 await page.locator('#apply').click();
 assert.match(await page.locator('#attendanceJournal').innerText(),/حادثة انسحاب · غير محتسبة/);
 await setTime('10:00');
 await page.locator('#content table').nth(1).getByRole('row').nth(2).getByRole('button',{name:'رصد انسحاب'}).click();
 await page.locator('#incidentVerified').check();await page.locator('#apply').click();await save();
 assert.equal(read().covers.length,1);
 assert.ok(!await fx(()=>autoPlan().planned.some(x=>x.p===1)));
 await page.locator('#apply').click();
 await page.reload();await button('إدارة الجداول').waitFor();await page.evaluate(d=>{absenceDate=d;go('absence')},date);
 assert.equal(await page.locator('#attendanceJournal').getByRole('row').count(),4);
 assert.equal(await fx(()=>coverCounts('t2').day),0);
 assert.deepEqual(read().absences,fixture.absences);assert.deepEqual(read().teachers,fixture.teachers);assert.deepEqual(errors,[]);
 console.log('PASS confirmed time/delay, editable SMS without sending, A4 portrait, recorded withdrawal and workload correction, immediate fair reassignment, expired periods retained without reassignment, durable journal');
}finally{await context.close();await browser.close();server.close();globalThis.fetch=native}
