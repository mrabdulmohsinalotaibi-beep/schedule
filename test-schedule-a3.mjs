import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { enhanceCoverOperations } from './cover-operations.js';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const read=n=>JSON.parse(fs.readFileSync(n,'utf8').trim().slice(15).replace(/;$/,''));
const mk=(value,subject='',note='')=>({value,subject,note});
const subjects=['رياضيات','علوم','لغتي','لغة إنجليزية','الدراسات الإسلامية','مهارات رقمية','دراسات اجتماعية'];
const teachers=Array.from({length:52},(_,i)=>({
 id:'t'+i,name:(i<40?'معلم:**':'إضافي:**')+' عبدالعزيز بن عبدالله التجريبي '+(i+1),subject:'رياضيات',slots:Array.from({length:35},(_,j)=>j===34&&i===39?mk('3/7','مهارات رقمية'):j===15&&i===1?mk('2/1','علوم','مراجعة'):j%11===0?mk(''):mk(((i+j)%3+1)+'/'+(j%7+1),subjects[(j+i)%subjects.length]))
}));
const data={version:1,school:'متوسطة اختبار الأسبوع الدراسي',periods:7,days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],settings:{},teachers,absences:[],covers:[],history:[]};
const html=enhanceCoverOperations(read('ui-legacy.js')).replace('__PRIVATE_ORIGINAL__',()=>JSON.stringify(data)).replace('__PRIVATE_CURRENT__',()=>JSON.stringify({data,revision:1}));
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const output=process.env.PDF_TEST_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'athat-a3-'));
fs.mkdirSync(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
 await ctx.addInitScript(()=>{
  window.print=()=>{window.printClicks=(window.printClicks||0)+1};
  window.printTexts=[];
  const fill=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(txt,x,y,width){
   if(this.canvas.width>3000)window.printTexts.push({txt,x,y,width});
   return fill.apply(this,arguments);
  }
 });
 const page=await ctx.newPage();const errors=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))writes.push(r.url())});
 await page.goto('http://127.0.0.1:'+server.address().port);
 const open=()=>page.getByRole('button',{name:'طباعة / PDF',exact:true}).click();
 const dialog=page.locator('#modal'),format=dialog.locator('#schedulePrintFormat');
 const download=async(name)=>{
  const pending=page.waitForEvent('download');
  await dialog.getByRole('button',{name:'تحميل PDF',exact:true}).click();
  const file=await pending,loc=path.join(output,name+'.pdf');await file.saveAs(loc);
  assert.equal(await file.failure(),null);return fs.readFileSync(loc).toString('latin1');
 };
 const close=()=>dialog.getByRole('button',{name:'إغلاق',exact:true}).last().click();
 const setMaster=async(q,review=false)=>page.evaluate(({q,review})=>{go('master','2');query=q;reviewFilter=review;render()},{q,review});
 await setMaster('معلم:**');await open();
 assert.equal(await format.inputValue(),'a4');
 const old=await download('single-day-a4');
 assert.match(old,/\/MediaBox \[0 0 842 595\]/);assert.match(old,/\/Count 4\b/);
 await format.selectOption('a3');
 assert.match(await dialog.locator('#schedulePrintFormatHelp').textContent(),/جميع أيام الأسبوع/);
 const a3=await download('full-week-40-teachers');
 assert.match(a3,/\/Count 1\b/);
 assert.match(a3,/\/MediaBox \[0 0 1190\.55 841\.89\]/);
 assert.match(a3,/\/Width 3572 \/Height 2526\b/);
 const texts=await page.evaluate(()=>window.printTexts);
 for(const name of ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','النصاب','المعلّم'])assert.ok(texts.some(t=>t.txt===name),name);
 for(const i of Array.from({length:40},(_,i)=>i+1))assert.ok(texts.some(x=>x.txt==='معلم:** عبدالعزيز بن عبدالله التجريبي '+i),'filtered teacher row '+i);
 assert.ok(!texts.some(x=>x.txt.includes('إضافي:**')));
 const row40=texts.find(x=>x.txt.endsWith('التجريبي 40'));
 assert.ok(row40.y<815);
 assert.ok(texts.some(x=>x.txt==='3/7'&&Math.abs(x.y-row40.y)<9&&x.x<90),'last slot (Thursday period 7) draws left of row');
 await dialog.getByRole('button',{name:'طباعة من المتصفح',exact:true}).click();
 await page.emulateMedia({media:'print'});
 assert.equal(await page.locator('#schedulePrintOnly canvas').isVisible(),true);
 assert.equal(await page.locator('.layout').isVisible(),false);
 const native=Buffer.from(await page.pdf({path:path.join(output,'native-first.pdf'),preferCSSPageSize:true})).toString('latin1');
 assert.equal(native.match(/\/Type \/Page\b/g)?.length,1);
 assert.ok(native.includes('/MediaBox [0 0 1190.')||native.includes('/MediaBox [0 0 1191.'));
 await page.emulateMedia({media:'screen'});
 await format.selectOption('a4');
 assert.equal(await page.locator('#scheduleA3Paper').count(),0);assert.equal(await page.locator('#schedulePrintOnly').count(),0);
 await close();
 await setMaster('معلم:**',true);await open();await page.evaluate(()=>window.printTexts=[]);await format.selectOption('a3');
 const reviewed=await download('review-a3');assert.match(reviewed,/\/Count 1\b/);
 const reviews=await page.evaluate(()=>window.printTexts);
 assert.equal(reviews.filter(x=>x.txt.includes('التجريبي')).length,1);
 assert.ok(reviews.some(x=>x.txt.includes('المراجعة فقط')));
 assert.ok(reviews.some(x=>x.txt==='2/1 *'));
 await close();
 // More than 50 rows should be told to narrow the data, not silently clipped.
 await setMaster('');await open();await format.selectOption('a3');
 assert.equal(await format.inputValue(),'a4');
 assert.match(await dialog.locator('#printDeskStatus').textContent(),/٥٠ معلّمًا أو أقل/);
 await close();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
 await ctx.close();
 console.log('YES: 40 teacher/35 periods physical A3, filtered review, A4 unchanged, over-cap warning. PDFs:',output);
}finally{await browser.close();server.close()}
