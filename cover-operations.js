import {attendanceLetterAssets} from './attendance-letter-assets.js';
// Shared by the legacy and device-local timetable. None of these views upload data.
function clientOperations(){
 function attendanceRecords(){return Object.values(data.attendanceIncidents||{}).filter(x=>x&&typeof x==='object'&&typeof x.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x.id))}
 function teacherReturnPlan(a,first){
  const periods=absencePeriods(a);
  if(!Number.isInteger(first)||first<0||first>=7||!periods.length)return null;
  const own=data.covers.filter(c=>c.date===a.date&&c.t===a.t);
  return {missed:periods.filter(p=>p<first),earlier:own.filter(c=>c.p<first&&!c.completed).sort((x,y)=>x.p-y.p),
   canceled:own.filter(c=>c.p>=first&&!c.completed).sort((x,y)=>x.p-y.p),blocked:own.filter(c=>c.p>=first&&c.completed)};
 }
 function openTeacherReturn(aid){
  const a=data.absences.find(x=>x.id===aid&&x.date===absenceDate&&!x.returned);
  if(!a||a.date>saudiDate()||!absencePeriods(a).length)return toast('سجل الغياب غير متاح لتسجيل العودة.');
  if(conflict||(typeof writableHere==='function'&&!writableHere()))return toast('تعذّر التعديل قبل تأمين الحفظ.');
  const date=a.date,tid=a.t;
  const choices=Array.from({length:7},(_,p)=>[String(p),'الحصة '+(p+1)+' · '+periodTime(p)]);
  const fingerprint=()=>JSON.stringify([data.absences.find(x=>x.id===aid),data.covers.filter(c=>c.date===date&&c.t===tid)]);
  const before=fingerprint();
  const renderReturn=()=>{
   const raw=$('#teacherReturnPeriod').value,first=raw===''?-1:Number(raw), plan=teacherReturnPlan(a,first);
   const display=$('#teacherReturnPreview');
   if(!plan){display.innerHTML='';return;}
   const missed=plan.missed.length?plan.missed.map(p=>p+1).join('، '):'لا توجد';
   if(plan.blocked.length){
    display.innerHTML='<p class="notice">في الحصة '+esc(plan.blocked.map(c=>c.p+1).join('، '))+' انتظار مؤكّد التنفيذ. اختر أول حصة استلمها المعلم فعلًا؛ لن يُلغى أي تنفيذ مؤكّد.</p>';
    return;
   }
   display.innerHTML='<p>الغياب يبقى في الحصص: <strong>'+esc(missed)+'</strong><br>الانتظار الذي سيُلغى بسبب عودة المعلم: <strong>'+esc(plan.canceled.length)+'</strong>.</p>'+
    (plan.earlier.length?'<p class="small">حدّد ما نُفّذ فعليًا من الإسنادات السابقة غير المؤكدة:</p>'+plan.earlier.map((c,i)=>'<div class="field"><label for="returnOutcome'+i+'">الحصة '+(c.p+1)+' · '+esc(getT(c.sub)?.name||c.subName||'البديل')+'</label><select id="returnOutcome'+i+'">'+options([['','اختر الحالة'],['done','نفّذ الانتظار'],['not-done','لم ينفّذ الانتظار']],'')+'</select></div>').join(''):'');
  };
  openModal('تسجيل حضور المعلم أثناء الدوام','<p><strong>'+esc(getT(tid)?.name||'المعلم')+'</strong></p>'+
   '<div class="field"><label for="teacherReturnPeriod">أول حصة يستلمها المعلم بعد حضوره</label><select id="teacherReturnPeriod">'+options([['','اختر الحصة'],...choices],'')+'</select></div>'+
   '<p class="small muted">الانتظار المؤكّد يبقى محسوبًا. الإسنادات التي لم تُنفّذ لا تُحسب على المعلمين.</p><div id="teacherReturnPreview" aria-live="polite"></div>',()=>{
    if(conflict||(typeof writableHere==='function'&&!writableHere())||date!==absenceDate||before!==fingerprint())throw Error('تغيّر السجل؛ أعد فتح تسجيل الحضور.');
    const raw=$('#teacherReturnPeriod').value,first=raw===''?-1:Number(raw),plan=teacherReturnPlan(a,first);
    if(!plan)throw Error('اختر أول حصة استلمها المعلم بعد حضوره.');
    if(plan.blocked.length)throw Error('لا يمكن إلغاء انتظار مؤكّد التنفيذ.');
    const results=plan.earlier.map((c,i)=>[c,$('#returnOutcome'+i).value]);
    if(results.some(([,v])=>v!=='done'&&v!=='not-done'))throw Error('حدّد ما نُفّذ من حصص الانتظار السابقة.');
    const canceled=[...plan.canceled.map(c=>[c,'return']),...results.filter(([,v])=>v==='not-done')];
    const ids=new Set(canceled.map(([c])=>c.id)),stamp=new Date().toISOString();
    const summary=canceled.map(([c,why])=>({p:c.p,subName:getT(c.sub)?.name||c.subName||'—',classCode:c.classCode||a.lessonSnapshot?.[c.p]?.value||'',why}));
    commit('تسجيل حضور المعلم أثناء الدوام',()=>{
     a.periods=plan.missed;
     a.returned={from:first,at:stamp,canceled:summary};
     results.filter(([,v])=>v==='done').forEach(([c])=>{c.completed=true;c.completedAt=stamp;});
     data.covers=data.covers.filter(c=>!ids.has(c.id));
    });
    return true;
   });
  $('#teacherReturnPeriod').addEventListener('change',renderReturn);
 }
 function teacherReturnRows(date=absenceDate){
  return data.absences.filter(a=>a.date===date&&Number.isInteger(a.returned?.from)&&a.returned.from>=0&&a.returned.from<7);
 }
 function teacherReturnJournal(date=absenceDate){
  const rows=teacherReturnRows(date);
  if(!rows.length)return '';
  return '<section class="panel"><h2>الحضور أثناء الدوام</h2>'+
   table(['المعلم','استلم من','الغياب المسجّل','إسنادات لم تُحتسب'],rows.map(a=>'<tr><td>'+esc(getT(a.t)?.name||'معلم سابق')+'</td><td>الحصة '+(a.returned.from+1)+'</td><td>'+esc(absencePeriods(a).map(p=>p+1).join('، ')||'لا يوجد')+'</td><td>'+
    (Array.isArray(a.returned.canceled)?a.returned.canceled.map(c=>'<div>الحصة '+esc(Number(c.p)+1)+' · '+esc(c.subName)+' · '+(c.why==='return'?'أُلغي لحضور المعلم':'لم يُنفّذ')+'</div>').join(''):'')+'</td></tr>').join(''))+'</section>';
 }
 function incidentType(x){return x.kind==='delay'?'التأخر عن الحصة':x.kind==='withdrawal'?'عدم تنفيذ الانتظار':x.kind==='absence'?'الغياب عن الدوام':'عدم دخول الحصة'}
 function withdrawnThisPeriod(tid,date,p){return attendanceRecords().some(x=>x.kind==='withdrawal'&&x.tid===tid&&x.date===date&&x.p===p)}
 function priorWithdrawal(task,date){return attendanceRecords().some(x=>x.kind==='withdrawal'&&x.absent===task.tid&&x.date===date&&x.p===task.p)}
 function attendanceMinutes(){const t=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());return t.split(':').reduce((h,m)=>h*60+Number(m),0)}
 function periodStartMinutes(p){return periodTime(p).split(':').reduce((h,m)=>h*60+Number(m),0)}
 function openPeriodForReplacement(date,p){return date===saudiDate()&&attendanceMinutes()<periodStartMinutes(p)+Number(data.settings.duration||45)}
 function recordAttendance(tid,index,cid,aid){
  if(conflict||(typeof writableHere==='function'&&!writableHere()))return toast('تعذّر الرصد قبل تأمين الحفظ.');
  const cover=cid?data.covers.find(c=>c.id===cid):null,a=aid?data.absences.find(x=>x.id===aid):null;
  if(cid&&!cover||aid&&(!a||a.returned)||cover?.completed)return toast('السجل غير متاح، أو أن التنفيذ مؤكّد. ألغِ تأكيد التنفيذ أولًا إذا كان خاطئًا.');
  const teacher=getT(cover?.sub||a?.t||tid),slot=cover||a?null:teacher?.slots[index];
  if(!teacher||(!cover&&!a&&(!slot||!isClass(slot.value)||slot.note)))return toast('لا توجد حصة أصلية مؤكدة. تحقّق من الإسناد أولًا.');
  const p=cover?.p??(a?null:index%7), day=slot?Math.floor(index/7):null;
  const selectedDate=cover?.date||a?.date||(dayIndex(saudiDate())===day?saudiDate():'');
  if(cover&&!coverTasks(cover.date).find(x=>x.tid===cover.t&&x.p===p&&x.cover?.id===cid))return toast('الحصة غير متاحة لإعادة الإسناد.');
  const what=cover?'رصد انسحاب من الانتظار':a?'توثيق غياب وطلب إفادة':'رصد تأخر أو عدم دخول الحصة';
  const coverageNote='<p class="notice">بعد الحفظ يُستبعد التكليف غير المنفذ من عداد المعلم، ويُبحث عن بديل لهذه الحصة فقط إذا لم ينته وقتها. لا يُرسل الخطاب أو الرسالة تلقائيًا.</p>';
  openModal(what,
   '<p><strong>'+esc(teacher.name)+'</strong>'+(p==null?'':' · الحصة '+(p+1)+' · '+esc(cover?.classCode||slot?.value||''))+'</p>'+
   (slot?'<div class="two"><div class="field"><label for="incidentKind">نوع الواقعة</label><select id="incidentKind" onchange="document.querySelector(\'#incidentDelayField\').hidden=this.value!==\'delay\'"><option value="delay">تأخر عن الحصة</option><option value="no-entry">لم يدخل الحصة</option></select></div><div class="field" id="incidentDelayField"><label for="incidentDelay">دقائق التأخر</label><input id="incidentDelay" type="number" min="1" max="'+Number(data.settings.duration||45)+'" inputmode="numeric"></div></div>':'')+
   '<div class="field"><label for="incidentDate">تاريخ الواقعة'+(slot?' · '+esc(data.days[day]):'')+'</label><input id="incidentDate" type="date" value="'+esc(selectedDate)+'" max="'+saudiDate()+'" '+(slot?'':'readonly')+'></div>'+
   '<div class="field"><label for="incidentDetails">ملاحظة التوثيق (اختياري)</label><textarea id="incidentDetails" rows="2" maxlength="280" placeholder="اكتب الوقائع فقط"></textarea></div>'+
   (cover?coverageNote:'')+
   '<label><input id="incidentVerified" type="checkbox" class="check"> '+(cover?'تحققت من التكليف والإبلاغ، والحصة لم تُنفذ من المعلم':a?'تحققت من سجل الدوام والإجازات أو الاستئذان':'تحققت من الجدول الفعلي ووقت الدخول')+'</label>',()=>{
    if(conflict||(typeof writableHere==='function'&&!writableHere()))throw Error('تعذّر الحفظ قبل تأمين البيانات.');
    const d=$('#incidentDate').value,kind=cover?'withdrawal':a?'absence':$('#incidentKind').value;
    if(!$('#incidentVerified').checked)throw Error('أكّد التحقق قبل اعتماد الرصد.');
    if(!validCloseoutDate(d)||d>saudiDate()||(slot&&dayIndex(d)!==day))throw Error('اختر تاريخًا صحيحًا يطابق يوم الحصة ولا يقع في المستقبل.');
    const delay=kind==='delay'?Number($('#incidentDelay').value):null;
    if(kind==='delay'&&(!Number.isInteger(delay)||delay<1||delay>Number(data.settings.duration||45)))throw Error('أدخل عدد دقائق صحيحًا ضمن مدة الحصة.');
    if(p!==null&&d===saudiDate()&&attendanceMinutes()<periodStartMinutes(p)+(delay||0))throw Error('لم يحن الوقت المسجل للواقعة بعد.');
    if(cover&&!data.covers.some(c=>c.id===cid&&!c.completed&&c.sub===teacher.id&&c.date===d&&c.t===cover.t&&c.p===p))throw Error('تغيّر الإسناد؛ افتح الحصة مجددًا.');
    if(a&&!data.absences.some(x=>x.id===aid&&x.t===teacher.id&&x.date===d))throw Error('تغيّر سجل الغياب.');
    if(slot&&(getT(teacher.id)?.slots[index]?.value!==slot.value||getT(teacher.id)?.slots[index]?.note))throw Error('تغيّرت الحصة؛ افتحها مجددًا.');
    const same=attendanceRecords().find(x=>x.date===d&&(cover?x.cover===cid:a?x.absence===aid:x.tid===teacher.id&&x.p===p&&['delay','no-entry'].includes(x.kind)));
    if(same){openAttendanceLetter(same.id);return false;}
    if(attendanceRecords().length>=1500)throw Error('وصل سجل الوقائع إلى الحد الحالي؛ احتفظ بنسخة آمنة قبل بدء جدول مستقل جديد.');
    const incident={id:id(),kind,tid:teacher.id,name:teacher.name,date:d,p,delay,classCode:cover?.classCode||slot?.value||'',subject:cover?.subject||slot?.subject||'',details:$('#incidentDetails').value.trim(),at:new Date().toISOString()};
    if(cover){incident.cover=cid;incident.absent=cover.t;incident.replacement='';}
    if(a)incident.absence=aid;
    commit(cover?'رصد انسحاب من الانتظار وإلغاء احتسابه':'رصد واقعة وتهيئة طلب إفادة',()=>{
     data.attendanceIncidents={...(data.attendanceIncidents||{}),[incident.id]:incident};
     if(cover){
      const task=coverTasks(d).find(x=>x.tid===cover.t&&x.p===p&&x.cover?.id===cid);
      const pool=data.covers.filter(c=>c.id!==cid);
      data.covers=pool;
      if(task&&!task.note&&openPeriodForReplacement(d,p)){
       const best=coverCandidates(task.tid,p,d,pool)[0];
       if(best){data.covers.push(makeCover(task,best.t.id,d));incident.replacement=best.t.name;}
      }
     }
    });
    openAttendanceLetter(incident.id);return false;
   });
  $('#apply').textContent=cover?'حفظ الانسحاب وتجهيز الإفادة':'حفظ وتجهيز الإفادة';
 }
 function withdrawalCounts(date){
  const counts=new Map();for(const x of attendanceRecords())if(x.kind==='withdrawal'&&x.date===date)counts.set(x.tid,(counts.get(x.tid)||0)+1);
  return counts;
 }
 function attendanceJournal(date=absenceDate){
  const rows=attendanceRecords().filter(x=>x.date===date).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  const body=rows.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.kind==='withdrawal'?'حادثة انسحاب · غير محتسبة':incidentType(x))+'</td><td>'+esc(x.p==null?'الدوام':'الحصة '+(x.p+1)+(x.delay?' · '+x.delay+' د':''))+'</td><td>'+esc(x.kind==='withdrawal'?(x.replacement?'أُعيد الإسناد إلى '+x.replacement:'لم يُسند بديل عند الرصد'):'موثقة')+'</td><td>'+btn('فتح الإفادة','openAttendanceLetter('+JSON.stringify(x.id).replace(/"/g,"'")+')')+'</td></tr>').join('');
  return '<section class="panel" id="attendanceJournal"><h2>وقائع الحصص والانتظار</h2><p class="small muted">وقائع '+esc(attendanceDateLabel(date))+' · لا تُحسب واقعة الانسحاب حصة انتظار للمعلم.</p>'+table(['المعلم','الواقعة','الموضع','الإجراء التشغيلي','الإفادة'],body)+'</section>';
 }

 function attendanceDateLabel(iso){
  return typeof hijriDate==='function'?hijriDate(iso):'—';
 }
 function attendanceFileDate(iso){
  return typeof hijriFileDate==='function'?hijriFileDate(iso):'تاريخ';
 }
 function attendanceLetterSubject(x){
  return {delay:'التأخر عن دخول حصة دراسية','no-entry':'عدم دخول حصة دراسية',withdrawal:'عدم تنفيذ حصة انتظار',absence:'الغياب عن الدوام'}[x.kind]||'واقعة دوام مدرسي';
 }
 function educationLetterRegion(){
  if(typeof data.settings?.educationRegion==='string'&&data.settings.educationRegion.trim())return data.settings.educationRegion.trim().slice(0,80);
  const name=String(data.school||'').replace(/\s+/g,' ').trim();
  return /^(?:مدرسة )?(?:العلاء بن الحضرمي المتوسطة|متوسطة العلاء بن الحضرمي)(?: بمكة المكرمة)?$/.test(name)?'مكة المكرمة':'';
 }
 function attendanceLetterHeader(x){
  const region=educationLetterRegion();
  return {rows:['المملكة العربية السعودية','وزارة التعليم','الإدارة العامة للتعليم'+(region?(region.startsWith('المنطقة ')?' ب'+region:' بمنطقة '+region):''),data.school||'اسم المدرسة'],prefix:'نموذج إفادة عن',subject:attendanceLetterSubject(x),draft:'مسودة للمراجعة والاعتماد'};
 }
 function attendanceHeaderPreview(x){
  const h=attendanceLetterHeader(x);return '<div class="attendance-letter-head" dir="rtl" aria-label="ترويسة الخطاب">'+
   '<div class="attendance-letter-school">'+h.rows.map((v,i)=>i===3?'<strong>'+esc(v)+'</strong>':'<span>'+esc(v)+'</span>').join('')+'</div>'+
   '<img id="attendanceOfficialMark" src="'+attendanceLetterAssets.moe+'" alt="شعار وزارة التعليم" width="90" height="69">'+
   '<div class="attendance-letter-title"><strong>'+esc(h.prefix)+'</strong><strong>'+esc(h.subject)+'</strong><small>'+esc(h.draft)+'</small></div></div>'+
   (educationLetterRegion()?'':'<p class="small muted">لإضافة اسم المنطقة إلى الترويسة: الإعدادات ← منطقة إدارة التعليم.</p>');
 }
 function attendanceNotice(x){
  return 'السلام عليكم أ. '+x.name+'، نأمل مراجعة إدارة المدرسة للإفادة بشأن '+incidentType(x)+' في '+attendanceDateLabel(x.date)+(x.p==null?'':'، الحصة '+(x.p+1))+(x.delay?' (مدة التأخر '+x.delay+' دقيقة)':'')+'. شكرًا، إدارة '+data.school+'.';
 }
 function openAttendanceLetter(key){
  const x=attendanceRecords().find(k=>k.id===key);if(!x)return toast('الواقعة غير موجودة.');
  const phone=phoneNumber(getT(x.tid)?.phone);
  const encoded=JSON.stringify(key).replace(/"/g,"'");
  const result=x.kind==='withdrawal'?'<p class="notice">حادثة انسحاب محفوظة ولم تُحتسب حصة انتظار للمعلم. '+(x.replacement?'أُعيد إسناد الحصة إلى '+esc(x.replacement)+'.':'لم يُسند بديل عند الرصد؛ راجع قائمة الانتظار.')+'</p>':'';
  openModal('معاينة خطاب الإفادة',attendanceHeaderPreview(x)+'<p><strong>'+esc(x.name)+'</strong> · '+esc(attendanceDateLabel(x.date))+(x.delay?' · '+x.delay+' دقيقة':'')+'</p>'+result+
   '<p class="small muted">راجع الخطاب قبل اعتماده داخل المدرسة. مسودة الرسالة لا تُرسل تلقائيًا.</p>'+
   '<div class="field"><label for="attendanceSms">نص التنبيه</label><textarea id="attendanceSms" maxlength="500" rows="4">'+esc(attendanceNotice(x))+'</textarea></div>'+
   '<div class="actions">'+btn('تنزيل خطاب PDF','downloadAttendanceLetter('+encoded+')','primary')+btn('طباعة الخطاب','printAttendanceLetter('+encoded+')')+
   (phone?'<a id="attendanceSmsLink" class="button" href="sms:+'+phone+'" onclick="this.href=\'sms:+'+phone+'?body=\'+encodeURIComponent(document.querySelector(\'#attendanceSms\').value)">فتح الرسائل النصية</a>':'<span class="muted">لا يوجد رقم جوال صالح في ملف المعلم.</span>')+
   btn('نسخ نص التنبيه','copyAttendanceSms()')+'</div>',()=>true);
  $('#apply').textContent='إغلاق';$('#modal').addEventListener('close',clearSchedulePrint,{once:true});
 }
 async function copyAttendanceSms(){
  const field=$('#attendanceSms');if(!field)return;
  try{await navigator.clipboard.writeText(field.value);toast('تم نسخ نص التنبيه.');}catch{field.focus();field.select();toast('تم تحديد النص؛ انسخه من قائمة جهازك.');}
 }
 const aLetterFont='"ATHAT Letter Arabic", "Noto Naskh Arabic", Arial';
 async function prepareAttendanceLetter(){
  const logo=$('#attendanceOfficialMark');
  if(!logo)throw Error('أعد فتح معاينة الخطاب.');
  await Promise.all([logo.decode(),preparePrintLogo(),document.fonts.load('400 28px "ATHAT Letter Arabic"','وزارة التعليم'),document.fonts.load('700 30px "ATHAT Letter Arabic"','وزارة التعليم')]);
  if(!logo.isConnected||!logo.naturalWidth)throw Error('أعد فتح معاينة الخطاب.');
  return logo;
 }
 function paintAttendanceLetter(x,schoolMark){
  const W=1240,H=1754,cv=document.createElement('canvas');cv.width=W;cv.height=H;const ctx=cv.getContext('2d');if(!ctx)throw Error('تعذّر تجهيز الخطاب');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.direction='rtl';ctx.textAlign='right';
  const ink='#242724',muted='#536051',color='#718569',L=105,R=1135,BW=R-L,rh=attendanceLetterHeader(x);
  const font=(sz,b)=>{ctx.font=(b?'700 ':'400 ')+sz+'px '+aLetterFont;};
  const text=(v,y,sz=27,cl=ink,xpos=R,w=BW,align='right',bold=false)=>{
   ctx.textAlign=align;ctx.fillStyle=cl;font(sz,bold);ctx.fillText(String(v),xpos,y,w);
  };
  const lines=(v,max,sz,bold=false)=>{
   font(sz,bold);const out=[];let cur='';
   for(let token of String(v).trim().split(/\s+/)){
    const next=cur?cur+' '+token:token;
    if(cur&&ctx.measureText(next).width>max){out.push(cur);cur='';}
    if(ctx.measureText(token).width>max){
     let fragment='';
     for(const ch of token){if(fragment&&ctx.measureText(fragment+ch).width>max){out.push(fragment);fragment='';}fragment+=ch;}
     token=fragment;
    }
    if(token)cur+=(cur?' ':'')+token;
   }
   if(cur)out.push(cur);return out;
  };
  const wrap=(v,y,sz=27,leading=38)=>{for(const line of lines(v,BW-10,sz)){text(line,y,sz);y+=leading;}return y;};
  const cols=365;
  let hy=93;
  rh.rows.forEach((str,i)=>{
   let sz=i===3?25:22;
   if(i<3){
    while(sz>19&&(font(sz,false),ctx.measureText(str).width>cols))sz--;
    text(str,hy,sz,ink,R,cols);hy+=30;return;
   }
   let t=lines(str,cols,sz,true);
   while(t.length>2&&sz>20)t=lines(str,cols,--sz,true);
   if(t.length>2){t=[t[0],t.slice(1).join(' ')];}
   for(let j=0;j<t.length;j++)text(t[j],hy+29*j,sz,ink,R,cols,'right',true);
  });
  if(schoolMark){
   const s=Math.min(185/schoolMark.naturalWidth,142/schoolMark.naturalHeight);
   const w=schoolMark.naturalWidth*s,h=schoolMark.naturalHeight*s;
   ctx.drawImage(schoolMark,(W-w)/2,136-h/2,w,h);
  }
  const lx=L+cols/2;
  text(rh.prefix,98,27,ink,lx,cols,'center',true);
  const sl=lines(rh.subject,cols,28,true);
  sl.forEach((v,i)=>text(v,136+i*31,28,ink,lx,cols,'center',true));
  text(rh.draft,136+sl.length*31+6,21,muted,lx,cols,'center');
  ctx.fillStyle=color;ctx.fillRect(L,244,BW,2);
  const recipient=lines('إلى الأستاذ: '+x.name,BW,29,true);
  recipient.forEach((v,i)=>text(v,315+i*39,29,ink,R,BW,'right',true));
  const greeting=315+recipient.length*39+19;
  text('السلام عليكم ورحمة الله وبركاته، وبعد:',greeting);
  let y=wrap('نأمل الإفادة عن واقعة '+incidentType(x)+' المرصودة بتاريخ '+attendanceDateLabel(x.date)+(x.p==null?'':'، الحصة '+(x.p+1)+(x.classCode?'، الفصل '+x.classCode:''))+(x.delay?'، لمدة '+x.delay+' دقيقة.':'.'),greeting+58);
  if(x.details)y=wrap('ملاحظة التوثيق: '+x.details,y+18,25,35);
  const response=Math.max(585,y+54);
  text('إفادة المعلم:',response,28,ink,R,BW,'right',true);
  ctx.strokeStyle='#a4afa3';ctx.lineWidth=1.4;
  for(let j=0;j<4;j++){const ly=response+58+j*63;ctx.beginPath();ctx.moveTo(L,ly);ctx.lineTo(R,ly);ctx.stroke();}
  const sign=response+339, signWidth=(BW-80)/2;
  text('اسم الوكيل وتوقيعه',sign,25,ink,R,signWidth,'right',true);
  text('اعتماد مدير المدرسة',sign,25,ink,L+signWidth,signWidth,'right',true);
  for(const right of [R,L+signWidth]){
   ctx.beginPath();ctx.moveTo(right-signWidth,sign+62);ctx.lineTo(right,sign+62);ctx.stroke();
  }
  const productMark=63,footerY=H-29-productMark;
  drawPrintLogo(ctx,R-productMark,footerY,productMark);
  return cv;
 }
 async function downloadAttendanceLetter(key){
  const x=attendanceRecords().find(k=>k.id===key);if(!x)return;
  try{
   const mark=await prepareAttendanceLetter();
   const title='نموذج إفادة عن '+attendanceLetterSubject(x);
   downloadScheduleFile(pdfCover({paper:'letter',title,name:title+' - '+attendanceFileDate(x.date)+'.pdf',letter:x,schoolMark:mark}));
  }catch(e){toast(e.message||'تعذّر تنزيل الخطاب.');}
 }
 async function printAttendanceLetter(key){
  const x=attendanceRecords().find(k=>k.id===key);if(!x)return;
  try{
   const mark=await prepareAttendanceLetter(),canvas=paintAttendanceLetter(x,mark);
   clearSchedulePrint();
   const style=document.createElement('style');style.id='scheduleA3Paper';style.media='print';
   style.textContent='@page{size:A4 portrait;margin:0}html,body{margin:0!important;padding:0!important}#schedulePrintOnly{margin:0!important;padding:0!important}#schedulePrintOnly canvas{display:block;width:209mm;height:auto;max-width:none;max-height:none;margin-inline:auto;break-inside:avoid}';
   const el=document.createElement('article');el.id='schedulePrintOnly';el.dir='rtl';
   el.append(canvas);document.head.append(style);document.body.append(el);document.body.classList.add('schedule-printing');
   el.getBoundingClientRect();window.print();
  }catch(e){toast(e.message||'تعذّر فتح الطباعة. استخدم تنزيل PDF.');}
 }

 const masterSubjectPreferences=new Map();
 function masterSubjectKey(){
  return 'athat-schedule:master-subjects:'+(typeof portfolioId==='string'?portfolioId:'primary');
 }
 function masterShowsSubjects(){
  const key=masterSubjectKey();
  if(masterSubjectPreferences.has(key))return masterSubjectPreferences.get(key);
  try{return localStorage.getItem(key)!=='hidden'}catch{return true}
 }
 function setMasterSubjects(show){
  const key=masterSubjectKey();
  masterSubjectPreferences.set(key,show);
  try{localStorage.setItem(key,show?'shown':'hidden')}catch{}
  render();$('#masterShowsSubjects')?.focus({preventScroll:true});
 }
 function resolvedScheduleSubject(t,slot){
  if(!slot||!isClass(slot.value))return '';
  const explicit=String(slot.subject||'').trim();
  if(explicit)return explicit;
  const subjects=teacherSubjects(t);
  if(subjects.length===1)return subjects[0];
  const recorded=(t.slots||[]).filter(x=>x.value===slot.value&&!x.note).map(x=>String(x.subject||'').trim()).filter(Boolean);
  const assigned=(generationSettings().rows||[]).filter(x=>x.tid===t.id&&x.code===slot.value&&subjects.includes(x.subject)&&Number(x.n)>0).map(x=>x.subject);
  const candidates=[...new Set([...recorded,...assigned])];
  return assigned.length&&candidates.length===1&&subjects.includes(candidates[0])?candidates[0]:'';
 }
 function scheduleSubjectLabel(t,slot){return resolvedScheduleSubject(t,slot)||(slot&&isClass(slot.value)?'غير محددة':'')}
 function exportSubjectSheet(){
  const view=masterStageRows(orderedScheduleTeachers().filter(t=>filterT(t)&&(!reviewFilter||counts(t).uncertain||t.nameNote)));
  const days=dayFilter==='all'?data.days.map((_,i)=>i):[Number(dayFilter)];
  const rows=[['المعلم',...days.flatMap(d=>Array.from({length:7},(_,p)=>data.days[d]+' '+(p+1))),'النصاب'],...view.rows.map(row=>[row.t.name+(row.stage?' · '+row.stage.label:''),...days.flatMap(d=>Array.from({length:7},(_,p)=>{const i=d*7+p,s=row.t.slots[i];if(!stageSlotVisible(row,i))return '';return [s.value,scheduleSubjectLabel(row.t,s)].filter(Boolean).join(' · ')})),row.load])];
  dl('عرض الجدول بالمواد.xlsx',xlsxWorkbook(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 }
 function masterSubjectToggle(){
  return '<label class="schedule-subject-toggle"><input class="check" id="masterShowsSubjects" type="checkbox" onchange="setMasterSubjects(this.checked)" '+(masterShowsSubjects()?'checked':'')+'> إظهار المواد</label>'+btn('Excel بالمواد','exportSubjectSheet()');
 }

 const stageColors=['#dcefdc','#dceaf8','#fae8bc','#f2e2fa','#fbe4df','#d7efec','#f2ebda','#ede2ef'];
 const gradeColors=['#d9f0de','#d7f2f2','#eaf1c7','#feebc8','#ebefe1','#fde2df','#d9eafa','#eadff8','#ffdda8','#ccecd8','#f7dcec','#dce0fa'];
 const schoolGrades=['الأول','الثاني','الثالث','الرابع','الخامس','السادس'];
 const noStage='مرحلة غير محددة';
 function stageKey(label){
  const n=String(label||'').trim().normalize('NFKC').replace(/[\u064b-\u065f\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/^(?:المرحلة\s+)?ال/,'').replace(/ية$/,'ي');
  return ({'ابتدائيه':'ابتدائي','ابتدائية':'ابتدائي','متوسطة':'متوسط','ثانوية':'ثانوي','ثانوى':'ثانوي'})[n]||n;
 }
 function stageCatalog(){
  const cat=catalog(),standard=new Map([['ابتدائي','الابتدائية'],['متوسط','المتوسطة'],['ثانوي','الثانوية']]);
  const tones=new Map([...standard].map(([key,label],i)=>[key,{key,label,tone:i}]));
  for(const label of [...cat.stages.map(s=>s.name),...cat.classes.map(c=>c.stage)]){
   const key=stageKey(label);if(key&&!tones.has(key))tones.set(key,{key,label:label.trim(),tone:3+(tones.size-3)%5});
  }
  const unknown={key:'',label:noStage,tone:-1};
  const byClass=new Map(cat.classes.map(c=>{
   const stage=tones.get(stageKey(c.stage))||unknown,num=gradeNumber(c.grade);
   const off=stage.key==='ابتدائي'?0:stage.key==='متوسط'?6:stage.key==='ثانوي'?9:-1;
   const tone=off>=0&&num>0&&num<=(off===0?6:3)?off+num-1:-1;
   const gradeLabel=tone>=0?schoolGrades[num-1]+' '+stage.key:'';
   return [c.code,{...stage,gradeTone:tone,gradeLabel}];
  }));
  return {tones,unknown,byClass};
 }
 function gradeNumber(label){
  const word=norm(label).replace(/[\u064b-\u065f\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/^الصف\s*/,'').split(/[\s/-]+/)[0].replace(/^ال/,'');
  return ({اول:1,اولى:1,ثاني:2,ثانية:2,ثالث:3,ثالثة:3,رابع:4,رابعة:4,خامس:5,خامسة:5,سادس:6,سادسة:6})[word]||(/^[1-6]$/.test(word)?Number(word):0);
 }
 function shownStages(){
  const raw=data.settings?.displayStages;
  return Array.isArray(raw)&&raw.length?new Set(raw.filter(x=>typeof x==='string')):null;
 }
 function stageDisplaySettings(){
  const active=shownStages(),{tones,unknown,byClass}=stageCatalog();
  const choices=[...tones.values()];if([...byClass.values()].some(s=>!s.key)||active?.has(''))choices.push(unknown);
  return '<section class="panel"><h2>المراحل المعروضة</h2><p class="small muted">تظهر المراحل المختارة فقط في الجداول وطباعتها. الإخفاء لا يغيّر الإسنادات أو الغياب والانتظار.</p><fieldset id="stageVisibilityOptions" class="stage-visibility-options"><legend>حدد مرحلة أو أكثر</legend>'+choices.map(s=>'<label><input class="check" type="checkbox" value="'+esc(s.key)+'" '+(!active||active.has(s.key)?'checked':'')+'> '+esc(s.label)+'</label>').join('')+'</fieldset><div class="actions">'+btn('حفظ مراحل العرض','saveStageVisibility(false)','primary')+btn('عرض كل المراحل','saveStageVisibility(true)')+'</div></section>';
 }
 function saveStageVisibility(all){
  const selected=all?null:[...document.querySelectorAll('#stageVisibilityOptions input:checked')].map(c=>c.value);
  if(selected&&!selected.length)return toast('اختر مرحلة واحدة على الأقل، أو اضغط عرض كل المراحل.');
  if(conflict||(typeof writableHere==='function'&&!writableHere()))return toast('تعذر حفظ اختيار المراحل الآن.');
  if(JSON.stringify(selected)===JSON.stringify(data.settings?.displayStages??null))return toast('اختيار المراحل محفوظ.');
  commit('تغيير مراحل العرض',()=>{data.settings={...data.settings};if(selected)data.settings.displayStages=selected;else delete data.settings.displayStages;});
  toast('تم حفظ مراحل العرض.');
 }
 function scopedClasses(){
  const active=shownStages(),classes=catalog().classes;
  return active?classes.filter(c=>active.has(stageKey(c.stage))):classes;
 }
 function teacherStageView(t,catalogue=stageCatalog(),active=shownStages()){
  const {byClass,unknown}=catalogue;
  const stages=t.slots.map(s=>s&&isClass(s.value)?(byClass.get(s.value)||unknown):null);
  const visible=stages.map(s=>!s||!active||active.has(s.key));
  const lessons=stages.filter((s,i)=>s&&visible[i]).length;
  return {stages,visible,lessons,hide:!!active&&!lessons};
 }
 function scopedTeachers(){
  const c=stageCatalog(),active=shownStages();
  return active?data.teachers.filter(t=>!teacherStageView(t,c,active).hide):data.teachers;
 }
 function classGradeTone(code){
  const tone=stageCatalog().byClass.get(code)?.gradeTone;
  return Number.isInteger(tone)&&tone>=0?'data-grade-tone="'+tone+'"':'';
 }
 function markedScheduleCell(t,i,cs,show,stage){
  return cell(t,i,cs,show,stage?.gradeTone??-1,stage?.gradeLabel||stage?.label||'');
 }
 function hiddenScheduleSlot(){
  return '<span class="master-other-stage" aria-label="حصة في مرحلة مخفية">—</span>';
 }
 function stageDisplayBadge(){
  const selected=shownStages();if(!selected)return '';
  const {tones}=stageCatalog(),labels=[...selected].map(key=>tones.get(key)?.label||noStage);
  return '<div class="master-stage-legend"><small>المراحل المعروضة: '+esc(labels.join('، '))+'</small>'+btn('تغيير المراحل',"go('settings')")+'</div>';
 }
 const stageModeKey=()=>masterSubjectKey().replace(':master-subjects:',':master-stage:');
 const activeStageMode=new Map();
 function masterStageOn(){
  const key=stageModeKey();if(activeStageMode.has(key))return activeStageMode.get(key);
  try{return localStorage.getItem(key)==='1'}catch{return false}
 }
 function changeMasterDisplaySort(select){
  const value=select.value,stage=value==='stage',prev=masterStageOn(),key=stageModeKey();
  activeStageMode.set(key,stage);
  try{localStorage.setItem(key,stage?'1':'0')}catch{}
  if(stage||prev&&value===teacherSortMode()){render();$('#teacherDisplaySort')?.focus();return;}
  if(prev)render();
  changeTeacherDisplaySort(select);
  if(prev)$('#teacherDisplaySort')?.focus();
 }
 let activeMasterGrade=-1, masterGradeTable=null;
 function masterGradeOptions(all=false){
  const scope=all?null:shownStages();
  return [...new Map([...stageCatalog().byClass.values()].filter(s=>s.gradeTone>=0&&(!scope||scope.has(s.key))).map(s=>[s.gradeTone,s])).values()].sort((a,b)=>a.gradeTone-b.gradeTone);
 }
 function masterGradeSelection(options){
  const here=typeof portfolioId==='undefined'?'primary':portfolioId;
  if(masterGradeTable!==here){activeMasterGrade=-1;masterGradeTable=here;}
  if(activeMasterGrade<0)return null;
  const match=(options||masterGradeOptions()).find(s=>s.gradeTone===activeMasterGrade);
  if(!match)activeMasterGrade=-1;
  return match||null;
 }
 function selectMasterGrade(n){
  if(!Number.isInteger(n)||n<-1||n>11||(n!==-1&&!masterGradeOptions().some(s=>s.gradeTone===n)))return;
  masterGradeSelection();
  activeMasterGrade=n;
  render();
  document.querySelector('[data-master-grade="'+n+'"]')?.focus({preventScroll:true});
 }
 function masterGradeCodes(){
  const wanted=masterGradeSelection();
  return wanted?new Set([...stageCatalog().byClass].filter(([,s])=>s.gradeTone===wanted.gradeTone).map(([id])=>id)):null;
 }
 function masterStageRows(teachers,policy=null){
  const catalogue=stageCatalog(),{tones,unknown}=catalogue,grouped=policy?false:masterStageOn(),seen=new Map(),buckets=new Map(),scope=policy?null:shownStages(),gradeOptions=masterGradeOptions(!!policy),grade=policy?policy.grade:masterGradeSelection(gradeOptions);
  const rows=[];
  for(const t of teachers){
   const original=teacherStageView(t,catalogue,scope);
   if(original.hide)continue;
   const stages=original.stages,visible=grade?original.visible.map((v,i)=>!!(v&&stages[i]?.gradeTone===grade.gradeTone)):original.visible;
   const lessons=grade?visible.filter(Boolean).length:original.lessons;
   if(grade&&!lessons)continue;
   const visibleStages=stages.filter((v,i)=>v&&visible[i]);
   const keys=new Set(visibleStages.map(v=>v.key));
   for(const s of visibleStages)seen.set(s.gradeLabel||s.label,s);
   if(!grouped){rows.push({t,stages,visible,stage:null,first:true,load:lessons});continue;}
   const active=[...tones.keys(),''].filter(k=>keys.has(k)||(!keys.size&&!k));
   for(const [i,k] of active.entries()){
    const entry={t,stages,visible,stage:tones.get(k)||unknown,first:i===0,load:visibleStages.filter(s=>s.key===k).length};
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(entry);
   }
  }
  if(grouped)for(const k of [...tones.keys(),''])for(const r of buckets.get(k)||[])rows.push(r);
  return {rows,legend:[...seen.values()].sort((a,b)=>(a.tone<0?99:a.tone)-(b.tone<0?99:b.tone)||a.gradeTone-b.gradeTone),grade,gradeOptions,grouped,teacherCount:new Set(rows.map(r=>r.t.id)).size};
 }
 function stageSlotVisible(row,i){
  return row.visible[i]&&(!row.stage||(row.stages[i]?row.stages[i].key===row.stage.key:row.first));
 }
 function stageLegend(view){
  const options=view.gradeOptions||[], picked=view.grade?.gradeTone??-1;
  if(!options.length)return '';
  const control=(n,label)=>'<button type="button" class="master-grade-filter" data-master-grade="'+n+'" '+(n>=0?'data-grade-tone="'+n+'" ':'')+'aria-pressed="'+(n===picked)+'" onclick="selectMasterGrade('+n+')">'+esc(label)+'</button>';
  const state=picked<0?(view.grouped?'تظهر حصص كل مرحلة في صفها. اختر صفًا لعرض جدوله وحده.':'اختر صفًا لعرض جدوله وحده.'):'يظهر معلمو '+view.grade.gradeLabel+' وحصصه فقط. النصاب المعروض خاص بهذا الصف.';
  return '<div class="master-stage-legend" role="group" aria-label="تصفية الجدول حسب الصف الدراسي">'+control(-1,'كل الصفوف')+options.map(s=>control(s.gradeTone,s.gradeLabel)).join('')+'<small role="status">'+esc(state)+'</small></div>';
 }
 function masterStageBody(view,days,cs,showSubjects){
  let prev=null;
  return view.rows.map(row=>{
   const group=row.stage&&row.stage.key!==prev?'<tr class="master-stage-section"><th scope="rowgroup" colspan="'+(2+days.length*7)+'"'+(row.stage.tone<0?'':' data-stage-tone="'+row.stage.tone+'"')+'>'+esc(row.stage.label)+'</th></tr>':'';
   prev=row.stage?.key??null;
   const t=row.t;
   return group+'<tr data-master-teacher><td class="teacher '+(t.nameNote?'nameflag':'')+'"><a href="#" data-teacher-id="'+esc(t.id)+'" onclick="event.preventDefault();teacherFilter=this.dataset.teacherId;go(\'teacher\')">'+esc(t.name)+'</a></td>'+
    days.map(d=>Array.from({length:7},(_,p)=>{
     const i=d*7+p,slot=stageSlotVisible(row,i)?markedScheduleCell(t,i,cs,showSubjects,row.stages[i]):hiddenScheduleSlot();
     return '<td'+(p===6?' class="sep"':'')+'>'+slot+'</td>';
    }).join('')).join('')+'<td>'+row.load+'</td></tr>';
  }).join('');
 }

 const teacherSortChoices=[
  ['original','الترتيب الأصلي'],['subject','حسب التخصص'],['load-desc','النصاب: الأعلى أولًا'],
  ['load-asc','النصاب: الأقل أولًا'],['name','الاسم: أبجديًا'],['manual','ترتيب يدوي']
 ];
 const teacherCollator=new Intl.Collator('ar',{sensitivity:'base',numeric:true});
 function teacherSortMode(){
  const mode=data.teacherDisplaySort;
  return teacherSortChoices.some(([id])=>id===mode)?mode:'original';
 }
 function orderedScheduleTeachers(list=data.teachers,mode=teacherSortMode()){
  const entries=[...list];
  const byName=(a,b)=>teacherCollator.compare(a.name,b.name);
  const subject=t=>String(t.subject||'').trim();
  if(mode==='name')return entries.sort(byName);
  if(mode==='subject')return entries.sort((a,b)=>Number(!subject(a))-Number(!subject(b))||teacherCollator.compare(subject(a),subject(b))||byName(a,b));
  if(mode==='load-desc'||mode==='load-asc'){
   const lessons=new Map(entries.map(t=>[t.id,counts(t).lessons]));
   const direction=mode==='load-desc'?-1:1;
   return entries.sort((a,b)=>direction*(lessons.get(a.id)-lessons.get(b.id))||byName(a,b));
  }
  if(mode==='manual'){
   const ids=data.teacherDisplayOrder,rank=new Map();
   if(Array.isArray(ids))for(const id of ids.slice(0,500))if(typeof id==='string'&&!rank.has(id))rank.set(id,rank.size);
   return entries.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity)||0);
  }
  return entries;
 }
 function teacherSortToolbar(master=false){
  const mode=master&&masterStageOn()?'stage':teacherSortMode();
  const opts=master?[...teacherSortChoices,['stage','حسب المرحلة الدراسية']]:teacherSortChoices;
  return '<label class="teacher-sort-control">ترتيب المعلمين <select id="teacherDisplaySort" aria-label="ترتيب المعلمين" onchange="'+(master?'changeMasterDisplaySort':'changeTeacherDisplaySort')+'(this)">'+options(opts,mode)+'</select></label>'+
   (mode==='manual'&&data.teachers.length>1?btn('تعديل الترتيب اليدوي','editTeacherDisplayOrder()'):'');
 }
 function changeTeacherDisplaySort(select){
  const mode=select.value,previous=teacherSortMode();
  if(mode===previous||!teacherSortChoices.some(([id])=>id===mode))return;
  select.value=previous;
  if(conflict||(typeof writableHere==='function'&&!writableHere()))return toast('تعذّر حفظ الترتيب قبل تأمين الحفظ.');
  if(mode==='manual'){editTeacherDisplayOrder();return;}
  commit('تغيير ترتيب عرض المعلمين',()=>{data.teacherDisplaySort=mode;});
  $('#teacherDisplaySort')?.focus();
 }
 function editTeacherDisplayOrder(){
  if(!data.teachers.length)return toast('أضف معلمًا أولًا.');
  const mode=teacherSortMode(),initialOrder=JSON.stringify(data.teacherDisplayOrder??null);
  const start=orderedScheduleTeachers(data.teachers,Array.isArray(data.teacherDisplayOrder)?'manual':mode);
  const names=new Map(start.map(t=>[t.id,t.name]));
  const draft=start.map(t=>t.id);
  const describe='حرّك الأسماء بالأزرار أو اكتب رقم الموضع. الترتيب للعرض والطباعة فقط ولا يغيّر الحصص.';
  openModal('ترتيب المعلمين يدويًا','<p class="small muted">'+describe+'</p><div id="teacherOrderList" class="teacher-order-list"></div>',()=>{
   if(mode!==teacherSortMode()||initialOrder!==JSON.stringify(data.teacherDisplayOrder??null)||data.teachers.length!==draft.length||data.teachers.some(t=>!names.has(t.id)))throw Error('تغيرت قائمة المعلمين أو ترتيبها. أغلق النافذة وافتحها من جديد.');
   if(conflict||(typeof writableHere==='function'&&!writableHere()))throw Error('تعذّر حفظ الترتيب قبل تأمين الحفظ.');
   commit('حفظ الترتيب اليدوي للمعلمين',()=>{data.teacherDisplaySort='manual';data.teacherDisplayOrder=[...draft];});
   return true;
  });
  const list=$('#teacherOrderList');
  let drawing=false;
  function draw(focusAt,action){
   const y=list.scrollTop,n=draft.length;
   drawing=true;
   list.innerHTML=draft.map((id,i)=>'<div class="teacher-order-row"><span>'+esc(names.get(id))+'</span><div>'+
    '<input type="number" min="1" max="'+n+'" inputmode="numeric" data-order="position" data-row="'+i+'" aria-label="'+esc('موضع '+names.get(id))+'" value="'+(i+1)+'">'+
    '<button type="button" data-order="up" data-row="'+i+'" aria-label="'+esc('قدّم '+names.get(id))+'" '+(i===0?'disabled':'')+'>↑</button>'+
    '<button type="button" data-order="down" data-row="'+i+'" aria-label="'+esc('أخّر '+names.get(id))+'" '+(i===n-1?'disabled':'')+'>↓</button></div></div>').join('');
   list.scrollTop=y;
   drawing=false;
   if(focusAt!==undefined){
    const sel='[data-row="'+focusAt+'"]',el=list.querySelector(sel+'[data-order="'+action+'"]');
    (el&&!el.disabled?el:list.querySelector(sel+'[data-order="position"]'))?.focus();
   }
  }
  function move(from,to,action){
   if(!Number.isInteger(to)||to<0||to>=draft.length||from===to)return;
   draft.splice(to,0,draft.splice(from,1)[0]);draw(to,action);
  }
  list.addEventListener('click',e=>{
   const b=e.target.closest('button[data-order]');if(!b)return;
   const i=Number(b.dataset.row);move(i,i+(b.dataset.order==='up'?-1:1),b.dataset.order);
  });
  list.addEventListener('change',e=>{
   const field=e.target;if(drawing||!list.contains(field)||field.dataset.order!=='position')return;
   const i=Number(field.dataset.row),to=Number(field.value)-1;
   if(!Number.isInteger(to)||to<0||to>=draft.length){field.value=i+1;return;}
   move(i,to,'position');
  });
  list.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset.order==='position'){e.preventDefault();e.target.dispatchEvent(new Event('change',{bubbles:true}));}});
  draw();
 }

 function officialPrintLogo(){
  const image=document.querySelector('.brand-logo img');
  if(!image?.src.startsWith('data:image/png;base64,'))throw Error('تعذر العثور على شعار جدول الذات');
  return image;
 }
 function loadedPrintLogo(){
  const image=officialPrintLogo();
  if(!image.complete||!image.naturalWidth)throw Error('لم يكتمل تحميل شعار جدول الذات بعد');
  return image;
 }
 async function preparePrintLogo(){
  const image=officialPrintLogo();
  if(image.complete&&image.naturalWidth)return;
  await image.decode();
  loadedPrintLogo();
 }
 function drawPrintLogo(ctx,x,y,size){
  const image=loadedPrintLogo(),fit=size/Math.max(image.naturalWidth,image.naturalHeight),w=image.naturalWidth*fit,h=image.naturalHeight*fit;
  ctx.drawImage(image,x+(size-w)/2,y+(size-h)/2,w,h);
 }
 function printBrandRow(spec,subtitle){
  return `<tr><th colspan="${spec.headers.length}" class="schedule-paper-brand"><div class="schedule-paper-lockup"><img src="${esc(loadedPrintLogo().src)}" alt="شعار جدول الذات" width="64" height="64"><div><strong>${esc(data.school)}</strong><br><span>${esc(spec.title)}</span>${subtitle?'<br><small>'+esc(subtitle)+'</small>':''}</div></div></th></tr>`;
 }

 const printableColumns=['الحصة ١','الحصة ٢','الحصة ٣','الحصة ٤','الحصة ٥','الحصة ٦','الحصة ٧'];
 function printGrid(kind){
  const days=data.days, subjects=(t,slot,show=true)=>slot?.value?[slot.value,show?scheduleSubjectLabel(t,slot):''].filter(Boolean).join(' · ')+(slot.note?' *':''):slot?.note?'مراجعة':'—';
  const footer='* خانة تحتاج مراجعة  |  — لا يوجد إسناد';
  if(kind==='master'){
   const wanted=dayFilter==='all'?days.map((_,i)=>i):[Number(dayFilter)], showSubjects=masterShowsSubjects();
   const teachers=orderedScheduleTeachers().filter(t=>filterT(t)&&(!reviewFilter||counts(t).uncertain||t.nameNote));
   const {rows}=masterStageRows(teachers);
   return {title:masterGradeSelection()?'جدول '+masterGradeSelection().gradeLabel:'الجدول العام للمعلمين',name:masterGradeSelection()?'جدول-'+masterGradeSelection().gradeLabel+'.pdf':'الجدول-العام.pdf',note:footer,headers:['المعلم',...printableColumns,'النصاب'],widths:[260,...Array(7).fill(150),150],groups:wanted.map(d=>({subtitle:days[d]||'',rows:rows.map(row=>[row.t.name+(row.stage?' · '+row.stage.label:''),...Array.from({length:7},(_,p)=>{const i=d*7+p;return stageSlotVisible(row,i)?subjects(row.t,row.t.slots[i],showSubjects):'—'}),row.load])}))};
  }
  if(kind==='teacher'){
   const ts=scopedTeachers(),t=ts.find(x=>x.id===teacherFilter)||ts[0];if(!t)throw Error('لا يوجد معلم للطباعة');
   const scope=teacherStageView(t);
   return {title:'جدول المعلم · '+t.name,subtitle:teacherSubjectLabel(t),name:'جدول-المعلم.pdf',note:footer,headers:['اليوم',...printableColumns],widths:[200,180,180,180,180,180,180,180],rows:days.map((d,i)=>[d,...Array.from({length:7},(_,p)=>{const j=i*7+p;return scope.visible[j]?subjects(t,t.slots[j]):'—'})])};
  }
  if(kind==='classes'){
   const cl=scopedClasses().find(c=>c.code===classFilter);if(!cl)throw Error('اختر فصلًا للطباعة');
   const rows=days.map((day,d)=>[day,...Array.from({length:7},(_,p)=>{
    const i=d*7+p;
    return data.teachers.filter(t=>t.slots[i].value===cl.code).map(t=>t.name+(t.slots[i].note?' *':'')+(scheduleSubjectLabel(t,t.slots[i])?' · '+scheduleSubjectLabel(t,t.slots[i]):'')).join(' / ')||'—';
   })]);
   return {title:'جدول الفصل · '+cl.code,subtitle:classTitle(cl),name:'جدول-الفصل.pdf',note:footer,headers:['اليوم',...printableColumns],widths:[200,180,180,180,180,180,180,180],rows};
  }
  if(kind==='teachers'||kind==='reports'){
   const list=(kind==='teachers'?orderedScheduleTeachers():[...data.teachers]).filter(filterT);
   if(kind==='reports')list.sort((a,b)=>counts(b).lessons-counts(a).lessons);
   const basic=kind==='teachers';
   const rows=list.map(t=>{
    const c=counts(t);
    return basic?[t.name,teacherSubjectLabel(t)||'—',c.lessons,t.target??'—',c.free]:[t.name,teacherSubjectLabel(t)||'—',c.lessons,c.other,c.free,t.target??'—',t.target==null?'—':c.lessons-t.target,c.uncertain+(t.nameNote?1:0),data.covers.filter(x=>x.sub===t.id).length];
   });
   return {title:basic?'قائمة المعلمين':'تقرير أنصبة المعلمين',name:basic?'قائمة-المعلمين.pdf':'تقرير-الأنصبة.pdf',headers:basic?['المعلم','المادة','حصص الفصول','النصاب المستهدف','الخانات الفارغة']:['المعلم','المادة','الحصص','رموز أخرى','فارغ','المستهدف','الفارق','مراجعة','الانتظار'],widths:basic?[400,360,240,250,210]:[260,260,130,140,120,140,130,130,150],rows,note:'النصاب محسوب من حصص الفصول في الجدول.'};
  }
  if(kind==='absence')return {title:'بيان حصص الانتظار',subtitle:absenceDate+' · '+(data.days[dayIndex(absenceDate)]||''),name:'انتظار-'+absenceDate+'.pdf',note:'مسؤول الانتظار: ...........................      اعتماد الإدارة: ...........................',headers:['الحصة','الفصل والمادة','المعلم الغائب','المعلم البديل','الحالة'],widths:[160,350,350,400,200],rows:coverReportRows()};
  throw Error('لا يوجد تقرير قابل للطباعة في هذه الصفحة');
 }
 const weeklyA3Font='Arial, "Noto Sans Arabic", sans-serif';
 const weeklyA3MaxTeachers=50;
 function weeklyA3Spec(selection){
  const forced=selection!==undefined;
  const grade=forced?(selection==='all'?null:masterGradeOptions(true).find(g=>String(g.gradeTone)===selection)):masterGradeSelection();
  if(forced&&selection!=='all'&&!grade)throw Error('اختر صفًا دراسيًا صالحًا.');
  const teachers=forced?orderedScheduleTeachers():orderedScheduleTeachers().filter(t=>filterT(t)&&(!reviewFilter||counts(t).uncertain||t.nameNote));
  const showSubjects=masterShowsSubjects();
  const label=typeof activeScheduleLabel==='function'?String(activeScheduleLabel()||''):'';
  const {rows,teacherCount}=masterStageRows(teachers,forced?{grade}:null);
  if(forced&&!rows.length)throw Error(grade?'لا توجد حصص مسندة لهذا الصف.':'لا يوجد معلمون في الجدول الحالي.');
  const summary=[teacherCount+' معلّمًا','الأسبوع الدراسي كاملًا',label,(!forced&&query.trim())?'بحث: '+query.trim():'',!forced&&reviewFilter?'المراجعة فقط':''].filter(Boolean).join('  ·  ');
  const title=grade?'جدول '+grade.gradeLabel:'الجدول الكامل للمعلمين';
  return {paper:'a3',title,school:data.school,name:grade?'جدول-'+grade.gradeLabel+'-A3.pdf':'الجدول-الكامل-A3.pdf',summary,days:[...data.days],periods:data.periods,
   rows:rows.map(row=>({name:row.t.name+(row.stage?' · '+row.stage.label:''),nameReview:!!row.t.nameNote,load:row.load,tone:row.stage?.tone,
    slots:Array.from({length:data.days.length*data.periods},(_,i)=>{const slot=stageSlotVisible(row,i)?row.t.slots[i]:null;return {value:slot?.value||'—',subject:showSubjects?scheduleSubjectLabel(row.t,slot):'',review:!!slot?.note||slot?.value==='؟',tone:slot?row.stages[i]?.gradeTone:undefined};})}))};
 }
 function weeklyA3Parts(spec){
  const count=Math.max(1,Math.ceil(spec.rows.length/weeklyA3MaxTeachers));
  return Array.from({length:count},(_,i)=>({...spec,rows:spec.rows.slice(i*weeklyA3MaxTeachers,(i+1)*weeklyA3MaxTeachers),summary:spec.summary+(count>1?' · ورقة '+(i+1)+' من '+count:'')}));
 }
 function renderWeeklyA3(spec){
  const canvas=document.createElement('canvas'),W=1190.55,H=841.89,scale=3;
  canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('تعذر تجهيز ورقة A3.');
  ctx.scale(canvas.width/W,canvas.height/H);ctx.direction='rtl';ctx.textBaseline='middle';
  const box=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const text=(value,x,y,width,size,color='#25312b',weight='',align='right')=>{
   ctx.fillStyle=color;ctx.font=(weight?weight+' ':'')+size+'px '+weeklyA3Font;ctx.textAlign=align;ctx.fillText(String(value),x,y,width);
  };
  const line=(x,y,x2,y2,color,width)=>{ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();};
  const L=24,R=W-L,teacherWidth=134,loadWidth=40,grid=R-L,nameLeft=R-teacherWidth,
    slotCount=spec.days.length*spec.periods,slotWidth=(grid-teacherWidth-loadWidth)/Math.max(1,slotCount),y0=72,dayHeight=18,periodHeight=14;
  box(0,0,W,H,'#fff');box(L,17,grid,2.5,'#738c68');
  drawPrintLogo(ctx,R-44,22,44);
  text(spec.school||'جدول الذات',R-55,33,grid-55,19,'#26372a','bold');text(spec.title,R-55,52,grid-55,14,'#26372a','bold');
  text(spec.summary,L,58,grid*.59,9,'#49594e','','left');
  box(L,y0,grid,dayHeight+periodHeight,'#26372a');
  text('المعلّم',R-6,y0+16,teacherWidth-12,11,'#fff','bold');
  text('النصاب',L+loadWidth/2,y0+16,loadWidth-6,9,'#fff','bold','center');
  const arNum=n=>new Intl.NumberFormat('ar-SA',{useGrouping:false}).format(n);
  for(let d=0;d<spec.days.length;d++){
   const groupRight=nameLeft-d*spec.periods*slotWidth;
   box(groupRight-spec.periods*slotWidth,y0,spec.periods*slotWidth,dayHeight,d%2?'#394d3b':'#334638');
   text(spec.days[d],groupRight-spec.periods*slotWidth/2,y0+dayHeight/2,spec.periods*slotWidth-5,11,'#fff','bold','center');
   for(let p=0;p<spec.periods;p++)text(arNum(p+1),groupRight-(p+.5)*slotWidth,y0+dayHeight+periodHeight/2,slotWidth-3,9,'#fff','bold','center');
  }
  const start=y0+dayHeight+periodHeight,rows=spec.rows;let y=start;
  const rowH=Math.min(24,(H-start-27)/Math.max(1,rows.length));
  for(const [i,t] of rows.entries()){
   box(L,y,grid,rowH,i%2?'#f1f5ef':'#fff');
   if(stageColors[t.tone])box(nameLeft,y,teacherWidth,rowH,stageColors[t.tone]);
   text(t.name+(t.nameReview?' *':''),R-5,y+rowH/2,teacherWidth-10,9.5,t.nameReview?'#7a330f':'#25312b','bold');
   text(arNum(t.load),L+loadWidth/2,y+rowH/2,loadWidth-5,9.5,'#25312b','bold','center');
   for(const [j,slot] of t.slots.entries()){
    const x=nameLeft-(j+1)*slotWidth,c=x+slotWidth/2;
    if(slot.review)box(x,y,slotWidth,rowH,'#fdf2d9');
    else if(gradeColors[slot.tone])box(x,y,slotWidth,rowH,gradeColors[slot.tone]);
    const value=slot.value+(slot.review?' *':'');
    // Keep identifiers on their own line, with a separate smaller subject line.
    // Canvas width-fitting preserves the exact stored strings without clipping.
    text(value,c,y+(slot.subject?rowH*.31:rowH*.5),slotWidth-2.4,Math.min(9.5,rowH*.57),slot.review?'#6f3212':slot.value==='—'?'#667369':'#18251c','bold','center');
    if(slot.subject)text(slot.subject,c,y+rowH*.76,slotWidth-2.4,Math.min(7.1,rowH*.47),'#334439','','center');
   }
   y+=rowH;line(L,y,R,y,'#cbd5c8',.45);
  }
  if(!rows.length){text('لا توجد نتائج تطابق التصفية الحالية',R-6,y+13,grid-12,11);y+=27;}
  for(let j=0;j<=slotCount;j++){
   const x=nameLeft-j*slotWidth,divider=j%spec.periods===0;
   line(x,divider?y0:y0+dayHeight,x,y,divider?'#657869':'#a9b8a5',divider?.85:.35);
  }
  line(L,y0,L,y,'#657869',.8);line(R,y0,R,y,'#657869',.8);
  text('جدول الذات   |   * يحتاج مراجعة   ·   — لا يوجد إسناد',R,H-15,grid,9,'#334439');
  return canvas;
 }
 function reportGroups(spec){return spec.groups||[{subtitle:spec.subtitle||'',rows:spec.rows||[]}];}
 function closeoutPrintSpec(){
  const [start,end]=closeoutPeriod(),{rows,totals}=schoolCloseout(start,end);
  return {rows:[...rows,['الإجمالي',...totals]],title:'تقرير إقفال الانتظار',subtitle:'الفترة: '+start+' إلى '+end,headers:closeoutHeaders,widths:[300,290,280,280,310],name:'تقرير-الانتظار-'+start+'-'+end+'.pdf',note:'المنفذة جزء من المسندة · التقرير يشمل السجلات المتاحة في الجدول الحالي'};
 }
 let printDeskSpec=null,printDeskFile=null,printDeskUrl='',printDeskKind='',printDeskScope='all';
 function openSchedulePrint(){
  try{
   printDeskKind=page;printDeskSpec=printGrid(page);printDeskFile=null;printDeskUrl='';printDeskScope=String(masterGradeSelection()?.gradeTone??'all');
   const dialog=$('#modal');
   const grades=masterGradeOptions(true);
   const format=printDeskKind==='master'?'<div class="field"><label for="schedulePrintFormat">حجم الورق</label><select id="schedulePrintFormat" onchange="setSchedulePrintFormat(this.value)"><option value="a4">A4 أفقي · حسب الأيام المعروضة</option><option value="a3">PDF A3 أفقي · الأسبوع كاملًا</option></select></div><div class="field" hidden id="schedulePrintScopeRow"><label for="schedulePrintScope">نطاق تصدير A3</label><select id="schedulePrintScope" onchange="setSchedulePrintFormat()">'+options([['all','الجدول الكامل']],printDeskScope)+(grades.length?'<optgroup label="صف محدد">'+options(grades.map(g=>[String(g.gradeTone),g.gradeLabel]),printDeskScope)+'</optgroup>':'')+'</select></div><p id="schedulePrintFormatHelp" class="small muted"></p>':'';
   openModal('طباعة / PDF',`<h3 id="schedulePrintTitle">${esc(printDeskSpec.title)}</h3>${format}<p class="small muted">تقدر تحفظ نسخة PDF حتى لو المتصفح ما فتح نافذة الطباعة. على الجوال تقدر تستخدم «مشاركة PDF» ثم «طباعة» إذا ظهرت في قائمة المشاركة.</p><div class="actions">${btn('تحميل PDF',"schedulePdfDesk('download')",'primary')}${btn('مشاركة PDF',"schedulePdfDesk('share')")}${btn('طباعة من المتصفح','printScheduleNative(printDeskSpec)')}</div><div id="printDeskStatus" role="status"></div>`,()=>true);
   $('#apply').textContent='إغلاق';
   if(printDeskKind==='master'&&data.teachers.length){$('#schedulePrintFormat').value='a3';setSchedulePrintFormat('a3');}
   dialog.addEventListener('close',()=>{
    printDeskKind='';
    const url=printDeskUrl;if(url)setTimeout(()=>URL.revokeObjectURL(url),120000);
    printDeskFile=null;printDeskUrl='';printDeskSpec=null;clearSchedulePrint();
   },{once:true});
  }catch(e){toast(e.message)}
 }
 function setSchedulePrintFormat(format='a3'){
  if(printDeskKind!=='master')return;
  const status=$('#printDeskStatus'),help=$('#schedulePrintFormatHelp'),scope=$('#schedulePrintScope'),scopeBox=$('#schedulePrintScopeRow');
  try{
   const a3=format==='a3',selected=scope.value;
   const next=a3?weeklyA3Spec(selected):printGrid('master');
   const url=printDeskUrl;if(url)setTimeout(()=>URL.revokeObjectURL(url),120000);
   printDeskSpec=next;printDeskFile=null;printDeskUrl='';clearSchedulePrint();status.replaceChildren();
   $('#schedulePrintTitle').textContent=next.title;
   scopeBox.hidden=!a3;
   if(a3)printDeskScope=selected;
   const count=a3?weeklyA3Parts(next).length:0;
   help.textContent=a3?(selected==='all'?'كل المعلمين والحصص، بدون تطبيق فلاتر العرض.':'المعلمون وحصص الصف المختار فقط.')+' · '+(count===1?'ورقة A3 واحدة':count+' أوراق A3'):'';
  }catch(e){
   const valid=printDeskSpec?.paper==='a3';
   $('#schedulePrintFormat').value=valid?'a3':'a4';scopeBox.hidden=!valid;scope.value=printDeskScope;
   status.textContent=e.message;
  }
 }
 function downloadScheduleFile(file,url=''){
  const link=document.createElement('a'), temp=!url;
  link.href=url||URL.createObjectURL(file);link.download=file.name;link.hidden=true;
  document.body.append(link);link.click();link.remove();
  if(temp)setTimeout(()=>URL.revokeObjectURL(link.href),120000);
 }
 async function schedulePdfDesk(action){
  const status=$('#printDeskStatus'),spec=printDeskSpec;
  if(!spec||!status)return;
  try{
   const logo=officialPrintLogo();if(!logo.complete||!logo.naturalWidth)await preparePrintLogo();
   if(printDeskSpec!==spec||!status.isConnected)return;
   printDeskFile||=pdfCover(spec);
   printDeskUrl||=URL.createObjectURL(printDeskFile);
   const file=printDeskFile,url=printDeskUrl;
   status.replaceChildren('إذا ما فتح التحميل، ');
   const open=document.createElement('a');open.href=url;open.target='_blank';open.rel='noopener';open.textContent='افتح نسخة PDF';
   status.append(open,' ثم اختر حفظ أو طباعة.');
   if(action==='share'&&navigator.canShare?.({files:[file]})&&typeof navigator.share==='function'){
    try{await navigator.share({files:[file],title:spec.title});return}
    catch(e){if(e.name==='AbortError')return;}
   }
   downloadScheduleFile(file,url);
  }catch(e){status.textContent='تعذر إنشاء PDF: '+e.message;}
 }
 function clearSchedulePrint(){document.querySelector('#schedulePrintOnly')?.remove();document.querySelector('#scheduleA3Paper')?.remove();document.body.classList.remove('schedule-printing');}
 async function printScheduleNative(spec){
  if(!spec)return;
  const dialog=$('#modal'),openAtStart=dialog.open;
  try{const logo=officialPrintLogo();if(!logo.complete||!logo.naturalWidth)await preparePrintLogo();}catch(e){return toast(e.message);}
  if(openAtStart&&!dialog.open)return;
  clearSchedulePrint();
  const el=document.createElement('article');el.id='schedulePrintOnly';el.dir='rtl';
  if(spec.paper==='a3'){
   try{
    const style=document.createElement('style');style.id='scheduleA3Paper';style.media='print';
    style.textContent='@page{size:A3 landscape;margin:0}html,body{margin:0!important;padding:0!important}#schedulePrintOnly{margin:0!important;padding:0!important}#schedulePrintOnly canvas{display:block;width:419mm;height:auto;max-width:none;max-height:none;break-inside:avoid}#schedulePrintOnly canvas:not(:last-child){break-after:page}';
    const pages=weeklyA3Parts(spec);if(pages.length>3)throw Error('نزّل ملف PDF لطباعة جميع الأوراق.');for(const part of pages)el.append(renderWeeklyA3(part));document.head.append(style);document.body.append(el);document.body.classList.add('schedule-printing');
    el.getBoundingClientRect();window.print();
   }catch(e){toast('تعذر فتح الطباعة. استخدم تنزيل PDF.');}
   return;
  }
  const min=spec.widths.reduce((x,y)=>x+y,0);
  el.innerHTML=reportGroups(spec).map(({rows,subtitle})=>`<section class="schedule-print-page"><table><colgroup>${spec.widths.map(n=>'<col style="width:'+100*n/min+'%">').join('')}</colgroup><thead>${printBrandRow(spec,subtitle)}<tr>${spec.headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')}</tr></thead><tbody>${rows.length?rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(String(x??'—'))+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+spec.headers.length+'">لا توجد بيانات للطباعة</td></tr>'}</tbody></table>${spec.note?'<p>'+esc(spec.note)+'</p>':''}</section>`).join('');
  document.body.append(el);document.body.classList.add('schedule-printing');
  // Keep the print-only DOM until the dialog closes. Safari can fire afterprint early.
  try{el.getBoundingClientRect();window.print()}catch(e){toast('تعذر فتح الطباعة. استخدم تنزيل PDF.');}
 }
 function printCloseout(){try{printScheduleNative(closeoutPrintSpec());$('#modal').addEventListener('close',clearSchedulePrint,{once:true});}catch(e){$('#closeoutSummary').textContent=e.message;}}

 function assignmentGaps(day){
  if(!Number.isInteger(day)||day<0||day>=data.days.length)return {configured:false,periods:[],missing:0,uncertain:0};
  const rooms=page==='master'?scopedClasses():catalog().classes, map=new Map(rooms.map(c=>[c.code,c])), periods=[];
  let missing=0,uncertain=0;
  for(let period=0;period<data.periods;period++){
   const state=new Map(),slotIndex=day*data.periods+period;
   for(const t of data.teachers){
    const s=t.slots[slotIndex];
    if(!s||!map.has(s.value))continue;
    if(!s.note)state.set(s.value,2);
    else if(!state.has(s.value))state.set(s.value,1);
   }
   const without=rooms.filter(c=>!state.has(c.code)), review=rooms.filter(c=>state.get(c.code)===1);
   if(without.length||review.length)periods.push({period,without,review});
   missing+=without.length;uncertain+=review.length;
  }
  return {configured:rooms.length>0,periods,missing,uncertain};
 }
 const gapCount=n=>new Intl.NumberFormat('ar-SA',{useGrouping:false}).format(n);
 function assignmentAlert(selected){
  const day=Number.isInteger(selected)?selected:dayIndex(saudiDate());
  const label=data.days[day],g=assignmentGaps(day);
  const action=btn('تنبيهات الإسناد','openAssignmentAlert('+day+')',g.missing?'primary':'');
  if(!label)return `<section class="panel assignment-alert"><div class="toolbar"><strong>اليوم ليس ضمن أيام الجدول الدراسي</strong>${action}</div></section>`;
  if(!g.configured)return `<section class="panel assignment-alert"><div class="toolbar"><strong>أضف فصول المدرسة لتفعيل تنبيه الإسناد</strong>${btn('فتح الفصول',"go('catalog')")}</div></section>`;
  const message=g.missing?`تنبيه · ${gapCount(g.missing)} حصة بلا إسناد`:g.uncertain?'إسنادات تحتاج مراجعة':'لا توجد حصص بلا إسناد';
  return `<section id="assignmentAlert" class="panel assignment-alert ${g.missing?'assignment-alert-warn':''}" aria-label="تنبيهات الإسناد"><div class="toolbar"><div><strong>${message} · ${esc(label)}</strong>${g.uncertain?`<small class="muted"> · ${gapCount(g.uncertain)} إسناد غير مؤكد</small>`:''}</div>${action}</div></section>`;
 }
 function openAssignmentAlert(day){
  const d=data.days[day]?day:0;
  openModal('تنبيهات الإسناد',`<div class="field"><label for="assignmentAlertDay">اليوم الدراسي</label><select id="assignmentAlertDay" onchange="renderAssignmentAlert()">${options(data.days.map((label,i)=>[String(i),label]),String(d))}</select></div><p class="small muted">التنبيه حسب الجدول الأسبوعي، وليس سجل الغياب أو الانتظار. قد تكون بعض الحصص فارغة عمدًا؛ راجعها قبل الإسناد.</p><div id="assignmentAlertDetails" aria-live="polite"></div>${btn('عرض الجدول لهذا اليوم','goToAssignmentAlertDay()')}`,()=>true);
  $('#apply').textContent='إغلاق';
  renderAssignmentAlert();
 }
 function renderAssignmentAlert(){
  const g=assignmentGaps(Number($('#assignmentAlertDay').value));
  const items=rooms=>rooms.length?'<ul>'+rooms.map(c=>'<li>'+esc(classTitle(c))+'</li>').join('')+'</ul>':'—';
  $('#assignmentAlertDetails').innerHTML=!g.configured?'<p>لا توجد فصول في الجدول. أضفها من المراحل والفصول والمواد.</p>':!g.periods.length?'<div class="notice">كل حصص الفصول مسندة لهذا اليوم.</div>':`<p><strong>${gapCount(g.missing)} حصة بلا إسناد</strong> · ${gapCount(g.uncertain)} إسناد غير مؤكد</p>`+table(['الحصة','بلا إسناد','تحتاج مراجعة'],g.periods.map(({period,without,review})=>`<tr><th>${gapCount(period+1)}<br><small>${esc(periodTime(period))}</small></th><td>${items(without)}</td><td>${items(review)}</td></tr>`).join(''));
 }
 function goToAssignmentAlertDay(){
  const day=$('#assignmentAlertDay').value;
  $('#modal').close();
  if(data.days[Number(day)])go('master',day);
 }

 function firstOpenPeriod(date){
  return (data.absences||[]).filter(a=>a.date===date&&Number.isInteger(a.lateFrom)&&a.lateFrom>0&&a.lateFrom<7).reduce((p,a)=>Math.max(p,a.lateFrom),0);
 }
 function lateAbsence(){addAbsence(true)}
 function setLatePeriods(){
  const start=Number($('#absFrom').value);
  for(let p=0;p<7;p++)$('#absP'+p).checked=p>=start;
 }
 function syncLateDate(date){return date===absenceDate&&dayIndex(date)>=0&&dayIndex(date)<5}
 function coverExplanation(task,date,covers){
  if(task.note)return 'رمز الفصل بحاجة للمراجعة';
  const abs=new Set(data.absences.filter(a=>a.date===date&&absencePeriods(a).includes(task.p)).map(a=>a.t));
  const idx=7*dayIndex(date)+task.p, config=coverConfig(date), groups=new Map();
  let available=0;
  for(const t of data.teachers){
   if(t.id===task.tid)continue;
   const slot=t.slots[idx];
   const n=coverCounts(t.id,date,covers);
   const reason=withdrawnThisPeriod(t.id,date,task.p)?'انسحاب موثق في الحصة':abs.has(t.id)?'غياب في الحصة':t.coverExempt||temporarilyExempt(t,date)?'استثناء من الانتظار':periodUnavailable(t,idx)?'وقت محجوز':slot?.note?'جدول بحاجة للمراجعة':!slot||slot.value?'مشغول في الجدول':covers.some(c=>c.sub===t.id&&c.date===date&&c.p===task.p)?'انتظار آخر في الحصة':config.daily&&n.day>=config.daily?'بلغ حد اليوم':config.weekly&&n.week>=config.weekly?'بلغ حد الأسبوع':'';
   if(reason)groups.set(reason,(groups.get(reason)||0)+1);else available++;
  }
  return available?'متاح الآن: '+available+' · اختر بديلًا أو وزّع المتبقي':([...groups].map(([x,n])=>x+': '+n).join(' • ')||'لا يوجد معلم آخر في الجدول');
 }
 function pendingCoverage(tasks,date){
  const first=firstOpenPeriod(date),missing=tasks.filter(x=>!x.cover);
  if(!missing.length)return '';
  const summaries=new Map(),need=missing.filter(x=>x.p>=first).length;
  const lines=missing.map(x=>{
   const key=x.p+':'+(x.note?'مراجعة':'عادي');
   if(!summaries.has(key))summaries.set(key,coverExplanation(x,date,data.covers));
   const reason=x.p<first||priorWithdrawal(x,date)&&!openPeriodForReplacement(date,x.p)?'حصة سابقة · خارج التوزيع الآلي':summaries.get(key);
   return '<tr><td>'+String(x.p+1)+'</td><td>'+esc(x.value)+'</td><td>'+esc(getT(x.tid)?.name||'—')+'</td><td>'+esc(reason)+'</td></tr>';
  }).join('');
  return '<details class="panel" '+(need?'open':'')+'><summary><strong>الحصص غير المغطاة ('+missing.length+')</strong></summary><p class="small muted">الأسباب تبين وضع الجدول الآن. لا يُعاد إسناد الحصص السابقة تلقائيًا.</p>'+table(['الحصة','الفصل','الغائب','السبب'],lines)+'</details>';
 }
 function schoolSetup(g,cl,tot){
  const catalogData=catalog(),missing=cl.filter(c=>!tot.c.has(c.code));
  return `<section class="panel" id="setupGuide"><h2>تهيئة المدرسة</h2><div class="stats">
   <div class="stat"><strong>١. المعلمون</strong><small>${data.teachers.length?data.teachers.length+' معلمًا':'أضف المعلمين وأنصبتهم'}</small><div>${btn('فتح المعلمين',"go('teachers')")}</div></div>
   <div class="stat"><strong>٢. الفصول والمواد</strong><small>${cl.length} فصل · ${catalogData.subjects.length} مادة</small><div>${btn('فتح الفصول والمواد',"go('catalog')")}</div></div>
   <div class="stat"><strong>٣. الإسنادات</strong><small>${cl.length-missing.length} من ${cl.length} فصل له إسناد</small><div>${btn('إضافة إسناد','editRequirement()')}</div></div>
   </div>${missing.length?'<div class="notice">فصول بلا إسناد: '+missing.map(c=>esc(classTitle(c))).join('، ')+'</div>':''}
   <p class="small muted">بعد إكمال الخطوات أنشئ مسودة وراجعها قبل اعتمادها. إضافة الإسنادات لا تغيّر جدولك الحالي.</p></section>`;
 }
 const closeoutHeaders=['التاريخ','المطلوبة المسجلة','المسندة','المنفذة','غير المغطاة'];
 const closeoutNote='المنفذة جزء من المسندة. يعرض التقرير أيامًا لها سجلات فقط؛ لا يعني غياب سجل عدم وجود غياب. البيانات السابقة المؤرشفة في ملفات فصل مستقلة ليست ضمن النطاق.';
 function validCloseoutDate(d){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
  const n=new Date(d+'T12:00:00Z');
  return Number.isFinite(n.getTime())&&n.toISOString().slice(0,10)===d;
 }
 function schoolCloseout(start,end){
  if(!validCloseoutDate(start)||!validCloseoutDate(end)||start>end)throw Error('اختر تاريخ بداية ونهاية صحيحين');
  if((Date.parse(end)-Date.parse(start))/86400000>366)throw Error('اختر فترة لا تتجاوز سنة');
  const days=new Map(), byKey=new Map(), key=(v,p)=>JSON.stringify([v.date,v.t,p]);
  for(const a of data.absences){
   if(!inRange(a.date,start,end)||!validCloseoutDate(a.date))continue;
   const d=dayIndex(a.date),t=getT(a.t);
   if(d>4||d<0)continue;
   for(const p of absencePeriods(a)){
    const slot=a.lessonSnapshot?.[p]||t?.slots[d*7+p];
    if(slot&&isClass(slot.value))byKey.set(key(a,p),{date:a.date});
   }
  }
  for(const c of data.covers){
   if(inRange(c.date,start,end)&&validCloseoutDate(c.date)){
    const k=key(c,c.p),v=byKey.get(k);
    byKey.set(k,{date:c.date,assigned:true,done:v?.done===true||c.completed===true});
   }
  }
  const totals=[0,0,0,0];
  for(const v of byKey.values()){
   if(!days.has(v.date))days.set(v.date,[0,0,0,0]);
   const n=days.get(v.date);n[0]++;n[1]+=Number(v.assigned===true);n[2]+=Number(v.done===true);n[3]+=Number(!v.assigned);
  }
  const rows=[...days.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([d,n])=>{for(let i=0;i<n.length;i++)totals[i]+=n[i];return [d,...n]});
  return {rows,totals};
 }
 function closeoutPeriod(){return [$('#closeoutStart').value,$('#closeoutEnd').value]}
 function renderCloseout(){
  const el=$('#closeoutSummary');
  try{
   const report=schoolCloseout(...closeoutPeriod());
   el.innerHTML=report.rows.length?table(closeoutHeaders,[...report.rows,['الإجمالي',...report.totals]].map(r=>'<tr>'+r.map(x=>'<td>'+esc(String(x))+'</td>').join('')+'</tr>').join('')):'<p>لا توجد حصص انتظار مسجلة في هذه الفترة.</p>';
  }catch(e){el.textContent=e.message}
 }
 async function exportCloseout(type){
  try{
   const [start,end]=closeoutPeriod(),{rows,totals}=schoolCloseout(start,end);
   const name='تقرير-الانتظار-'+start+'-'+end;
   if(type==='xlsx'){
    const workbook=xlsxWorkbook([[data.school],['تقرير إقفال الانتظار',start,end],closeoutHeaders,...rows,['الإجمالي',...totals],[closeoutNote]],true);
    dl(name+'.xlsx',workbook,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
   }else{
    const logo=officialPrintLogo();if(!logo.complete||!logo.naturalWidth)await preparePrintLogo();
    const file=pdfCover({rows:[...rows,['الإجمالي',...totals]],title:'تقرير إقفال الانتظار',subtitle:'الفترة: '+start+' إلى '+end,headers:closeoutHeaders,widths:[300,290,280,280,310],name:name+'.pdf',note:'المنفذة جزء من المسندة · التقرير يشمل السجلات المتاحة في الجدول الحالي'});
    downloadScheduleFile(file);
   }
  }catch(e){$('#closeoutSummary').textContent=e.message}
 }
 function openCloseout(){
  const begin=absenceDate.slice(0,7)+'-01',end=dateAdd(dateAdd(begin,32).slice(0,7)+'-01',-1);
  openModal('تقرير إقفال الانتظار',`<div class="two"><div class="field"><label for="closeoutStart">من تاريخ</label><input id="closeoutStart" type="date" value="${esc(begin)}" onchange="renderCloseout()"></div><div class="field"><label for="closeoutEnd">إلى تاريخ</label><input id="closeoutEnd" type="date" value="${esc(end)}" onchange="renderCloseout()"></div></div><p class="small muted">${esc(closeoutNote)}</p><div class="actions">${btn('تنزيل Excel',"exportCloseout('xlsx')",'primary')}${btn('تنزيل PDF',"exportCloseout('pdf')")}${btn('طباعة التقرير','printCloseout()')}</div><div id="closeoutSummary" aria-live="polite"></div>`,()=>true);
  $('#apply').textContent='إغلاق';renderCloseout();
 }
}
const additions=clientOperations.toString().slice(clientOperations.toString().indexOf('{')+1,clientOperations.toString().lastIndexOf('}'));
function edit(html,from,to){
 if(!html.includes(from))throw Error('Required timetable view anchor missing');
 return html.replace(from,()=>to);
}
export function enhanceCoverOperations(html){
 const replace=(a,b)=>{html=edit(html,a,b)};
 const aLetterCss='@font-face{font-family:"ATHAT Letter Arabic";font-style:normal;font-weight:400;src:local("Sakkal Majalla"),local("Sakkal Majalla Regular"),url('+attendanceLetterAssets.regular+') format("woff2")}@font-face{font-family:"ATHAT Letter Arabic";font-style:normal;font-weight:700;src:local("Sakkal Majalla Bold"),local("SakkalMajalla-Bold"),url('+attendanceLetterAssets.bold+') format("woff2")}'+
 '.attendance-letter-head{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(48px,.65fr) minmax(0,1.2fr);gap:4px;align-items:center;margin:0 0 12px;padding:8px 0 12px;border-bottom:1px solid var(--line);font-family:"ATHAT Letter Arabic","Noto Naskh Arabic",Arial;color:var(--ink);font-size:clamp(12px,2.65vw,15px);line-height:1.45}.attendance-letter-head img{display:block;width:min(74px,95%);height:auto;justify-self:center}.attendance-letter-school span,.attendance-letter-school strong,.attendance-letter-title strong,.attendance-letter-title small{display:block;overflow-wrap:anywhere}.attendance-letter-title{text-align:center}.attendance-letter-title small{color:var(--muted);margin-top:4px}';
 replace('</style></head>',aLetterCss+'</style></head>');
 replace('function settings(){let s=data.settings;return `','function settings(){let s=data.settings;return stageDisplaySettings()+`');
 replace('<input id="sSchool" value="${esc(data.school)}"></div>','<input id="sSchool" value="${esc(data.school)}"></div><div class="field"><label for="sEducationRegion">منطقة إدارة التعليم</label><input id="sEducationRegion" maxlength="80" placeholder="مثال: مكة المكرمة" value="${esc(educationLetterRegion())}"><small class="muted">تظهر في ترويسة خطابات الإفادة.</small></div>');
 replace("breakMinutes=Number($('#sMinutes').value);if(!school","breakMinutes=Number($('#sMinutes').value),educationRegion=$('#sEducationRegion').value.trim().replace(/^(?:الإدارة العامة للتعليم\s+)?بمنطقة\s+/,'').slice(0,80);if(!school");
 replace('data.settings={start,duration,breakAfter,breakMinutes}','data.settings={...data.settings,start,duration,breakAfter,breakMinutes,educationRegion}');
 const sourceLogo=html.match(/class="logo brand-logo"><img src="(data:image\/png;base64,[A-Za-z0-9+/=]+)"/)?.[1];
 if(!sourceLogo)throw Error('Missing official timetable logo');
 replace('<div class="printonly" id="printHeading"></div>','<div class="schedule-raw-print-brand"><img src="'+sourceLogo+'" alt="شعار جدول الذات" width="52" height="52"><div class="printonly" id="printHeading"></div></div>');
 replace('</style></head>',".schedule-raw-print-brand{display:none}@media print{.schedule-raw-print-brand{display:flex;align-items:center;justify-content:center;gap:12px}.schedule-raw-print-brand img{width:52px;height:52px;object-fit:contain}.schedule-raw-print-brand #printHeading{margin:0}#schedulePrintOnly th.schedule-paper-brand{background:#fff!important;border:0;border-bottom:2px solid #738c68;padding:0 0 8px;text-align:right}#schedulePrintOnly .schedule-paper-lockup{display:flex;align-items:center;gap:12px;min-height:64px}#schedulePrintOnly .schedule-paper-lockup img{width:64px;height:64px;object-fit:contain}#schedulePrintOnly .schedule-paper-lockup strong{font-size:15px}#schedulePrintOnly .schedule-paper-lockup span{font-size:12px}}</style></head>");
 replace('</style></head>',".field[hidden]{display:none!important}.schedule-subject-toggle{display:inline-flex;align-items:center;gap:6px;min-height:38px;white-space:nowrap}.teacher-sort-control{display:inline-flex;align-items:center;gap:6px;font-weight:700;flex-wrap:wrap}.teacher-sort-control select{max-width:100%;min-height:38px}.teacher-order-list{max-height:min(48vh,470px);overflow:auto}.teacher-order-row{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 2px;border-bottom:1px solid #dbe2d7}.teacher-order-row>span{overflow-wrap:anywhere}.teacher-order-row>div{display:flex;align-items:center;gap:4px;flex:none}.teacher-order-row input{width:3.1rem;text-align:center;appearance:textfield;padding:4px;min-height:40px}.teacher-order-row button{min-height:40px;min-width:40px;padding:4px}.teacher-order-row button:disabled{opacity:.35}@media print{.teacher-sort-control,.schedule-subject-toggle{display:none!important}}</style></head>");
 replace('ts=data.teachers.filter(t=>filterT(t)&&(!reviewFilter||counts(t).uncertain||t.nameNote)),cs=clashSet()', 'ts=orderedScheduleTeachers().filter(t=>filterT(t)&&(!reviewFilter||counts(t).uncertain||t.nameNote)),cs=clashSet()');
 replace('${searchBox()}${daySelect()}', '${searchBox()}${teacherSortToolbar(true)}${daySelect()}${masterSubjectToggle()}');
 replace('function cell(t,i,clashSet=new Set()){','function cell(t,i,clashSet=new Set(),showSubject=true,stageTone=-1,stageLabel=""){');
 replace('${s.subject?`<small style="display:block;font-size:9px">${esc(s.subject)}</small>`:', '${showSubject&&isClass(s.value)?`<small class="lesson-subject" style="display:block;font-size:10px;white-space:normal;overflow-wrap:anywhere;line-height:1.2">${esc(scheduleSubjectLabel(t,s))}</small>`:');
 replace("${t.slots[i].subject?'<br>'+esc(t.slots[i].subject):''}", "${scheduleSubjectLabel(t,t.slots[i])?'<br>'+esc(scheduleSubjectLabel(t,t.slots[i])):''}");
 replace("teacherSubjectOptions(t,s.subject||'')","teacherSubjectOptions(t,resolvedScheduleSubject(t,s))");
 replace('title="${esc(t.name+\' · \'+slotTitle(i)+\' · \'+(s.note||s.value||\'فارغ\'))}"','${stageTone>=0?\'data-grade-tone="\'+stageTone+\'" \':\'\'}title="${esc(t.name+\' · \'+slotTitle(i)+\' · \'+(s.note||s.value||\'فارغ\')+(stageLabel?\' · \'+stageLabel:\'\'))}"');
 replace('ts=orderedScheduleTeachers().filter(t=>filterT(t)&&(!reviewFilter||counts(t).uncertain||t.nameNote)),cs=clashSet();', 'ts=orderedScheduleTeachers().filter(t=>filterT(t)&&(!reviewFilter||counts(t).uncertain||t.nameNote)),cs=clashSet(),showSubjects=masterShowsSubjects(),view=masterStageRows(ts);');
 const masterStart=html.indexOf('function master(){'),bodyStart=html.indexOf('<tbody>${ts.map(',masterStart),bodyEnd=html.indexOf('</tbody>',bodyStart);
 if(masterStart<0||bodyStart<0||bodyEnd<0||bodyStart>html.indexOf('\n',masterStart))throw Error('Missing master timetable rows');
 html=html.slice(0,bodyStart)+'<tbody>${masterStageBody(view,days,cs,showSubjects)}'+html.slice(bodyEnd);
 replace("${!ts.length?'<div class=\"empty\">لا توجد نتائج</div>':''}","${!view.rows.length?'<div class=\"empty\">لا توجد حصص ضمن المراحل المعروضة</div>':''}");
 replace('${ts.length} معلمًا · اضغط أي خانة لتحريرها.','${view.teacherCount} معلمًا · اضغط أي خانة ظاهرة لتحريرها.');
 replace("function teacher(){let t=getT(teacherFilter)||data.teachers[0];if(!t)return '<div class=\"panel empty\">أضف معلمًا أولًا.</div>';teacherFilter=t.id;let c=counts(t),cs=clashSet();","function teacher(){const pool=scopedTeachers();let t=pool.find(x=>x.id===teacherFilter)||pool[0];if(!t)return '<div class=\"panel empty\">لا يوجد معلم ضمن المراحل المعروضة.</div>';teacherFilter=t.id;const scope=teacherStageView(t);let c={...counts(t),lessons:scope.lessons},cs=clashSet();");
 replace('options(data.teachers.map(x=>[x.id,x.name]),t.id)','options(pool.map(x=>[x.id,x.name]),t.id)');
 replace('${cell(t,j*7+i,cs)}','${scope.visible[j*7+i]?markedScheduleCell(t,j*7+i,cs,true,scope.stages[j*7+i]):hiddenScheduleSlot()}');
 replace("function classes(){let cls=classList();if(!cls.length)return '<div class=\"panel empty\">لا توجد رموز فصول.</div>';","function classes(){const scoped=scopedClasses();let cls=scoped.map(c=>c.code);if(!cls.length)return '<div class=\"panel empty\">لا توجد فصول ضمن المراحل المعروضة.</div>';");
 replace('options(catalog().classes.map(c=>[c.code,classTitle(c)]),classFilter)','options(scoped.map(c=>[c.code,classTitle(c)]),classFilter)');
 replace("ts.length>1?'style=\"background:#f9e5e2\"':''","ts.length>1?'style=\"background:#f9e5e2\"':classGradeTone(classFilter)");
 replace('const classes=catalog().classes,rows=Array.from({length:7}','const classes=scopedClasses(),allowedCodes=new Set(classes.map(c=>c.code)),rows=Array.from({length:7}');
 replace('data.teachers.map(t=>t.slots[i].value).filter(isClass)),free=classes.filter','data.teachers.map(t=>t.slots[i].value).filter(c=>allowedCodes.has(c))),free=classes.filter');
 replace("for(let t of data.teachers.filter(x=>!tid||x.id===tid))rows.push([t.name,t.subject,t.target,...t.slots.map(s=>s.value)])","for(let t of orderedScheduleTeachers().filter(x=>!tid||x.id===tid)){const scoped=page==='master'||page==='teacher',v=scoped?teacherStageView(t):null;if(v?.hide)continue;rows.push([t.name,t.subject,t.target,...t.slots.map((s,i)=>v&&!v.visible[i]?'':s.value)]);}");
 replace('</style></head>',['#d9f0de','#d7f2f2','#eaf1c7','#feebc8','#ebefe1','#fde2df','#d9eafa','#eadff8','#ffdda8','#ccecd8','#f7dcec','#dce0fa'].map((c,i)=>'[data-grade-tone="'+i+'"]{--grade-tone:'+c+'}').join('')+'.master-stage-legend span[data-grade-tone],td[data-grade-tone],.cell[data-grade-tone]:not(.flag):not(.clash):not(.chosen){background:var(--grade-tone);color:#25382a;border-color:#859784}.stage-visibility-options{border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;flex-wrap:wrap;gap:8px 15px;margin:0 0 10px}.stage-visibility-options label{display:inline-flex;align-items:center;gap:4px;min-height:38px}@media print{[data-grade-tone]{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head>');
 replace('</style></head>',['#dcefdc','#dceaf8','#fae8bc','#f2e2fa','#fbe4df','#d7efec','#f2ebda','#ede2ef'].map((c,i)=>'[data-stage-tone="'+i+'"]{--stage-tone:'+c+'}').join('')+'.master-stage-legend{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:0 0 9px;color:#25382a}.master-stage-legend span{background:var(--stage-tone,#eef1ec);padding:3px 9px;border:1px solid #91a18e;border-radius:999px}.master-stage-section th{background:var(--stage-tone,#eef1ec)!important;color:#25382a!important;text-align:start;padding:6px 10px}.master .cell[data-stage-tone]:not(.flag):not(.clash):not(.chosen){background:var(--stage-tone);color:#25382a;border-color:#859784}.master [data-master-teacher] a{color:inherit;text-decoration:none}.master-other-stage{color:#829084;display:block;text-align:center;min-width:32px}@media print{[data-stage-tone]{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head>');
 replace("${searchBox()}${btn('+ إضافة معلم'", "${searchBox()}${teacherSortToolbar()}${btn('+ إضافة معلم'");
 replace("'الخانات الفارغة','الإجراءات'],data.teachers.filter(filterT).map", "'الخانات الفارغة','الإجراءات'],orderedScheduleTeachers().filter(filterT).map");
 const nativeOnly='window.print()';
 const changed=html.split("'"+nativeOnly+"'").length-1;
 if(changed!==5)throw Error('Printing view changed');
 replace('</style></head>',"#schedulePrintOnly{display:none}@media print{body.schedule-printing>:not(#schedulePrintOnly){display:none!important}body.schedule-printing dialog::backdrop{display:none!important}#schedulePrintOnly{display:block!important;background:white;color:#18251c;font:11px Arial,sans-serif}#schedulePrintOnly h2,#schedulePrintOnly h3{margin:0 0 6px}#schedulePrintOnly table{table-layout:fixed;width:100%;border-collapse:collapse}#schedulePrintOnly th,#schedulePrintOnly td{border:1px solid #ccd7ca;padding:4px;overflow-wrap:anywhere}#schedulePrintOnly th{background:#e6eee4!important;color:#18251c!important}#schedulePrintOnly thead{display:table-header-group}#schedulePrintOnly .schedule-print-page+.schedule-print-page{break-before:page}}</style></head>");
 html=html.replaceAll("'"+nativeOnly+"'","'openSchedulePrint()'");
 replace("'طباعة الانتظار','printCover()'","'طباعة الانتظار','openSchedulePrint()'");

 replace('</style></head>', '.assignment-alert{border-inline-start:4px solid #7B936F}.assignment-alert-warn{background:#fff4eb;border-inline-start-color:#a94322;color:#6b2817}.assignment-alert .toolbar{margin-bottom:0;gap:8px 16px;flex-wrap:wrap}.assignment-alert ul,#assignmentAlertDetails ul{margin:0;padding-inline-start:1.1em;text-align:start;min-width:9em}#assignmentAlertDetails .tablewrap{margin-bottom:12px}@media print{.assignment-alert{display:none!important}}</style></head>');
 replace("</div></section><div class=\"stats\">${stat('المعلمون',ts.length,'في الجدول')}","</div></section>${assignmentAlert()}<div class=\"stats\">${stat('المعلمون',ts.length,'في الجدول')}");
 replace("${legend()}<div class=\"tablewrap\"><table class=\"master\">","${dayFilter!=='all'?assignmentAlert(Number(dayFilter)):btn('تنبيهات الإسناد','openAssignmentAlert('+dayIndex(saudiDate())+')')}${stageDisplayBadge()}${legend()}${stageLegend(view)}<div class=\"tablewrap\"><table class=\"master\">");
 replace('&&t.slots[i]&&!t.slots[i].value&&!t.slots[i].note&&!covers.some', '&&!withdrawnThisPeriod(t.id,date,p)&&t.slots[i]&&!t.slots[i].value&&!t.slots[i].note&&!covers.some');
 replace("const date=absenceDate,task=coverTasks(date).find(x=>x.tid===tid&&x.p===p);if(!task)return toast('الحصة غير موجودة');", "const date=absenceDate,task=coverTasks(date).find(x=>x.tid===tid&&x.p===p);if(!task)return toast('الحصة غير موجودة');if(!task.cover&&priorWithdrawal(task,date)&&!openPeriodForReplacement(date,p))return toast('انتهى وقت الحصة؛ بقيت واقعة الانسحاب محفوظة دون إسناد بأثر رجعي.');");
 replace("if(date!==absenceDate||!coverCandidates(tid,p,date,data.covers.filter", "if(date!==absenceDate||(!task.cover&&priorWithdrawal(task,date)&&!openPeriodForReplacement(date,p))||!coverCandidates(tid,p,date,data.covers.filter");
 replace("${btn('واتساب',`whatsCover('${c.sub}')`)}", "${btn('واتساب',`whatsCover('${c.sub}')`)}${!c.completed?btn('رصد انسحاب',`recordAttendance(null,null,'${c.id}')`,'danger'):''}");
 replace("${btn('إلغاء الغياب',`removeAbsence('${a.id}')`,'danger')}", "${a.returned?'حضر أثناء الدوام':btn('إفادة غياب',`recordAttendance(null,null,null,'${a.id}')`)+(absenceDate<=saudiDate()?btn('تسجيل حضور المعلم',`openTeacherReturn('${a.id}')`,'primary'):'')+btn('إلغاء الغياب',`removeAbsence('${a.id}')`,'danger')}");
 replace("stat('الغائبون',abs.length)", "stat('لهم غياب مسجّل',abs.filter(a=>absencePeriods(a).length).length)");
 replace("data.absences.filter(a=>a.t===t.id).map(a=>a.date)", "data.absences.filter(a=>a.t===t.id&&absencePeriods(a).length).map(a=>a.date)");
 replace("<div class=\"small\">${btn('إدارة المراحل والفصول والمواد','openCatalogFromSlot()')}</div>", "<div class=\"small actions\">${btn('إدارة المراحل والفصول والمواد','openCatalogFromSlot()')}${isClass(s.value)&&!s.note?btn('رصد تأخر أو عدم دخول',`recordAttendance('${t.id}',${i})`):''}</div>");
 replace("function fairTable(){const s=", "function fairTable(){const withdrawals=withdrawalCounts(absenceDate),s=");
 replace("rows.map(({t,n})=>`<tr><td>${esc(t.name)}</td><td>${n.day}</td>", "rows.map(({t,n})=>`<tr><td>${esc(t.name)}${withdrawals.has(t.id)?'<br><small class=\"badge bad\">حادثة انسحاب · '+withdrawals.get(t.id)+'</small>':''}</td><td>${n.day}</td>");
 replace('function autoPlan(date=absenceDate){','function autoPlan(date=absenceDate){\n const first=firstOpenPeriod(date);');
 replace('  if(task.cover)continue;','  if(task.cover||task.p<first||priorWithdrawal(task,date)&&!openPeriodForReplacement(date,task.p))continue;');
 replace("reason:candidates.length?'البدلاء المتاحون بلغوا الحدود أو أُسندوا إلى حصص أخرى':'لا يوجد بديل متاح ضمن القيود'","reason:''");
 replace(' return {planned,unfilled:unfilled.sort', ' const combined=[...data.covers,...planned], reasons=new Map();\n for(const x of unfilled)if(!x.reason){if(!reasons.has(x.p))reasons.set(x.p,coverExplanation(x,date,combined));x.reason=reasons.get(x.p);}\n return {planned,unfilled:unfilled.sort');
 replace('لا يتغير أي إسناد قائم.</div>','لا يتغير أي إسناد قائم.${firstOpenPeriod(date)?\x60 يبدأ التوزيع من الحصة ${firstOpenPeriod(date)+1}؛ الحصص السابقة لا تتغير.\x60:\x27\x27}</div>');
 replace("if(!ts.length)return toast('لا يوجد بديل متاح ضمن القيود');","if(!ts.length)return toast(coverExplanation(task,date,pool));");
 replace('return `<section class="panel"><h2>إنشاء جدول دراسي آلي','return schoolSetup(g,cl,tot)+`<section class="panel"><h2>إنشاء جدول دراسي آلي');
 replace(" if(!g.rows.length)issues.push('أضف إسنادًا واحدًا على الأقل.');"," if(!g.rows.length)issues.push('أضف إسنادًا واحدًا على الأقل.');\n const missing=[...cl].filter(code=>!tot.c.has(code));if(missing.length)issues.push('أضف إسنادًا للفصول غير المكتملة: '+missing.join('، '));");
 replace("${btn('+ تسجيل غياب','addAbsence()','primary')}", "${btn('+ تسجيل غياب','addAbsence()','primary')}${btn('غياب طارئ','lateAbsence()')}");
 replace("${btn('تأكيد تنفيذ الجميع','markAllCovers()')}</div>", "${btn('تأكيد تنفيذ الجميع','markAllCovers()')}${btn('تقرير إقفال الشهر','openCloseout()')}</div>${firstOpenPeriod(absenceDate)?\x60<p class=\"small muted\">التوزيع الآلي لهذا التاريخ يبدأ من الحصة ${firstOpenPeriod(absenceDate)+1}. الإسنادات السابقة تبقى كما هي.</p>\x60:\x27\x27}");
 replace('</section>${fairTable()}`;', '</section>${pendingCoverage(tasks,absenceDate)}${teacherReturnJournal(absenceDate)}${attendanceJournal(absenceDate)}${fairTable()}`;');
 replace("x.cover?.completed?'منفذ':x.cover?'مسند':'متبقٍ'])}", "x.cover?.completed?'منفذ':x.cover?'مسند':'متبقٍ']).concat(teacherReturnRows().flatMap(a=>Array.isArray(a.returned.canceled)?a.returned.canceled.filter(c=>c.why==='return').map(c=>[String(c.p+1)+' · '+periodTime(c.p),c.classCode||'—',getT(a.t)?.name||'—',c.subName||'—','أُلغي لحضور المعلم']):[]))}");
 replace('function pdfCover(){\n const rows=coverReportRows(),chunks=[];', 'function pdfCover(report){\n const rows=report?.rows||coverReportRows(),chunks=[];');
 replace("for(let i=0;i<Math.max(1,rows.length);i+=13)chunks.push(rows.slice(i,i+13));const imgs=[];","for(const part of report?.groups||[{rows,subtitle:report?.subtitle}])for(let i=0;i<Math.max(1,part.rows.length);i+=13)chunks.push({rows:part.rows.slice(i,i+13),subtitle:part.subtitle});const imgs=[];");
 replace("const imgs=[];\n for(let pg=0;pg<chunks.length;pg++){const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=1130;", "const large=report?.paper==='a3',letter=report?.paper==='letter',pageW=letter?595.28:large?1190.55:842,pageH=letter?841.89:large?841.89:595,imgs=[];let pxW=1600,pxH=1130;if(large||letter){for(const part of (large?weeklyA3Parts(report):[report])){const canvas=letter?paintAttendanceLetter(part.letter,part.schoolMark):renderWeeklyA3(part);pxW=canvas.width;pxH=canvas.height;imgs.push(Uint8Array.from(atob(canvas.toDataURL('image/jpeg',0.96).split(',')[1]),c=>c.charCodeAt(0)));if(large){canvas.width=1;canvas.height=1;}}chunks.length=0;}\n for(let pg=0;pg<chunks.length;pg++){const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=1130;");
 replace("/MediaBox [0 0 842 595]","/MediaBox [0 0 '+pageW+' '+pageH+']");
 replace("/Subtype /Image /Width 1600 /Height 1130 /ColorSpace","/Subtype /Image /Width '+pxW+' /Height '+pxH+' /ColorSpace");
 replace("842 0 0 595 0 0 cm", "'+pageW+' 0 0 '+pageH+' 0 0 cm");
 replace("[headers,...chunks[pg]].entries()","[headers,...chunks[pg].rows].entries()");
 replace("ctx.fillText(data.school,1530,76,1450);","drawPrintLogo(ctx,1415,48,115);ctx.fillText(data.school,1383,76,1300);");
 replace("function shareCoverPDF(download=false){try{const file=pdfCover();","function shareCoverPDF(download=false){try{const logo=officialPrintLogo();if(!logo.complete||!logo.naturalWidth)await preparePrintLogo();const file=pdfCover();");
 replace("ctx.fillText('بيان حصص الانتظار',1530,124);","ctx.fillText(report?.title||'بيان حصص الانتظار',1383,124,1300);");
 replace("ctx.fillText('التاريخ: '+absenceDate+' | '+(data.days[dayIndex(absenceDate)]||''),1530,163);","ctx.fillText((chunks[pg].subtitle??report?.subtitle)||('التاريخ: '+absenceDate+' | '+(data.days[dayIndex(absenceDate)]||'')),1383,163,1300);");
 replace("const widths=[160,350,350,400,200],right=1530,headers=['الحصة','الفصل والمادة','المعلم الغائب','المعلم البديل','الحالة'];","const widths=report?.widths||[160,350,350,400,200],right=1530,headers=report?.headers||['الحصة','الفصل والمادة','المعلم الغائب','المعلم البديل','الحالة'];if(widths.length!==headers.length)throw Error('تعذر مطابقة أعمدة التقرير');");
 replace("ctx.fillText(String(row[j]||'—'),x-14,y+36,widths[j]-25);","ctx.font=(ri===0?'bold ':'')+'22px Arial';const raw=String(row[j]??'—'),room=widths[j]-18;const words=raw.split(/\\s+/);const lines=[];let line='';for(const word of words){const candidate=line?line+' '+word:word;if(line&&ctx.measureText(candidate).width>room){lines.push(line);line=word;}else line=candidate;}if(line)lines.push(line);if(lines.length>2)lines.splice(1,lines.length-1,lines.slice(1).join(' '));for(let k=0;k<lines.length;k++)ctx.fillText(lines[k],x-9,y+(lines.length===1?35:24+23*k),room);");
 replace("ctx.fillText('مسؤول الانتظار: ...........................      اعتماد الإدارة: ...........................',","ctx.fillText(report?.note||'مسؤول الانتظار: ...........................      اعتماد الإدارة: ...........................',");
 replace("ctx.fillText('جداول الذات | '+(pg+1)+' / '+chunks.length,1530,1100);","ctx.fillText('جدول الذات | صفحة '+(pg+1)+' من '+chunks.length,1530,1100);");
 replace('const xref=len,total=2+imgs.length*3;', "const info=report?.importable?3+imgs.length*3:0;if(info)obj(info,()=>write('<< /Keywords ('+report.importable+') >>'));const xref=len,total=2+imgs.length*3+(info?1:0);");
 replace(" /Root 1 0 R >>", " /Root 1 0 R'+(info?' /Info '+info+' 0 R':'')+' >>");
 replace("new File(parts,'انتظار-'+absenceDate+'.pdf'","new File(parts,report?.name||('انتظار-'+absenceDate+'.pdf')");
 replace("if(!download&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'بيان حصص الانتظار'});return}", "if(!download&&navigator.canShare?.({files:[file]})&&typeof navigator.share==='function'){try{await navigator.share({files:[file],title:'بيان حصص الانتظار'});return}catch(e){if(e.name==='AbortError')return}}");
 replace("dl(file.name,file,'application/pdf');if(!download)", "downloadScheduleFile(file);if(!download)");
 replace('function xlsxWorkbook(rows){','function xlsxWorkbook(rows,numeric=false){');
 replace('r.map((v,j)=>`<c r="${xlCol(j)}${i+1}" t="inlineStr"', 'r.map((v,j)=>numeric&&typeof v===\x27number\x27?`<c r="${xlCol(j)}${i+1}"><v>${v}</v></c>`:`<c r="${xlCol(j)}${i+1}" t="inlineStr"');
 const start=html.indexOf('function addAbsence(){'),end=html.indexOf('function removeAbsence(',start);
 if(start<0||end<0)throw Error('Missing absence editor');
 html=html.slice(0,start)+'const attendanceLetterAssets='+JSON.stringify({moe:attendanceLetterAssets.moe})+';\n'+additions+'\n'+lateEditor.toString().replace('function lateEditor(', 'function addAbsence(')+'\n'+html.slice(end);
 return html;
}

function lateEditor(late=false){
 const date=absenceDate, ts=data.teachers.filter(t=>!data.absences.some(a=>a.t===t.id&&a.date===date));
 if(!ts.length)return toast('لا يوجد معلم متاح للتسجيل');
 if(!syncLateDate(date))return toast('اختر يومًا دراسيًا');
 const current=firstOpenPeriod(date);
 const choices=Array.from({length:7},(_,p)=>[String(p),'الحصة '+(p+1)+' · '+periodTime(p)]);
 const checked=p=>late?p>=Math.max(2,current):true;
 const html=`<div class="field"><label for="absT">المعلم</label><select id="absT">${options(ts.map(t=>[t.id,t.name]),'')}</select></div>
 <div class="field"><label for="absReason">السبب / نوع الغياب</label><input id="absReason" maxlength="180"></div>
 ${late?`<div class="field"><label for="absFrom">بداية الغياب</label><select id="absFrom" onchange="setLatePeriods()">${options(choices,String(Math.max(2,current)))}</select></div><p class="notice">اختر الحصة التي بدأ عندها الغياب. التوزيع يحافظ على الإسنادات القائمة ويغطي الحصص المتبقية فقط.</p>`:''}
 <div class="field"><label>الحصص المشمولة (ألغ التحديد للغياب الجزئي)</label><div class="actions">${Array.from({length:7},(_,p)=>`<label><input type="checkbox" class="check" id="absP${p}" ${checked(p)?'checked':''}> ${p+1}</label>`).join('')}</div></div>`;
 openModal(late?'تسجيل غياب طارئ':'تسجيل غياب أو استئذان',html,()=>{
  const t=$('#absT').value,reason=$('#absReason').value.trim(),from=late?Number($('#absFrom').value):0;
  if(!syncLateDate(date)||!getT(t)||data.absences.some(a=>a.t===t&&a.date===date))throw Error('تغيرت بيانات اليوم؛ أعد فتح تسجيل الغياب');
  const periods=Array.from({length:7},(_,p)=>p).filter(p=>p>=from&&$('#absP'+p).checked);
  if(!periods.length)throw Error('حدد حصة واحدة على الأقل من بداية الغياب');
  const clashes=data.covers.filter(c=>c.date===date&&c.sub===t&&periods.includes(c.p));
  if(clashes.some(c=>c.completed))throw Error('ضمن الحصص المختارة انتظار منفذ لهذا المعلم. راجع بداية الغياب؛ لم يتغير أي إسناد.');
  if(clashes.length&&!confirm('المعلم الغائب مكلّف بانتظار في الحصص: '+clashes.map(c=>c.p+1).join('، ')+' ضمن مدة الغياب. هل تحفظ الغياب وتعيد هذه الحصص فقط إلى قائمة غير المغطاة؟ الإسنادات الأخرى تبقى كما هي.'))return false;
  const ids=new Set(clashes.map(c=>c.id));
  commit(late?'تسجيل غياب طارئ':'تسجيل غياب أو استئذان',()=>{
   data.absences.push({id:id(),date,t,reason,periods,...(late?{lateFrom:from}:{}),lessonSnapshot:clone(getT(t).slots.slice(dayIndex(date)*7,dayIndex(date)*7+7))});
   if(ids.size)data.covers=data.covers.filter(c=>!ids.has(c.id));
  });
  if(late)toast('تم تسجيل الغياب. استخدم «توزيع آلي عادل» لتغطية المتبقي.');
  return true;
 });
}
