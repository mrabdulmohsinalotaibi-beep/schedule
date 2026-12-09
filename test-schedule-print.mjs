import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {enhanceCoverOperations as enhance} from './cover-operations.js';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const read=n=>JSON.parse(fs.readFileSync(n,'utf8').trim().slice(15).replace(/;$/,''));
for(const name of ['ui.js','ui-legacy.js']){
 const h=enhance(read(name));
 for(const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
}
const mk=(value='',subject='',note='')=>({value,note,subject});
const teachers=Array.from({length:14},(_,i)=>({id:'t'+i,name:'معلم التجربة رقم '+(i+1),subject:'رياضيات وعلوم',slots:Array.from({length:35},(_,p)=>p%2?mk((1+i%3)+'/1','رياضيات'):mk())}));
const data={version:1,school:'مدرسة المحاكاة للطباعة',periods:7,days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],settings:{},teachers,absences:[],covers:[],history:[]};
const date='2026-11-01';
data.absences=[{id:'a1',date,t:'t0',periods:[1],lessonSnapshot:teachers[0].slots.slice(0,7)}];
data.covers=[{id:'c1',date,t:'t0',p:1,sub:'t13',classCode:'1/1',subject:'رياضيات',completed:true}];
const html=enhance(read('ui-legacy.js')).replace('__PRIVATE_ORIGINAL__',()=>JSON.stringify(data)).replace('__PRIVATE_CURRENT__',()=>JSON.stringify({data,revision:1}));
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const root=process.env.PDF_TEST_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'athat-print-'));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
 await context.addInitScript(()=>{window.print=()=>{window.printClicks=(window.printClicks||0)+1};Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async({files})=>{window.lastShared=files[0].name}})});
 const page=await context.newPage(),errors=[], writes=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()!=='GET')writes.push(r.url())});
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{
  await document.querySelector('.brand-logo img').decode();
  const original=CanvasRenderingContext2D.prototype.drawImage;
  window.logoDraws=[];
  CanvasRenderingContext2D.prototype.drawImage=function(input,...args){
   if(input instanceof HTMLImageElement)logoDraws.push({src:input.src,x:args[0]});
   return original.call(this,input,...args);
  };
 });
 const official=await page.locator('.brand-logo img').first().getAttribute('src');
 assert.equal(await page.locator('.schedule-raw-print-brand img').getAttribute('src'),official);

 const btn=(name,root=page)=>root.getByRole('button',{name,exact:true}).first();
 const dlg=page.locator('#modal'),css=()=>page.locator('#schedulePrintOnly');
 const file=async(action,name)=>{
  const event=page.waitForEvent('download');await action();
  const d=await event,f=path.join(root,name+'.pdf');await d.saveAs(f);
  assert.equal(await d.failure(),null);
  const b=fs.readFileSync(f);assert.ok(b.length>8000);assert.equal(b.subarray(0,8).toString(),'%PDF-1.4');
  return Number(b.toString('latin1').match(/\/Count (\d+)/)?.[1]);
 };
 const tested=[];
 for(const [kind,label,n] of [['master','طباعة / PDF',10],['teacher','طباعة / PDF',1],['classes','طباعة / PDF',1],['teachers','طباعة',2],['reports','طباعة التقرير',2],['absence','طباعة الانتظار',1]]){
  await page.evaluate(({kind,date})=>{absenceDate=date;go(kind)}, {kind,date});
  await btn(label).click();
  assert.equal(await dlg.isVisible(),true);
  await page.evaluate(()=>window.logoDraws=[]);
  assert.equal(await file(()=>btn('تحميل PDF',dlg).click(),kind),n);
  const drawn=await page.evaluate(()=>window.logoDraws);
  assert.equal(drawn.length,n);assert.ok(drawn.every(x=>x.src===official&&x.x>=1400));
  await btn('طباعة من المتصفح',dlg).click();
  assert.equal(await css().count(),1);
  for(const picture of await css().locator('.schedule-paper-brand img').all())assert.equal(await picture.getAttribute('src'),official);
  assert.ok(await css().locator('.schedule-paper-brand img').count()>0);
  await page.emulateMedia({media:'print'});
  assert.equal(await css().isVisible(),true);assert.equal(await page.locator('.layout').isVisible(),false);
  if(kind==='master'){assert.equal(await css().locator('section').count(),5);await page.pdf({path:path.join(root,'native-master.pdf'),preferCSSPageSize:true});}
  await page.emulateMedia({media:'screen'});
  assert.equal(await css().isVisible(),false);
  await btn('مشاركة PDF',dlg).click();
  assert.ok(await page.evaluate(()=>window.lastShared?.endsWith('.pdf')));
  await page.locator('#apply').click();
  await css().waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  tested.push(kind);
 }
 await page.evaluate(()=>{
  const sample=data.teachers[0];
  data.teachers=Array.from({length:74},(_,i)=>({...clone(sample),id:'repeat'+i,name:'معلم الطباعة '+i}));
  go('master','0');
 });
 await btn('طباعة / PDF').click();
 await btn('طباعة من المتصفح',dlg).click();
 await page.emulateMedia({media:'print'});
 assert.equal(await css().isVisible(),true);
 await page.pdf({path:path.join(root,'native-repeat-logo.pdf'),preferCSSPageSize:true});
 await page.emulateMedia({media:'screen'});
 await page.evaluate(()=>document.querySelector('#modal').close());await css().waitFor({state:'detached'});
 await page.reload();
 await page.evaluate(()=>go('master','0'));
 await btn('طباعة / PDF').click();
 assert.equal(await file(()=>btn('تحميل PDF',dlg).click(),'master-filtered'),2);
 await page.evaluate(()=>{window.print=()=>{throw Error('test no native print')}});
 await btn('طباعة من المتصفح',dlg).click();
 await page.getByText('تعذر فتح الطباعة. استخدم تنزيل PDF.').waitFor({state:'visible'});
 assert.equal(await file(()=>btn('تحميل PDF',dlg).click(),'fallback'),2);
 await page.locator('#apply').click();
 await page.evaluate(d=>{absenceDate=d;go('absence')},date);
 assert.equal(await file(()=>btn('تحميل PDF').click(),'daily-direct'),1);
 await btn('تقرير إقفال الشهر').click();
 assert.equal(await file(()=>btn('تنزيل PDF',dlg).click(),'closeout'),1);
 await btn('طباعة التقرير',dlg).click();
 assert.ok(await css().textContent().then(t=>t.includes('الإجمالي')));
 await page.locator('#apply').click();
 await css().waitFor({state:'detached'});
 assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
 await context.close();
 console.log('PASS: native view, PDF downloads, share/fallback, monthly closeout, and mobile width for',tested.join(', '),root);
}finally{await browser.close();server.close()}
