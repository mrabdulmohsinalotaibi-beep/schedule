/* Presentation only: ISO dates remain the persisted keys and chronological operands. */
export function enhanceHijriDates(html){
 const replace=(from,to,all=false)=>{
  if(!html.includes(from))throw Error('Hijri date integration missing '+from);
  html=all?html.replaceAll(from,()=>to):html.replace(from,()=>to);
 };
 const js=String.raw`
 const hijriZone='Asia/Riyadh';
 const hijriLocales='ar-SA-u-ca-islamic-umalqura-nu-arab',hijriFirstYear=1356,hijriLastYear=1500;
 const hijriFormatter=(locale,opts)=>{
  try{const f=new Intl.DateTimeFormat(locale,{calendar:'islamic-umalqura',timeZone:hijriZone,...opts});
   return f.resolvedOptions().calendar==='islamic-umalqura'?f:null;
  }catch{return null;}
 };
 const hijriFields=hijriFormatter('en-u-ca-islamic-umalqura-nu-latn',{year:'numeric',month:'numeric',day:'numeric'});
 const hijriNamed=hijriFormatter(hijriLocales,{year:'numeric',month:'long',day:'numeric'});
 const hijriMonthFormat=hijriFormatter(hijriLocales,{month:'long'});
 const saudiCivilFields=new Intl.DateTimeFormat('en-CA-u-ca-gregory-nu-latn',{timeZone:hijriZone,year:'numeric',month:'2-digit',day:'2-digit'});
 const hijriClock=new Intl.DateTimeFormat('ar-SA-u-nu-arab',{timeZone:hijriZone,hour:'numeric',minute:'2-digit'});
 const hijriDigits=s=>String(s).replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[Number(d)]);
 function hijriParts(iso){
  if(!hijriFields||!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
  const d=new Date(iso+'T12:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==iso)return null;
  const vals=Object.fromEntries(hijriFields.formatToParts(d).map(p=>[p.type,p.value]));
  const y=Number(vals.year),m=Number(vals.month),n=Number(vals.day);
  return Number.isInteger(y)&&y>=hijriFirstYear&&y<=hijriLastYear&&m>=1&&m<=12&&n>=1&&n<=30?{y,m,n}:null;
 }
 function hijriDate(iso){
  return hijriParts(iso)&&hijriNamed?hijriNamed.format(new Date(iso+'T12:00:00Z')):'—';
 }
 function hijriFileDate(iso){
  const p=hijriParts(iso);return p?hijriDigits(p.y+'-'+String(p.m).padStart(2,'0')+'-'+String(p.n).padStart(2,'0'))+'هـ':'تاريخ';
 }
 function saudiCivilISO(d){
  const p=Object.fromEntries(saudiCivilFields.formatToParts(d).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day;
 }
 function hijriStamp(value){
  const d=new Date(value||NaN);
  if(!Number.isFinite(+d))return '—';
  const date=hijriDate(saudiCivilISO(d));
  return date==='—'?date:date+'، '+hijriClock.format(d);
 }
 function hijriMonthRange(iso){
  const p=hijriParts(iso);if(!p)return [iso,iso];
  const start=dateAdd(iso,1-p.n);
  for(const step of [29,30]){const q=hijriParts(dateAdd(start,step));if(!q||q.m!==p.m)return [start,dateAdd(start,step-1)];}
  return [iso,iso];
 }
 function hijriMonthAnchor(y,m,seed){
  const p=hijriParts(seed);if(!p||y<hijriFirstYear||y>hijriLastYear||m<1||m>12)return null;
  let iso=dateAdd(seed,Math.round((y-p.y)*354.367+(m-p.m)*29.531)-p.n+1);
  // The estimate can fall just beyond the supported range near its endpoints.
  for(let tries=0;tries<110;tries++){
   const q=hijriParts(iso);
   if(!q){iso=dateAdd(iso,y===hijriFirstYear?1:y===hijriLastYear?-1:0);if(y!==hijriFirstYear&&y!==hijriLastYear)return null;continue;}
   const delta=(y-q.y)*12+m-q.m;
   if(!delta)return dateAdd(iso,1-q.n);
   iso=dateAdd(iso,delta>0?1:-1);
  }
  return null;
 }
 const hijriReportRows=rows=>rows.map(([d,...m])=>[hijriDate(d),...m]);
 const hijriAllowedDate=(input,d)=>(!input.min||d>=input.min)&&(!input.max||d<=input.max);
 function showHijriPicker(input,trigger){
  const today=saudiDate(),seed=hijriParts(input.value)?input.value:today;
  if(!hijriParts(seed)||!hijriMonthFormat){toast('تقويم أم القرى غير متاح في هذا المتصفح أو لهذا التاريخ.');return;}
  let current=hijriMonthRange(seed)[0];
  const dlg=document.createElement('dialog');dlg.className='hijri-dialog';dlg.dir='rtl';dlg.setAttribute('aria-labelledby','hijri-title');
  document.body.append(dlg);
  dlg.addEventListener('close',()=>{dlg.remove();if(trigger.isConnected)trigger.focus();},{once:true});
  function monthLabel(y,m){const anchor=hijriMonthAnchor(y,m,current);return anchor?hijriMonthFormat.format(new Date(anchor+'T12:00:00Z')):hijriDigits(m);}
  function show(){
   const p=hijriParts(current),[first,last]=hijriMonthRange(current);
   const days=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'],short=['أحد','اثن','ثلا','أرب','خمي','جمع','سبت'];
   const button=(slug,label,aria,disabled)=>'<button type="button" data-hijri="'+slug+'" aria-label="'+aria+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
   let grid=days.map((d,i)=>'<span class="hijri-weekday" aria-label="'+d+'">'+short[i]+'</span>').join('');
   grid+='<span aria-hidden="true"></span>'.repeat(dayIndex(first));
   for(let d=first,n=1;d<=last&&n<=30;d=dateAdd(d,1),n++){
    grid+='<button type="button" data-hijri="'+d+'" aria-label="'+days[dayIndex(d)]+'، '+hijriDate(d)+'" '+(d===input.value?'aria-pressed="true" ':'')+(d===today?'aria-current="date" ':'')+(hijriAllowedDate(input,d)?'':'disabled')+'>'+hijriDigits(n)+'</button>';
   }
   dlg.innerHTML='<div class="hijri-head"><h2 id="hijri-title">اختر التاريخ الهجري</h2><span class="muted">تقويم أم القرى</span></div>'+
    '<div class="hijri-nav">'+button('prev','›','الشهر السابق',p.y===hijriFirstYear&&p.m===1)+'<label><span>الشهر</span><select data-hijri-month>'+Array.from({length:12},(_,i)=>'<option value="'+(i+1)+'" '+(i+1===p.m?'selected':'')+'>'+monthLabel(p.y,i+1)+'</option>').join('')+'</select></label>'+
    '<label><span>السنة</span><select data-hijri-year>'+Array.from({length:hijriLastYear-hijriFirstYear+1},(_,i)=>i+hijriFirstYear).map(y=>'<option value="'+y+'" '+(y===p.y?'selected':'')+'>'+hijriDigits(y)+'</option>').join('')+'</select></label>'+button('next','‹','الشهر التالي',p.y===hijriLastYear&&p.m===12)+'</div>'+
    '<div class="hijri-grid">'+grid+'</div><div class="hijri-actions">'+button('today','اليوم','اختيار تاريخ اليوم',!hijriAllowedDate(input,today))+button('close','إغلاق','إغلاق التقويم',false)+'</div>';
  }
  function choose(d){
   if(!hijriParts(d)||!hijriAllowedDate(input,d)||!input.isConnected)return;
   const changed=input.value!==d;
   input.value=d;trigger.textContent=hijriDate(d);dlg.close();
   if(changed){input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}
  }
  dlg.addEventListener('click',e=>{
   const b=e.target.closest('button[data-hijri]');if(!b)return;
   const v=b.dataset.hijri;
   if(v==='close')return dlg.close();
   if(v==='today')return choose(today);
   if(v!=='prev'&&v!=='next')return choose(v);
   const [start,end]=hijriMonthRange(current),candidate=hijriParts(dateAdd(v==='prev'?start:end,v==='prev'?-1:1));
   if(candidate){current=hijriMonthAnchor(candidate.y,candidate.m,current)||current;show();(dlg.querySelector('[data-hijri="'+v+'"]:not(:disabled)')||dlg.querySelector('[data-hijri-month]')).focus();}
  });
  dlg.addEventListener('change',e=>{
   if(!e.target.matches('[data-hijri-month],[data-hijri-year]'))return;
   current=hijriMonthAnchor(Number(dlg.querySelector('[data-hijri-year]').value),Number(dlg.querySelector('[data-hijri-month]').value),current)||current;
   const marker=e.target.hasAttribute('data-hijri-month')?'[data-hijri-month]':'[data-hijri-year]';show();dlg.querySelector(marker).focus();
  });
  show();dlg.showModal();
  (dlg.querySelector('[aria-pressed="true"]:not(:disabled)')||dlg.querySelector('[aria-current="date"]:not(:disabled)')||dlg.querySelector('[data-hijri-month]')).focus();
 }
 function addHijriInputs(node){
  if(node.nodeType!==1)return;
  const candidates=node.matches('input[type=date]')?[node]:node.querySelectorAll('input[type=date]');
  for(const input of candidates){
   if(input.dataset.hijriReady||!input.isConnected)continue;
   input.dataset.hijriReady='1';input.hidden=true;input.tabIndex=-1;input.setAttribute('aria-hidden','true');
   const label=input.labels?.[0]||input.previousElementSibling?.closest('label');
   const name=label?.textContent?.trim()||'تاريخ الغياب والانتظار';
   const badge=document.createElement(input.readOnly?'span':'button');
   badge.className='hijri-trigger';badge.id=input.id?input.id+'-hijri':'absence-date-hijri';
   if(label){
    label.htmlFor=badge.id;
    if(input.readOnly){label.id=badge.id+'-label';badge.setAttribute('aria-labelledby',label.id);}
   }
   if(!input.readOnly){
    badge.type='button';badge.setAttribute('aria-haspopup','dialog');badge.disabled=input.disabled;
    badge.addEventListener('click',()=>showHijriPicker(input,badge));
   }
   const refresh=()=>{const v=input.value?hijriDate(input.value):'اختر تاريخًا هجريًا';badge.textContent=v;
    if(!input.readOnly)badge.setAttribute('aria-label',name+' · '+v);
   };
   refresh();input.addEventListener('change',refresh);input.after(badge);
  }
 }
 new MutationObserver(changes=>{for(const c of changes)for(const n of c.addedNodes)addHijriInputs(n);}).observe(document.body,{subtree:true,childList:true});
 addHijriInputs(document.body);
 `;
 const css=`
 input[type=date][data-hijri-ready]{display:none!important}
 .hijri-trigger{padding:.65em .85em;min-height:42px;border:1px solid var(--line);border-radius:10px;background:var(--paper);color:var(--ink);font:inherit;display:inline-flex;align-items:center;gap:.5em;text-align:right;white-space:normal}
 button.hijri-trigger::after{content:'▾';margin-inline-start:auto}.toolbar .hijri-trigger{min-width:min(190px,100%)}
 .hijri-dialog{color:var(--ink);background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:16px;width:min(420px,calc(100% - 22px));max-height:88dvh;max-height:min(88vh,88dvh);box-shadow:0 12px 36px #0005;overflow:auto}
 .hijri-dialog::backdrop{background:#17261ca3}.hijri-head h2{margin:0}.hijri-head{margin-bottom:10px}
 .hijri-nav{display:grid;grid-template-columns:40px minmax(105px,1.6fr) minmax(67px,1fr) 40px;align-items:end;gap:4px}
 .hijri-nav label{min-width:0}.hijri-nav label span{display:block;font-size:.8em;color:var(--muted)}.hijri-nav select{width:100%;min-width:0;padding:.4em;min-height:42px}
 .hijri-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;margin:10px 0}
 .hijri-grid button,.hijri-nav button,.hijri-actions button{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:7px;min-height:40px;padding:0 3px}
 .hijri-grid button[aria-current=date]{border-color:var(--accent)}.hijri-grid button[aria-pressed=true]{background:var(--brand);color:#fff}
 .hijri-grid button:disabled,.hijri-nav button:disabled,.hijri-actions button:disabled{opacity:.42}
 .hijri-weekday{display:block;text-align:center;font-size:.74em;color:var(--muted)}.hijri-actions{display:flex;gap:8px;justify-content:end}.hijri-actions button{padding:0 12px}
 `;
 // Install the presentation helpers before either version initializes its existing scripts.
 replace("'use strict';","'use strict';\n"+js);
 replace('</style>','</style><style>'+css+'</style>');
 replace(String.raw`absenceDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());if(!/^\d{4}-\d{2}-\d{2}$/.test(absenceDate))absenceDate=new Date().toISOString().slice(0,10);`,"absenceDate=saudiDate();");
 replace("function saudiDate(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}","function saudiDate(){return saudiCivilISO(new Date())}");

 replace('esc(b.start)}</td><td>${esc(b.end)','esc(hijriDate(b.start))}</td><td>${esc(hijriDate(b.end))');
 replace('esc(data.previousTimetable.savedAt||\'\')','esc(hijriStamp(data.previousTimetable.savedAt))');
 replace("new Date(h.time).toLocaleString('ar-SA')","hijriStamp(h.time)",true);
 replace("new Date(x.saved_at).toLocaleString('ar-SA')","hijriStamp(x.saved_at)");
 replace("new Date(x.at).toLocaleString('ar-SA')","hijriStamp(x.at)");
 replace('التاريخ: ${absenceDate}','التاريخ: ${hijriDate(absenceDate)}');
 replace('الأسبوع ${w[0]} — ${w[1]} · السنة ${s.start} — ${s.end}','الأسبوع ${hijriDate(w[0])} — ${hijriDate(w[1])} · السنة ${hijriDate(s.start)} — ${hijriDate(s.end)}');
 replace("'إحصاء الانتظار '+absenceDate+'.csv'","'إحصاء الانتظار '+hijriFileDate(absenceDate)+'.csv'");
 replace("n.yearDone,...w,s.start,s.end","n.yearDone,...w.map(hijriDate),hijriDate(s.start),hijriDate(s.end)");
 replace('التاريخ: ${esc(absenceDate)}','التاريخ: ${esc(hijriDate(absenceDate))}');
 replace("'التاريخ: '+absenceDate","'التاريخ: '+hijriDate(absenceDate)",true);
 replace("'انتظار-'+absenceDate+'.pdf'","'انتظار-'+hijriFileDate(absenceDate)+'.pdf'",true);
 replace("subtitle:absenceDate+' · '","subtitle:hijriDate(absenceDate)+' · '");
 replace("+' في '+x.date","+' في '+hijriDate(x.date)");
 replace("esc(x.date)+(x.delay","esc(hijriDate(x.date))+(x.delay");
 replace("+' المرصودة بتاريخ '+x.date","+' المرصودة بتاريخ '+hijriDate(x.date)");
 replace("'طلب-إفادة-'+x.date+'.pdf'","'طلب-إفادة-'+hijriFileDate(x.date)+'.pdf'");
 replace("const begin=absenceDate.slice(0,7)+'-01',end=dateAdd(dateAdd(begin,32).slice(0,7)+'-01',-1);","const [begin,end]=hijriMonthRange(absenceDate);");
 replace("[...report.rows,['الإجمالي'","[...hijriReportRows(report.rows),['الإجمالي'");
 replace("title:'تقرير إقفال الانتظار',subtitle:'الفترة: '+start+' إلى '+end","title:'تقرير إقفال الانتظار',subtitle:'الفترة: '+hijriDate(start)+' إلى '+hijriDate(end)",true);
 replace("rows:[...rows,['الإجمالي'","rows:[...hijriReportRows(rows),['الإجمالي'",true);
 replace("'تقرير-الانتظار-'+start+'-'+end","'تقرير-الانتظار-'+hijriFileDate(start)+'-'+hijriFileDate(end)",true);
 replace("['تقرير إقفال الانتظار',start,end],closeoutHeaders,...rows","['تقرير إقفال الانتظار',hijriDate(start),hijriDate(end)],closeoutHeaders,...hijriReportRows(rows)");
 replace("+saudiDate()+'-'+time"," +hijriFileDate(saudiDate())+'-'+time",true);
 return html;
}
