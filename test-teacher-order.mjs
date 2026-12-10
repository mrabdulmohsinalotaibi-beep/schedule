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
fixture.absences=[{id:'a1',date:'2026-11-01',t:'t1',periods:[0]}];
fixture.covers=[{id:'c1',date:'2026-11-01',t:'t1',sub:'t2',p:0,completed:true}];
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
 await page.goto(url);
 await button('إدارة الجداول').waitFor();
 await fx(()=>go('master'));
 const selector=page.getByLabel('ترتيب المعلمين',{exact:true}),names=fixture.teachers.map(t=>t.name),dialog=page.locator('#modal');
 const visible=()=>page.locator('#content .tablewrap tbody tr td:first-child').allTextContents();
 const expectOrder=async expected=>assert.deepEqual((await visible()).map(x=>x.trim()),expected.map(i=>names[i]));
 await expectOrder([0,1,2,3]);
 for(const [mode,expected] of [['subject',[3,2,0,1]],['load-desc',[3,0,2,1]],['load-asc',[1,2,0,3]],['name',[2,1,3,0]]]){
  await selector.selectOption(mode);await save();await expectOrder(expected);
  assert.equal(read().teacherDisplaySort,mode);
 }
 await fx(()=>go('teachers'));
 await expectOrder([2,1,3,0]);
 await selector.selectOption('manual');
 await dialog.getByRole('button',{name:'قدّم يوسف التجريبي',exact:true}).click();
 await dialog.getByRole('button',{name:'إلغاء',exact:true}).click();
 await expectOrder([2,1,3,0]);assert.equal(read().teacherDisplayOrder,undefined);
 await selector.selectOption('manual');
 await dialog.getByRole('button',{name:'قدّم يوسف التجريبي',exact:true}).click();
 const target=dialog.getByRole('spinbutton',{name:'موضع يوسف التجريبي',exact:true});
 await target.fill('1');await target.press('Enter');
 await dialog.getByRole('button',{name:'حفظ',exact:true}).click();await save();
 const manual=[0,2,1,3];
 await expectOrder(manual);
 assert.deepEqual(read().teacherDisplayOrder,manual.map(i=>fixture.teachers[i].id));
 for(const field of ['teachers','absences','covers','archivedCovers'])assert.deepEqual(read()[field],fixture[field]);
 await selector.selectOption('subject');await save();await expectOrder([3,2,0,1]);
 await selector.selectOption('manual');await dialog.getByRole('button',{name:'حفظ',exact:true}).click();await save();await expectOrder(manual);
 await page.reload();await button('إدارة الجداول').waitFor();await fx(()=>go('teachers'));await selector.waitFor();assert.equal(await selector.inputValue(),'manual');await expectOrder(manual);
 await page.locator('#search').fill('علوم');await expectOrder([0,2]);
 await click('تعديل الترتيب اليدوي');assert.equal(await dialog.locator('.teacher-order-row').count(),4);
 await dialog.getByRole('button',{name:'إلغاء',exact:true}).click();
 await fx(()=>go('master'));
 await expectOrder(manual);
 const order=await fx(()=>[printGrid('master').groups[0].rows.map(x=>x[0]),weeklyA3Spec().rows.map(x=>x.name),printGrid('teachers').rows.map(x=>x[0])]);
 for(const list of order)assert.deepEqual(list,manual.map(i=>names[i]));
 const event=page.waitForEvent('download');await click('Excel / CSV');
 const csv=await fs.promises.readFile(await (await event).path(),'utf8');
 assert.ok(manual.every((i,j)=>j===0||csv.indexOf(names[manual[j-1]])<csv.indexOf(names[i])));
 await click('إدارة الجداول');await click('+ جدول جديد');await page.locator('#portfolioName').fill('جدول تجريبي مستقل');
 await page.locator('#portfolioMode').selectOption('copy');await page.locator('#apply').click();await save();
 assert.equal(await selector.inputValue(),'original');await expectOrder([0,1,2,3]);
 await selector.selectOption('load-desc');await save();
 assert.equal(read().teacherDisplaySort,'manual');assert.equal(Object.values(read().schedulePortfolio.tables)[0].data.teacherDisplaySort,'load-desc');
 await click('إدارة الجداول');await page.getByRole('row',{name:/الجدول الرئيسي/}).getByRole('button',{name:'فتح الجدول'}).click();
 await expectOrder(manual);
 assert.equal(await fx(()=>document.documentElement.scrollWidth>innerWidth),false);
 for(const field of ['teachers','absences','covers','archivedCovers'])assert.deepEqual(read()[field],fixture[field]);
 assert.deepEqual(errors,[]);
 console.log('PASS: all sorts, manual save/cancel, search, reload, separate schedules, unchanged lessons and cover history, A3/A4/PDF/CSV row order on mobile');
}finally{await context.close();await browser.close();server.close();globalThis.fetch=native}
