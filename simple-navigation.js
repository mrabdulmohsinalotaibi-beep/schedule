function simpleNavigation(){
 const compact=()=>matchMedia('(max-width:1024px),(max-width:1200px) and (any-pointer:coarse)').matches;
 const schedulePages=['master','teacher','classes'];
 const reportPages=['reports','scheduleReports'];
 const titles={scheduleReports:'التقارير',scheduleAdmin:'الإدارة'};
 let period='day';
 const validDay=()=>dayIndex(saudiDate());
 const operational=()=>data.teachers.some(t=>t.slots.some(s=>isClass(s.value)));
 const button=(label,run,style='')=>'<button type="button" class="'+style+'" onclick="'+run+'">'+label+'</button>';
 const panel=(title,body)=>'<section class="panel ath-simple-panel"><h2>'+title+'</h2>'+body+'</section>';
 const group=(entries)=>'<div class="ath-simple-actions">'+entries.map(([l,f])=>button(l,f)).join('')+'</div>';
 const tag=(key,label,run,active)=>'<button type="button" data-ath-simple="'+key+'" '+(active?'class="active" aria-current="page"':'')+' onclick="'+run+'">'+uiIcon(key)+'<span>'+label+'</span></button>';
 function nav(){
  const active=page==='dashboard'||page==='absence'?'dashboard':schedulePages.includes(page)?'master':reportPages.includes(page)?'reports':'settings';
  return [['dashboard','اليوم',"go('dashboard')"],['master','الجدول',"athSimpleSchedule('master','day')"],['reports','التقارير',"go('scheduleReports')"],['settings','الإدارة',"go('scheduleAdmin')"]].map(([k,l,f])=>tag(k,l,f,active===k)).join('');
 }
 window.athSimpleSchedule=(view,range)=>{
  if(!schedulePages.includes(view))return;
  period=range==='week'?'week':'day';
  if(view==='master'&&typeof athPocketSchedule==='function'){
   if(period==='day'){athPocketSchedule();return;}
   athPocketWeek();return;
  }
  go(view,period==='day'?String(validDay()):'all');
 };
 window.athSimpleWait=()=>{if(typeof athPocketWait==='function')athPocketWait('open');else{absenceDate=saudiDate();go('absence');}};
 window.athSimpleAbsence=()=>{absenceDate=saudiDate();if(typeof athDutyAbsence==='function')athDutyAbsence(false);else addAbsence();};
 window.athSimpleReport=()=>{
  const kind=$('#athSimpleReportKind')?.value,range=$('#athSimpleReportRange')?.value;
  if(typeof athReport==='function'&&['exceptions','regular'].includes(kind)&&['day','week','month'].includes(range))athReport(kind,range);
 };
 function reportsHub(){
  const attendance=typeof athReport==='function'?panel('الحضور والانتظام','<div class="ath-simple-fields"><label>نوع التقرير <select id="athSimpleReportKind"><option value="exceptions">الغياب والتأخر وعدم الدخول</option><option value="regular">الانتظام</option></select></label><label>الفترة <select id="athSimpleReportRange"><option value="day">يومي</option><option value="week" selected>أسبوعي</option><option value="month">شهري</option></select></label>'+button('عرض التقرير','athSimpleReport()','primary')+'</div>'):panel('رصد الحصص','<p>راجع الرصد وطباعة المتابعة من أدوات اليوم.</p>'+group([['مراجعة الرصد',typeof monitorToday==='function'?'monitorToday()':'athSimpleWait()']]));
  return '<div class="ath-simple">'+attendance+panel('الانتظار والأنصبة',group([['تقرير الانتظار حسب الفترة','openCloseout()'],['أنصبة المعلمين',"go('reports')"]]))+'</div>';
 }
 function adminHub(){
  return '<div class="ath-simple">'+
    panel('الجداول',group([['إدارة الجداول والاستيراد والأرشيف','openSchedulePortfolio()'],['إنشاء جدول آلي',"go('generator')"],['المراجعة والتعارضات',"go('review')"]]))+
    panel('بيانات المدرسة',group([['المعلمون والأنصبة',"go('teachers')"],['المراحل والفصول والمواد',"go('catalog')"],...(typeof openDeputyAccounts==='function'?[['صلاحيات فريق المدرسة','openDeputyAccounts()']]:[]),['الإعدادات والنسخ الاحتياطي',"go('settings')"]]))+
    '<p><a href="/cdn-cgi/access/logout">تسجيل الخروج</a></p></div>';
 }
 function selector(){
  const views=[['master','عام'],['teacher','معلم'],['classes','فصل']];
  const switcher=(v,r,l,active)=>'<button type="button" aria-pressed="'+active+'" onclick="athSimpleSchedule(\''+v+'\',\''+r+'\')">'+l+'</button>';
  const range=page==='master'&&typeof athPocket!=='undefined'?(athPocket.wantsWeek()?'week':'day'):dayFilter==='all'?'week':period;
  return '<section class="panel ath-simple-schedule" aria-label="اختيار عرض الجدول"><div class="ath-simple-switch">'+views.map(([v,l])=>switcher(v,range,l,page===v)).join('')+'</div><div class="ath-simple-switch">'+
    switcher(page,'day','اليوم',range==='day')+switcher(page,'week','الأسبوع',range==='week')+(page==='master'?button('طباعة','openSchedulePrint()'):'')+'</div></section>';
 }
 function setup(){
  return '<div class="ath-simple">'+panel('جهّز جدول المدرسة','<p>ما فيه حصص محفوظة لهذا الجدول. تقدر تنشئ جدولًا أو تستورد ملفًا.</p>'+group([['أنشئ جدولًا',"go('generator')"],['استورد جدولًا','openSchedulePortfolio()']]))+'</div>';
 }
 function todayTools(){
  const count=data.absences.filter(a=>a.date===saudiDate()).length;
  return '<section class="panel ath-simple-today"><div class="ath-simple-actions">'+
    button('تسجيل غياب','athSimpleAbsence()','primary')+button('الانتظار','athSimpleWait()')+button('رصد الحصص',"athSimpleSchedule('master','day')")+
    (typeof athCloseoutHub==='function'?button('إقفال اليوم','athCloseoutHub()'):(typeof monitorToday==='function'?button('مراجعة الرصد','monitorToday()'):''))+
    '</div><p class="small muted">الغياب المسجل اليوم: '+count+'</p></section>';
 }
 function view(fallback){
  if(page==='scheduleAdmin')return adminHub();
  if(page==='scheduleReports')return reportsHub();
  if(!compact())return fallback();
  if(page==='dashboard'){
   if(!operational())return setup();
   // The local Today screen already keeps its core live-lesson cards; the legacy
   // workspace can show its existing daily summary without the service directory.
   return typeof athPocket==='undefined'?todayTools()+panel('ملخص اليوم',fallback()):fallback();
  }
  if(schedulePages.includes(page)){
   if(dayFilter!=='all'&&(Number(dayFilter)<0||Number(dayFilter)>4))return selector()+panel('لا توجد حصص اليوم','<p>لعرض الجدول الكامل اختر «الأسبوع».</p>');
   const grades=page==='master'&&typeof athPocket!=='undefined'&&!athPocket.wantsWeek()?stageLegend(masterStageRows([])):'';
   return selector()+grades+fallback();
  }
  return fallback();
 }
 return {nav,compact,view,titles,todayTools,dayVisible:i=>!compact()||dayFilter==='all'||Number(dayFilter)===i};
}
const simpleCss=`
@media(max-width:1024px),(max-width:1200px) and (any-pointer:coarse){
 body{padding-bottom:calc(75px + env(safe-area-inset-bottom,0px))}
 #nav{display:none}.mobile-nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));position:fixed;inset:auto 0 0;z-index:40;background:#fff;padding:5px 6px calc(5px + env(safe-area-inset-bottom,0px));border-top:1px solid #d2ded4}
 .main .services-panel{display:none}.ath-simple-today{margin-bottom:12px}
 .ath-simple-actions{display:flex;gap:8px;flex-wrap:wrap}.ath-simple-actions button{white-space:normal}
}
.ath-simple{display:grid;gap:12px}.ath-simple-panel{min-width:0}
.ath-simple-fields{display:flex;align-items:end;gap:8px;flex-wrap:wrap}.ath-simple-fields label{display:grid;gap:4px}
.ath-simple-actions,.ath-simple-switch{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ath-simple-switch+ .ath-simple-switch{margin-top:8px}.ath-simple-schedule{margin-bottom:12px}
.ath-simple-switch button[aria-pressed=true]{background:#264b37;color:white}
.master-grade-filter{border-radius:100px!important;white-space:normal;min-height:39px;padding-inline:12px}.master-grade-filter[aria-pressed=true]{outline:2px solid #244635;outline-offset:2px;font-weight:750}.master-grade-filter[data-master-grade="-1"]{background:#f1f5ed}.master-grade-filter:focus-visible{outline:3px solid #8b6b1e;outline-offset:2px}
.ath-simple button,.ath-simple-today button,.ath-simple-switch button{min-height:44px}
@media print{.ath-simple-schedule,.ath-simple-today{display:none!important}}
`;
export function enhanceSimpleNavigation(html){
 const put=(a,b)=>{if(!html.includes(a))throw Error('Missing simplified navigation anchor: '+a);html=html.replace(a,()=>b);};
 put('function render(focus=false){','const athSimple=('+simpleNavigation.toString()+')();\nfunction render(focus=false){');
 put('function mobileNavigation(){','function mobileNavigation(){if(athSimple.compact())return athSimple.nav();');
 put("pages.find(x=>x[0]===page)[2]","(athSimple.titles[page]||pages.find(x=>x[0]===page)?.[2]||'جدول الذات')");
 const ve=/\(\{dashboard,master,[^}\r\n]+\}\[page\]\)\(\)/;
 const original=html.match(ve)?.[0];if(!original)throw Error('Missing schedule view map');
 put(original,'athSimple.view(()=>'+original+')');
 for(const n of ['teacher','classes']){
  const start=html.indexOf('function '+n+'(){'),i=html.indexOf('data.days.map((d,j)=>',start);
  if(start<0||i<start||i-start>14000)throw Error('Missing school day list: '+n);
  html=html.slice(0,i)+html.slice(i).replace('data.days.map((d,j)=>','data.days.map((d,j)=>!athSimple.dayVisible(j)?\'\':');
 }
 const masterStart=html.indexOf('function master(){'),masterEnd=html.indexOf('function teacher(){',masterStart);
 if(masterStart<0||masterEnd<0)throw Error('Missing overall schedule view');
 let master=html.slice(masterStart,masterEnd);
 for(const control of ["btn('إنشاء جدول آلي',\"go('generator')\",'primary')","btn('طباعة / PDF','openSchedulePrint()')"]){
  const token='${'+control+'}';
  if(master.includes(token))master=master.replace(token,()=>"${athSimple.compact()?'':"+control+'}');
 }
 master=master.replace("${athPocket.isCompact()?athPocket.backWeek():''}",'');
 html=html.slice(0,masterStart)+master+html.slice(masterEnd);
 html=html.replace('<button type="button" onclick="athPocketWeek()">عرض الأسبوع</button>','');
 const desktopToday="return '<div class=\"athp\">'+main+warning+shortcuts+'</div>';";
 if(html.includes(desktopToday))put(desktopToday,desktopToday.replace('warning+shortcuts','warning+athSimple.todayTools()'));
 put('</head>','<style>'+simpleCss+'</style></head>');
 return html;
}
