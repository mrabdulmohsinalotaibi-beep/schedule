import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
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
const teachers=['a','b'].map(id=>({id,name:'معلم تجريبي '+id,subject:'رياضيات',slots:Array.from({length:35},()=>({value:'',note:'',subject:''}))}));
function set(t,i,value,note=''){teachers[t].slots[i]={value,note,subject:'رياضيات'}}
for(let p=0;p<7;p++){set(0,p,'1/1');set(1,p,'1/2')}
set(1,2,'');set(1,3,'1/2','خانة غير مؤكدة');
set(1,4,'1/1'); // duplicate does not count for a second class
for(let p=7;p<14;p++){set(0,p,'1/1');set(1,p,'1/2')}
const data={version:1,school:'مدرسة تجريبية فقط',periods:7,days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],settings:{},teachers,absences:[],covers:[],history:[]};
const html=enhance(read('ui-legacy.js')).replace('__PRIVATE_ORIGINAL__',()=>JSON.stringify(data)).replace('__PRIVATE_CURRENT__',()=>JSON.stringify({data,revision:1}));
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}}), errors=[], writes=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()!=='GET')writes.push(r.url())});
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('.assignment-alert').first().waitFor();
 await page.evaluate(()=>go('master','0'));
 const banner=page.locator('#assignmentAlert');
 assert.match(await banner.innerText(),/٢ حصة بلا إسناد/);
 assert.match(await banner.innerText(),/١ إسناد غير مؤكد/);
 await banner.getByRole('button',{name:'تنبيهات الإسناد'}).click();
 const details=page.locator('#assignmentAlertDetails');
 assert.equal(await details.getByRole('row').count(),4);
 assert.match(await details.getByRole('row').nth(1).innerText(),/٣[\s\S]*1\/2/);
 assert.match(await details.getByRole('row').nth(2).locator('td').nth(1).innerText(),/1\/2/);
 await page.locator('#assignmentAlertDay').selectOption('1');
 assert.match(await details.innerText(),/كل حصص الفصول مسندة/);
 await page.getByRole('button',{name:'عرض الجدول لهذا اليوم'}).click();
 assert.equal(await page.locator('#content select').first().inputValue(),'1');
 assert.match(await banner.innerText(),/الاثنين/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal(await page.evaluate(()=>assignmentGaps(5).configured),false);
 assert.equal(await page.evaluate(()=>{data.teachers=[];return assignmentGaps(0).configured}),false);
 assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
 console.log('PASS: day alert, confirmed gaps, uncertain slots, duplicates, day switch, no writes, mobile width');
}finally{await browser.close();server.close()}
