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
fixture.teachers=[{id:'t1',name:'معلم تجريبي',subject:'علوم',slots:Array.from({length:35},(_,i)=>({value:i===0?'1/1':'',note:'',subject:i===0?'علوم':''}))}];
fixture.absences=[{id:'a1',date:'2026-11-01',t:'t1',periods:[0]}];
fixture.covers=[{id:'c1',date:'2026-11-01',t:'t1',sub:'t1',p:0,completed:true}];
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
 await page.getByRole('button',{name:'إدارة الجداول',exact:true}).waitFor();
 assert.equal(await fx(()=>activeScheduleLabel()),'الجدول الرئيسي');
 const add=async (name,mode)=>{
  await click('إدارة الجداول');await click('+ جدول جديد');
  await page.locator('#portfolioName').fill(name);await page.locator('#portfolioMode').selectOption(mode);
  await page.locator('#apply').click();await save();
  return fx(()=>portfolioId);
 };
 const a=await add('جدول نسخة','copy');
 assert.equal(await fx(()=>data.teachers[0].slots[0].value),'1/1');
 assert.equal(await fx(()=>data.absences.length+data.covers.length),0);
 await fx(()=>commit('تعديل نسخة',()=>{data.teachers[0].slots[0].value='2/1'}));await save();
 const b=await add('جدول جديد','blank-classes');
 assert.equal(await fx(()=>data.teachers[0].slots[0].value),'');
 assert.equal(read().teachers[0].slots[0].value,'1/1');
 assert.equal(read().covers[0].id,'c1');
 assert.equal(read().schedulePortfolio.tables[a].data.teachers[0].slots[0].value,'2/1');
 assert.equal(read().schedulePortfolio.tables[b].data.teachers[0].slots[0].value,'');
 const select=async name=>{
  await click('إدارة الجداول');
  await page.getByRole('row',{name:new RegExp(name)}).getByRole('button',{name:'فتح الجدول'}).click();
  await page.getByText(name,{exact:true}).first().waitFor();
 };
 await select('الجدول الرئيسي');
 assert.equal(await fx(()=>data.covers[0].id),'c1');
 const rev=db.prepare('SELECT revision FROM schedule').get().revision;
 await select('جدول نسخة');
 assert.equal(db.prepare('SELECT revision FROM schedule').get().revision,rev);
 await page.reload();
 await page.locator('.schedule-portfolio-bar').getByText('جدول نسخة',{exact:true}).waitFor();
 assert.equal(await fx(()=>data.teachers[0].slots[0].value),'2/1');
 await click('إدارة الجداول');await click('تغيير اسم الجدول المفتوح');
 await page.locator('#portfolioName').fill('جدول مستقل معدل');await page.locator('#apply').click();await save();
 assert.equal(read().schedulePortfolio.tables[a].name,'جدول مستقل معدل');
 assert.equal(read().schedulePortfolio.tables[b].name,'جدول جديد');
 await page.evaluate(()=>go('master'));
 await click('طباعة / PDF');
 await page.locator('#schedulePrintFormat').selectOption('a3');
 assert.match(await fx(()=>printDeskSpec.summary),/جدول مستقل معدل/);
 assert.equal(await fx(()=>printDeskSpec.rows[0].slots[0].value),'2/1');
 await page.locator('#apply').click();
 assert.equal(await fx(()=>scheduleRestoreTarget(seed,true)),null);
 const malformed=cloneFixture(read());
 malformed.schedulePortfolio.tables[a].data.schedulePortfolio={primaryLabel:'wrong',tables:{}};
 const response=await fetch(url+'/api/schedule',{method:'PUT',headers:{'content-type':'application/json',origin:url,'x-fixture-session':'yes'},body:JSON.stringify({revision:db.prepare('SELECT revision FROM schedule').get().revision,data:malformed})});
 assert.equal(response.status,400);
 assert.equal(read().covers[0].id,'c1');

 prompt='TestBackupOnly-123!';
 await fx(()=>go('settings'));
 const specs=await fx(()=>[backupFilename(),backupFilename('all')]);assert.notEqual(...specs);
 const d=page.waitForEvent('download');await click('نسخة مشفّرة لجميع الجداول');
 const dl=await d,bytes=await fs.promises.readFile(await dl.path());
 assert.match(dl.suggestedFilename(),/جميع-الجداول/);
 assert.equal(bytes.includes(Buffer.from('جدول مستقل معدل')),false);
 const openName=await fx(()=>activeScheduleLabel());
 await fx(()=>commit('تعديل محفوظ قبل الاستيراد',()=>data.teachers[0].slots[0].value='3/1'));await save();
 await page.locator('#fileInput').setInputFiles({name:'all.athat',buffer:bytes,mimeType:'application/octet-stream'});
 await page.getByText('معاينة استعادة جميع الجداول',{exact:true}).waitFor();
 assert.match(await page.locator('#modal').innerText(),/إضافة كجدول مستقل/);
 await page.locator('#confirmPortfolioRestore').check();await page.locator('#apply').click();await save();
 assert.equal(read().schedulePortfolio.tables[a].data.teachers[0].slots[0].value,'3/1');
 assert.equal(Object.values(read().schedulePortfolio.tables).filter(e=>e.name.includes(openName)).length,2);
 assert.ok(Object.values(read().schedulePortfolio.tables).some(e=>e.name.includes('من النسخة')&&e.data.teachers[0].slots[0].value==='2/1'));
 assert.deepEqual(errors,[]);
 console.log('PASS: existing schedule kept, copy and blank plans, isolated assignment/absence, durable reopen, rename, malformed payload rejected');
}finally{await context.close();await browser.close();server.close();globalThis.fetch=native}
function cloneFixture(x){return JSON.parse(JSON.stringify(x))}
