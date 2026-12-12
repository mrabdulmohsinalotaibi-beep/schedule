import {schedulePdfReader} from './schedule-pdf-reader.js';

function pdfImportClient(){
 const pdfRules=schedulePdfReader(),pdfAssets='/login/schedule-pdf/v1/';
 let pdfReview=null;
 async function exportImportableSchedulePdf(){
  const control=document.querySelector('#modal'),original=$('#pdfExportStatus');
  if(!control.open||!original)return;
  original.textContent='جارٍ تجهيز ملف PDF…';
  try{
   const teachers=orderedScheduleTeachers();
   const importable=pdfRules.encodeNative(teachers);
   const label=activeScheduleLabel(),spec={paper:'a3',title:'الجدول العام للمعلمين',school:data.school,
    name:'جدول-الذات-قابل-للاستيراد.pdf',summary:teachers.length+' معلم · الأسبوع كاملًا · '+label,
    days:[...data.days],periods:data.periods,importable,rows:teachers.map(t=>({name:t.name,load:counts(t).lessons,nameReview:!!t.nameNote,
     slots:t.slots.map(slot=>({value:slot.value||'—',subject:slot.subject||'',review:!!slot.note||slot.value==='؟'}))}))};
   const logo=officialPrintLogo();if(!logo.complete||!logo.naturalWidth)await preparePrintLogo();
   if(!control.open||$('#pdfExportStatus')!==original)return;
   const file=pdfCover(spec),url=URL.createObjectURL(file);
   const view=document.createElement('a');view.href=url;view.target='_blank';view.rel='noopener';view.textContent='فتح الملف';
   original.replaceChildren('تم تجهيز PDF. ',view);
   setTimeout(()=>URL.revokeObjectURL(url),180000);downloadScheduleFile(file,url);
  }catch(e){if($('#pdfExportStatus')===original)original.textContent=e.message;}
 }
 function openPdfScheduleImport(){
  if(!canChangePortfolio())return;
  if(Object.keys(portfolioMeta().tables).length>=9)return toast('الحد الحالي عشرة جداول. لم يتغير شيء.');
  pdfReview=null;
  openModal('استيراد جدول من PDF',
   '<div class="notice">يرتّب الموقع حصص الملف كما هي، ثم يفتحها في جدول جديد. جدولك الحالي وسجلاته تبقى كما هي.</div>'+
   '<p class="small muted">يدعم PDF النصي لجدول المعلمين، أو الملف الناتج من «تنزيل PDF قابل للاستيراد». القراءة على هذا الجهاز. الصور الممسوحة غير مدعومة.</p>'+
   '<div class="field"><label for="schedulePdfFile">ملف الجدول</label><input id="schedulePdfFile" type="file" accept=".pdf,application/pdf"></div>'+
   '<p id="schedulePdfState" role="status" aria-live="polite"></p>',()=>{void readPdfSchedule();return false});
  $('#apply').textContent='قراءة الملف';
  $('#schedulePdfFile').addEventListener('change',()=>{if($('#schedulePdfFile')?.files.length)void readPdfSchedule();});
 }
 async function readPdfSchedule(){
  const input=$('#schedulePdfFile'),file=input?.files?.[0],state=$('#schedulePdfState'),apply=$('#apply'),dlg=$('#modal');
  if(!input||!state||input.disabled)return;
  $('#modalError').textContent='';
  if(!file){$('#modalError').textContent='اختر ملف PDF أولًا.';return;}
  if(file.size<10||file.size>16*1024*1024){$('#modalError').textContent='اختر PDF لا يتجاوز ١٦ ميغابايت.';return;}
  const current=()=>dlg.open&&$('#schedulePdfFile')===input;
  apply.disabled=true;input.disabled=true;state.textContent='جارٍ فتح PDF…';
  let task, timer, n=0;
  try{
   const read=async()=>{
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!new TextDecoder().decode(bytes.subarray(0,5)).startsWith('%PDF-'))throw Error('الملف ليس PDF صالحًا.');
    const lib=await import(pdfAssets+'pdf.min.mjs');
    if(!current())return null;
    lib.GlobalWorkerOptions.workerSrc=pdfAssets+'pdf.worker.min.mjs';
    task=lib.getDocument({data:bytes,isEvalSupported:false,disableFontFace:true,stopAtErrors:true,useWorkerFetch:false,enableXfa:false});
    const pdf=await task.promise;
    const metadata=await pdf.getMetadata();
    const native=pdfRules.decodeNative(metadata.info?.Keywords);
    if(native)return native;
    if(pdf.numPages>24)throw Error('يدعم الاستيراد حتى ٢٤ صفحة في الملف الواحد.');
    const pages=[];
    for(n=1;n<=pdf.numPages;n++){
     if(!current())return null;
     state.textContent='تُقرأ الصفحة '+n+' من '+pdf.numPages+'…';
     const page=await pdf.getPage(n);
     const content=await page.getTextContent();
     pages.push(pdfRules.parsePage(content.items));page.cleanup();
    }
    return pdfRules.combine(pages);
   };
   const model=await Promise.race([read(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('استغرقت القراءة وقتًا طويلًا. جرّب ملف PDF أصغر.')),45000);})]);
   if(!current()||!model)return;
   pdfReview=model;
   const meta=portfolioMeta(), used=new Set([meta.primaryLabel,...Object.values(meta.tables).map(t=>t.name)]);
   const base=file.name.replace(/\.pdf$/i,'').trim()||'جدول مستورد';
   let label=base.slice(0,70),k=2;
   while(used.has(label)){const suffix=' ('+(k++)+')';label=base.slice(0,70-suffix.length)+suffix;}
   showPdfScheduleReview(model,label);
  }catch(e){
   if(!current())return;
   const known=e?.name==='PasswordException'?'الملف محمي بكلمة مرور. صدّر نسخة PDF غير مقفلة لاستيرادها.':/[\u0600-\u06ff]/.test(e?.message||'')?e.message:'تعذّرت قراءة الملف. أعد المحاولة أو اختر نسخة PDF نصية أخرى.';
   $('#modalError').textContent=(n?'الصفحة '+n+': ':'')+known;
   state.textContent='لم تُستورد أي بيانات.';
  }finally{
   clearTimeout(timer);
   if(task)void task.destroy().catch(()=>{});
   if(current()){input.disabled=false;apply.disabled=false;}
  }
 }
 function pdfTeacherPreview(i){
  const box=$('#schedulePdfPreview'),t=pdfReview?.teachers[i];if(!box||!t)return;
  const rows=t.slots.map((s,i)=>s.value?'<tr><td>'+esc(slotTitle(i))+'</td><td>'+esc(s.value)+'</td><td>'+esc(s.subject||'—')+'</td><td>'+esc(s.note||'')+'</td></tr>':'').join('');
  box.innerHTML=rows?table(['اليوم والحصة','الفصل / الرمز','المادة','المراجعة'],rows):'<p>لا توجد حصص لهذا المعلم.</p>';
 }
 function showPdfScheduleReview(model,label){
  const {teachers,lessons,classes,subjects,issues,days,coverage}=model;
  const missing=pdfRules.days.filter((_,i)=>!days.includes(i));
  const warning=issues.length||missing.length||coverage.length;
  const summary=teachers.length+' معلم · '+lessons+' حصة · '+classes.length+' فصل · '+subjects.length+' مادة مقروءة';
  const errorRows=issues.slice(0,40).map(x=>'<li>'+esc(x.name+' · '+slotTitle(x.i)+' · '+x.text)+'</li>').join('');
  openModal('معاينة الجدول المستورد',
    '<div class="notice">'+esc(summary)+'</div>'+
    (missing.length?'<p class="error">أيام لم ترد في الملف: '+esc(missing.join('، '))+'</p>':'')+
    (coverage.length?'<details open><summary>'+coverage.length+' معلم لم يظهر صفه في بعض أيام الملف</summary><p>هذه الأيام لم ترد لهذا المعلم، وليست حصصًا فارغة مؤكدة.</p><ul>'+coverage.slice(0,40).map(x=>'<li>'+esc(x.name+' · '+x.days.map(d=>pdfRules.days[d]).join('، '))+'</li>').join('')+'</ul>'+(coverage.length>40?'<p>تظهر أول ٤٠ حالة.</p>':'')+'</details>':'')+
    (issues.length?'<details open><summary>'+issues.length+' ملاحظة تحتاج مراجعة</summary><ul>'+errorRows+'</ul>'+(issues.length>40?'<p>تظهر أول ٤٠ ملاحظة هنا؛ تبقى جميع الخانات معلّمة في الجدول.</p>':'')+'</details>':'')+
    '<div class="field"><label for="schedulePdfName">اسم الجدول الجديد</label><input id="schedulePdfName" maxlength="70" value="'+esc(label||'جدول مستورد')+'"></div>'+
    '<details><summary>استعراض حصص كل معلم</summary><div class="field"><label for="schedulePdfTeacher">المعلم</label><select id="schedulePdfTeacher">'+teachers.map((t,i)=>'<option value="'+i+'">'+esc(t.name)+'</option>').join('')+'</select></div><div id="schedulePdfPreview"></div></details>'+
    (warning?'<p><label><input class="check" id="schedulePdfConfirm" type="checkbox"> راجعت الملاحظات وأريد الحفظ للمراجعة دون تخمين البيانات الناقصة.</label></p>':'')+
    '<p class="small muted">الحفظ يضيف جدولًا مستقلًا فقط. لا ينسخ سجلات الغياب أو الانتظار.</p>',()=>{createPdfSchedule(model,warning);return false;});
  $('#apply').textContent='حفظ كجدول جديد';
  $('#schedulePdfTeacher').addEventListener('change',e=>pdfTeacherPreview(Number(e.target.value)));
  pdfTeacherPreview(0);
 }
 function createPdfSchedule(model,warning){
  if(!canChangePortfolio())return;
  if(model!==pdfReview)throw Error('أعد معاينة الملف.');
  const field=$('#schedulePdfName'),name=field.value.trim(),dlg=$('#modal');
  if(!name||name.length>70)throw Error('أدخل اسمًا للجدول.');
  if(warning&&!$('#schedulePdfConfirm').checked)throw Error('راجع الملاحظات ثم أكّد الحفظ.');
  const root=envelopeFromActive(), meta=portfolioMeta(root);
  if(Object.keys(meta.tables).length>=9)throw Error('وصل عدد الجداول إلى الحد المسموح.');
  if([meta.primaryLabel,...Object.values(meta.tables).map(t=>t.name)].includes(name))throw Error('يوجد جدول بهذا الاسم، اختر اسمًا مختلفًا.');
  const id='table-'+crypto.randomUUID();
  const matchingCatalog=catalog(), classData=new Map(matchingCatalog.classes.map(c=>[c.code,c]));
  const next={version:1,school:data.school,days:clone(data.days),periods:data.periods,settings:clone(data.settings),
   teachers:model.teachers.map(t=>{
    const gaps=[...(model.coverage.find(r=>r.name===t.name)?.days||[]),...[0,1,2,3,4].filter(d=>!model.days.includes(d))];
    const slots=t.slots.map((s,i)=>gaps.includes(Math.floor(i/7))?{...s,note:'هذا اليوم غير ممثل في صف المعلم في ملف PDF'}:s);
    return {...t,slots,id:'pdf-'+crypto.randomUUID(),nameNote:''};
   }),
   catalog:{stages:matchingCatalog.stages,classes:model.classes.map(code=>classData.get(code)||{code,stage:'',grade:'',section:''}),subjects:model.subjects},
   absences:[],covers:[],archivedCovers:[],history:[{time:new Date().toISOString(),label:'إنشاء جدول مستقل من PDF'}]};
  const updated={...root,schedulePortfolio:{...meta,tables:{...meta.tables,[id]:{name,data:next}}}};
  if(!safeImportData(next)||!validateSchedulePortfolio(updated,safeImportData)||!portfolioFits(updated))throw Error('تجاوز الملف سعة حفظ الجداول؛ لم يتغير أي جدول.');
  installScheduleEnvelope(updated,portfolioOriginal,id);
  teacherFilter='';classFilter='';absenceDate=saudiDate();coverFilter='';genTeacher='';genClass='';
  pdfReview=null;dlg.close();save();go('master');
  toast('أضيف جدول مستقل. تابع حالة الحفظ أعلى الصفحة.');
 }
}
// Match each column to a named day and period rather than literal accents or position.
export function tabularScheduleColumns(head,days){
 const clean=v=>String(v??'').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').replace(/[أإآٱ]/g,'ا').replace(/[ـ\p{M}]/gu,'').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c<'۰'?0x660:0x6f0))).trim();
 const day=v=>clean(v).replace(/[\s:–—-]/g,'').replace(/^يوم/,'');
 const canonical=v=>({احد:'الاحد',اثنين:'الاثنين',اثنان:'الاثنين',ثلاثاء:'الثلاثاء',اربعاء:'الاربعاء',خميس:'الخميس'})[day(v).replace(/^ال/,'')]||'';
 const startError='لم يتعرّف الموقع على صف عناوين جدول المعلمين. اختر الملف الذي يبدأ بالمعلم ثم المادة ثم النصاب.';
 if(!Array.isArray(head)||head.length!==38||!['المعلم','اسم المعلم'].includes(clean(head[0]))||!['المادة','التخصص'].includes(clean(head[1]))||!['النصاب','النصاب المستهدف'].includes(clean(head[2])))throw Error(startError);
 const ids=days.map(canonical);
 if(ids.length!==5||ids.some(x=>!x)||new Set(ids).size!==5)throw Error('أسماء أيام الجدول المفتوح غير واضحة. لم تُنقل أي حصص.');
 const slots=Array(35).fill(-1);
 for(let c=3;c<head.length;c++){
  const m=clean(head[c]).match(/^(.+?)[\s:|–—-]*(?:الحصة[\s:–—-]*)?([1-7])$/u);
  const d=m?ids.indexOf(canonical(m[1])):-1;
  if(d<0)throw Error('عنوان اليوم أو الحصة غير معروف في العمود '+(c+1)+'. لم تُنقل أي حصص.');
  const i=d*7+Number(m[2])-1;
  if(slots[i]!==-1)throw Error('تكرر عنوان اليوم والحصة في الملف. لم تُنقل أي حصص.');
  slots[i]=c;
 }
 if(slots.some(x=>x<0))throw Error('ينقص الملف عنوان حصة. لم تُنقل أي حصص.');
 return slots;
}
export function enhanceSchedulePdfImport(html){
 const strict="function csvPlan(rows){if(rows[0]?.length!==38||rows[0][0]!=='المعلم'||!data.days.flatMap(d=>Array.from({length:7},(_,p)=>`${d} ${p+1}`)).every((h,i)=>rows[0][i+3]===h))throw Error('استخدم ملف CSV الصادر من جداول الذات');";
 const exact=strict;
 if(!html.includes(exact)||!html.includes('values:r.slice(3).map(norm)'))throw Error('Missing tabular schedule import anchors');
 html=html.replace(exact,()=>tabularScheduleColumns.toString()+'\nfunction csvPlan(rows){const columnSlots=tabularScheduleColumns(rows[0],data.days);').replace('values:r.slice(3).map(norm)','values:columnSlots.map(c=>norm(r[c]))');
 const ident="${btn('تغيير اسم الجدول المفتوح','editSchedulePortfolio(true)')}";
 const alternative="+btn('تغيير اسم الجدول المفتوح','editSchedulePortfolio(true)')";
 const chosen=html.includes(ident)?ident:alternative;
 if(!html.includes(chosen)||!html.includes(' function openSchedulePortfolio('))throw Error('Missing schedule PDF import anchors');
 const add=chosen===ident?"${btn('استيراد PDF إلى جدول جديد','openPdfScheduleImport()')}":"+btn('استيراد PDF إلى جدول جديد','openPdfScheduleImport()')";
 const exportAction="btn('تنزيل PDF قابل للاستيراد','exportImportableSchedulePdf()')";
 const status='<p id="pdfExportStatus" class="small muted" role="status">الملف يشمل الأسماء والحصص والمواد فقط؛ لا يشمل الجوال أو سجلات الغياب والانتظار.</p>';
 // Insert into the same actions group; status remains outside it.
 html=html.replace(chosen,()=>chosen+add+(chosen===ident?'\${'+exportAction+'}':"+"+exportAction));
 const title="openModal('إدارة الجداول',";
 const context=html.indexOf(title);
 if(context<0)throw Error('Missing export status anchor');
 const end=html.indexOf(',()=>true);',context);
 if(end<0||html[end-1]!=='`')throw Error('Unrecognized portfolio modal');
 html=html.slice(0,end-1)+status+html.slice(end-1);
 const body=pdfImportClient.toString();
 return html.replace(' function openSchedulePortfolio(',()=>schedulePdfReader.toString()+'\n'+body.slice(body.indexOf('{')+1,body.lastIndexOf('}'))+'\n function openSchedulePortfolio(');
}
