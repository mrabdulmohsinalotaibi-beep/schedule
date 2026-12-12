import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import UI from './ui-legacy.js';
import {enhanceSchedulePortfolio} from './schedule-portfolio.js';
import {enhanceCoverOperations} from './cover-operations.js';
import {enhanceSchedulePdfImport} from './schedule-pdf-import.js';
import {schedulePdfReader} from './schedule-pdf-reader.js';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
const days=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'];
const blank=()=>({value:'',subject:'',note:'',source:''});
const primary={version:1,school:'مدرسة تجريبية',periods:7,days,settings:{start:'07:00',duration:45},teachers:[{id:'original',name:'المعلم الأساسي',subject:'رياضيات',slots:Array.from({length:35},blank)}],absences:[{id:'a1',t:'original',date:'2026-10-30'}],covers:[],history:[]};
const orig=JSON.stringify(primary);
const liveTest=process.env.SCHEDULE_PDF_LIVE_FIXTURE;
const edge=liveTest?(await import(liveTest)).default:null;
const fakeStore={fetch:async req=>new URL(req.url).pathname==='/api/local-migration'?Response.json({sealed:true}):Response.json({peers:[]})};
const fakeEnv={SCHEDULE:{idFromName:x=>x,get:()=>fakeStore}};
let current=primary,saves=0;
const html=enhanceSchedulePdfImport(enhanceSchedulePortfolio(enhanceCoverOperations(UI),false));
const server=createServer(async(req,res)=>{
 if(edge){
  if(req.url==='/login/activity'||req.url==='/login/activity.js'){
   res.writeHead(200,{'Content-Type':req.url.endsWith('.js')?'text/javascript':'application/json'}).end(req.url.endsWith('.js')?'':'{}');return;
  }
  const r=await edge.fetch(new Request('http://'+req.headers.host+req.url,{headers:{'x-synthetic-owner':'1'}}),fakeEnv);
  res.writeHead(r.status,Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));return;
 }
 if(req.url==='/api/schedule'&&req.method==='PUT'){
  const parts=[];for await(const p of req)parts.push(p);
  current=JSON.parse(Buffer.concat(parts)).data;saves++;
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({revision:1+saves}));return;
 }
 if(req.url?.startsWith('/login/schedule-pdf/v1/')){
  const f=req.url.split('/').pop();
  if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(f)){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':'text/javascript'}).end(await readFile('vendor/schedule-pdf/'+f+'.txt'));return;
 }
 if(req.url!=='/'){res.writeHead(404).end();return;}
 const s=html.replace(/<script type="application\/json" id="seed">[\s\S]*?<\/script>/,'<script type="application/json" id="seed">'+JSON.stringify(primary)+'</script>').replace(/<script type="application\/json" id="current">[\s\S]*?<\/script>/,'<script type="application/json" id="current">'+JSON.stringify({revision:1,data:current})+'</script>');
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
 res.end(s);
});
const fixture=await browser.newPage();
const makePdf=async (conflict=false)=>{
 const f=(d,p,i)=>{
  if(d===0&&p===1)return i===0?'١/٢':conflict?'١/٢':'٢/٣';
  if(d===4&&p===7&&i===0)return 'علوم ٣/١';
  if(d===2&&p===3&&i===1)return 'احتياط';
  return '';
 };
 await fixture.setContent('<html dir="rtl" lang="ar"><meta charset="utf-8"><style>body{font:14px Arial}table{width:100%;border-collapse:collapse}th,td{border:1px solid #aaa;text-align:center;white-space:nowrap;padding:6px 1px}th:first-child{width:75px}thead th{background:#eee} td{height:28px}td:nth-child(2){min-width:65px}</style><h1>الجدول المدرسي الأسبوعي</h1><table><thead><tr><th rowspan=2>اسم المعلم</th><th rowspan=2>المادة</th>'+days.map(d=>'<th colspan=7>'+d+'</th>').join('')+'<th rowspan=2>النصاب</th></tr><tr>'+Array.from({length:35},(_,p)=>'<th>'+('١٢٣٤٥٦٧'[p%7])+'</th>').join('')+'</tr></thead><tbody>'+['أحمد نموذج','ماجد نموذج'].map((n,i)=>'<tr><td>'+n+'</td><td>'+(i===0?'رياضيات':'لغتي')+'</td>'+Array.from({length:35},(_,p)=>'<td>'+f(Math.floor(p/7),p%7+1,i)+'</td>').join('')+'<td>١٨</td></tr>').join('')+'</tbody></table></html>');
 return fixture.pdf({format:'A3',landscape:true,printBackground:true});
};
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const page=await browser.newPage({acceptDownloads:true,viewport:{width:390,height:820}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const click=name=>page.getByRole('button',{name,exact:true}).first().click();
async function read(buffer){await click('إدارة الجداول');await click('استيراد PDF إلى جدول جديد');await page.locator('#schedulePdfFile').setInputFiles({name:'جدول عينة.pdf',mimeType:'application/pdf',buffer});}
try{
 await page.goto(origin+(edge?'/local':''));
 if(edge){
  await page.waitForFunction(()=>Boolean(localVault));
  await page.evaluate(async base=>{await persistLocal(makeLocalState(base,base));displayLocal();},primary);
  await page.locator('.schedule-portfolio-bar').waitFor();
 }
 const good=await makePdf(),conflict=await makePdf(true);
 const debug=await page.evaluate(async(bytes)=>{
  const l=await import('/login/schedule-pdf/v1/pdf.min.mjs');
  l.GlobalWorkerOptions.workerSrc='/login/schedule-pdf/v1/pdf.worker.min.mjs';const d=await l.getDocument({data:new Uint8Array(bytes)}).promise;const p=await d.getPage(1);return (await p.getTextContent()).items.map(o=>[o.str,o.transform?.[4],o.transform?.[5],o.width]);
 },[...good]);
 if(process.env.PDF_DEBUG)console.log(debug);
 await read(good);
 await page.getByText('معاينة الجدول المستورد',{exact:true}).waitFor({timeout:7500}).catch(async e=>{console.error(await page.locator('#modal').innerText(),errors,debug);throw e;});
 assert.deepEqual(await page.evaluate(()=>pdfReview.teachers.map(t=>[t.name,t.slots[0].value,t.slots[0].subject,t.slots[34].subject,t.slots[16].value])),[['أحمد نموذج','1/2','رياضيات','علوم',''],['ماجد نموذج','2/3','لغتي','','احتياط']]);
 assert.equal(saves,0);
 if(edge)assert.equal(await page.evaluate(()=>Boolean(localRecord.data.schedulePortfolio)),false);
 await click('إلغاء');assert.equal(saves,0);
 await read(conflict);
 await page.getByText('معاينة الجدول المستورد',{exact:true}).waitFor({timeout:7500});
 assert.match(await page.locator('#modal').innerText(),/تعارض الفصل/);
 await click('حفظ كجدول جديد');
 assert.match(await page.locator('#modalError').innerText(),/راجع الملاحظات/);assert.equal(saves,0);
 await page.locator('#schedulePdfConfirm').check();
 await click('حفظ كجدول جديد');
 await page.waitForFunction(()=>!dirty&&!saving);
 if(edge){
  const before=await page.evaluate(async()=>{const x=await localVault.readState();return x.value.data;});
  current=before;saves=Object.keys(current.schedulePortfolio.tables).length;
  await page.reload();await page.waitForFunction(()=>Boolean(localRecord)&&!dirty&&!saving);
  assert.equal(await page.evaluate(()=>data.teachers[0].slots[34].subject),'علوم');
 }
 const {schedulePortfolio,...untouched}=current;
 assert.deepEqual(untouched,JSON.parse(orig));
 const [{name,data}]=Object.values(schedulePortfolio.tables);
 assert.equal(name,'جدول عينة');assert.deepEqual(data.absences,[]);assert.deepEqual(data.covers,[]);
 assert.equal(data.teachers[0].slots[34].subject,'علوم');assert.equal(data.teachers[1].slots[0].value,'1/2');assert.match(data.teachers[1].slots[0].note,/تعارض/);
 assert.equal(saves,1);
 const failed=Buffer.from('%PDF-invalid');
 await read(failed);await page.getByText('لم تُستورد أي بيانات.').waitFor({timeout:7500}); assert.equal(saves,1);
 await click('إلغاء');
 const created=await page.evaluate(()=>{
  const teachers=Array.from({length:39},(_,n)=>({id:'fictional-'+n,name:'معلم تجريبي '+n,slots:Array.from({length:35},(_,p)=>{
   if((n+p)%4===0)return {value:'',subject:'',note:'',source:''};
   return {value:(n+1)+'/1',subject:p%2?'اللغة العربية':'رياضيات',note:'',source:''};
  })}));
  data.teachers=teachers;data.absences=[{id:'synthetic-secret',t:'fictional-0',date:'2026-01-01',reason:'PRIVATE_ABSENCE_ONLY'}];
  data.teachers[0].phone='PRIVATE_PHONE_ONLY';
  return teachers.map(t=>[t.name,t.slots.map(s=>[s.value,s.subject])]);
 });
 await click('إدارة الجداول');
 const pending=page.waitForEvent('download',{timeout:15000});
 await click('تنزيل PDF قابل للاستيراد');
 const download=await pending,native=await readFile(await download.path());
 assert.equal(native.subarray(0,5).toString(),'%PDF-');
 await click('إلغاء');await read(native);
 await page.getByText('معاينة الجدول المستورد',{exact:true}).waitFor({timeout:7500});
 const extracted=await page.evaluate(()=>pdfReview.teachers.map(t=>[t.name,t.slots.map(s=>[s.value,s.subject])]));
 assert.deepEqual(extracted.sort((a,b)=>a[0].localeCompare(b[0])),created.sort((a,b)=>a[0].localeCompare(b[0])));
 assert.equal(await page.evaluate(()=>pdfReview.issues.length),0);
 const bytes=native.toString('latin1'), encoded=bytes.match(/ATHAT-WEEKLY-PDF-V1:([A-Za-z0-9+/=]+)/)?.[1];
 assert.ok(encoded);
 const payload=Buffer.from(encoded,'base64').toString('utf8');
 assert.doesNotMatch(payload,/PRIVATE_|fictional-|synthetic-secret/);
 const reader=schedulePdfReader();
 const gaps=reader.combine([{days:[0],groups:[{name:'A',target:'',subject:'رياضيات',contents:new Map([[0,['1/1']]])}]},
   {days:[1,2,3,4],groups:[{name:'B',target:'',subject:'علوم',contents:new Map([[7,['2/1']]])}]}]);
 assert.deepEqual(gaps.coverage,[{name:'A',days:[1,2,3,4]},{name:'B',days:[0]}]);
 assert.deepEqual(errors,[]);
 assert.throws(()=>schedulePdfReader().parsePage([]),/صورة بدون نص/);
 console.log('PASS actual Arabic RTL PDF, exact slots/materials, cancellation, warnings, separate table and invalid PDF');
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
