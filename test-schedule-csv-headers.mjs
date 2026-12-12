import assert from 'node:assert/strict';
import fs from 'node:fs';
import localUI from './ui.js';
import legacyUI from './ui-legacy.js';
import {enhanceCoverOperations} from './cover-operations.js';
import {enhanceSchedulePortfolio} from './schedule-portfolio.js';
import {enhanceSchedulePdfImport,tabularScheduleColumns} from './schedule-pdf-import.js';
const sourceDays=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'];
const targetDays=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'];
const headers=['المعلم','المادة','النصاب',...sourceDays.flatMap(d=>Array.from({length:7},(_,p)=>d+' '+(p+1)))];
const variants=headers.map((v,i)=>i<3?v:'\u200fيوم '+v.replace(/ (\d)$/,(_,n)=>' - الحصة '+'٠١٢٣٤٥٦٧'[n]));
assert.deepEqual(tabularScheduleColumns(headers,targetDays),Array.from({length:35},(_,i)=>i+3));
assert.deepEqual(tabularScheduleColumns(variants,targetDays),Array.from({length:35},(_,i)=>i+3));
const shuffled=[...variants.slice(0,3),...variants.slice(3).reverse()];
assert.deepEqual(tabularScheduleColumns(shuffled,targetDays),Array.from({length:35},(_,i)=>37-i));
const duplicate=[...headers];duplicate[4]=duplicate[3];assert.throws(()=>tabularScheduleColumns(duplicate,targetDays),/تكرر/);
const unrelated=[...headers];unrelated[4]='الجمعة ٧';assert.throws(()=>tabularScheduleColumns(unrelated,targetDays),/غير معروف/);
for(const [ui,local] of [[legacyUI,false],[localUI,true]]){
 const html=enhanceSchedulePdfImport(enhanceSchedulePortfolio(enhanceCoverOperations(ui),local));
 for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(m[1]);
 const parse=html.slice(html.indexOf('function parseCSV('),html.indexOf("$('#fileInput').accept"));
 const plan=html.slice(html.indexOf('function tabularScheduleColumns('),html.indexOf('function importCSVPreview('));
 const norm='const '+html.match(/,(norm=v=>[^;]+;)/)[1];
 const read=Function('text','days',`const data={days,teachers:[]};${norm}\n${parse}\n${plan}\nreturn csvPlan(parseCSV(text.replace(/^\\ufeff/,'')));`);
 const row=['معلم تجريبي','رياضيات','',...Array.from({length:35},(_,i)=>i===34?'2/3':i===0?'1/2':'')];
 const input='\ufeff'+shuffled.join(',')+'\r\n'+[...row.slice(0,3),...row.slice(3).reverse()].join(',')+'\r\n';
 const result=read(input,targetDays);assert.deepEqual(result[0].values,row.slice(3));
 if(process.env.SCHEDULE_CSV_CHECK){
  const real=read(fs.readFileSync(process.env.SCHEDULE_CSV_CHECK,'utf8'),targetDays);
  assert.equal(real.length,39);
  assert.equal(real.flatMap(v=>v.values).filter(v=>/^\d+\/\d+$/.test(v)).length,665);
 }
}
console.log('CSV and Excel preview column matching passed for both workspace variants');
