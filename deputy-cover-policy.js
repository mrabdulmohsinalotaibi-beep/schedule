// Preparation only. Mount behind a verified school-scoped session and the
// authoritative owner's current local revision. A role from message data is never trusted.
export function createDeputyCoverPolicy({ownerState, coverCandidates, createCover, saveCover, now}){
 const allowedFields=new Set(['op','date','teacher','period','substitute','expectedCover']);
 const cleanId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
 const cleanDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
 function authorize(session,date){
  const state=ownerState();
  if(!session||session.role!=='cover-deputy'||!session.active||!cleanId(session.actor)||!cleanId(session.schoolId)||session.schoolId!==state.schoolId||
    !cleanDate(date)||!cleanDate(session.from)||!cleanDate(session.until)||date<session.from||date>session.until)throw Error('الصلاحية غير متاحة لهذا الجدول أو التاريخ.');
  const day=new Date(date+'T12:00:00Z').getUTCDay();
  if(day>4)throw Error('اختر يومًا دراسيًا.');
  return {day,state};
 }
 function periods(abs){
  return Array.isArray(abs.periods)?[...new Set(abs.periods.filter(p=>Number.isInteger(p)&&p>=0&&p<7))]:[0,1,2,3,4,5,6];
 }
 function snapshot(session,date){
  const {state,day}=authorize(session,date);
  const isClass=v=>typeof v==='string'&&(/^\d+\/\d+$/.test(v)||state.catalog?.classes?.some(x=>x.code===v));
  const byId=new Map(state.teachers.map(t=>[t.id,t]));
  const own=state.covers.filter(c=>c.date===date);
  const slotView=(s={})=>({classCode:isClass(s?.value)?s.value:'',subject:isClass(s?.value)?(s.subject||''):''});
  const absences=state.absences.filter(a=>a.date===date).map(a=>({teacher:a.t,periods:periods(a),returnedFrom:Number.isInteger(a.returned?.from)?a.returned.from:null}));
  const tasks=[];
  for(const a of state.absences.filter(x=>x.date===date)){
   const t=byId.get(a.t);if(!t)continue;
   for(const p of periods(a)){
    if(Number.isInteger(a.returned?.from)&&p>=a.returned.from)continue;
    const slot=a.lessonSnapshot?.[p]||t.slots[day*7+p], c=own.find(c=>c.t===t.id&&c.p===p);
    if(!isClass(slot?.value)&&!c)continue;
    tasks.push({teacher:t.id,period:p,classCode:c?.classCode||slot.value,subject:c?.subject||slot.subject||'',
     assignment:c?{id:c.id,substitute:c.sub,completed:c.completed===true}:null});
   }
  }
  return {school:state.school,date,teachers:state.teachers.map(t=>({id:t.id,name:t.name,slots:t.slots.slice(day*7,day*7+7).map(slotView)})),absences,tasks:tasks.sort((a,b)=>a.period-b.period)};
 }
 function change(session,m){
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).some(k=>!allowedFields.has(k))||
     !['assign','cancel'].includes(m.op)||!cleanId(m.teacher)||!Number.isInteger(m.period)||m.period<0||m.period>6||
     !(m.expectedCover===null||cleanId(m.expectedCover))||(m.op==='assign'?!cleanId(m.substitute):Object.hasOwn(m,'substitute')))throw Error('الإجراء غير متاح لوكيل المدرسة.');
  const {state}=authorize(session,m.date);
  const task=snapshot(session,m.date).tasks.find(x=>x.teacher===m.teacher&&x.period===m.period);
  if(!task||(task.assignment?.id??null)!==m.expectedCover||task.assignment?.completed)throw Error('تغيّر الإسناد أو تم تنفيذه؛ حدّث العرض.');
  if(!now(m.date,m.period))throw Error('انتهى وقت الحصة؛ لا يمكن تعديل الانتظار بأثر رجعي.');
  const pool=state.covers.filter(c=>c.id!==m.expectedCover);
  if(m.op==='cancel'&&!task.assignment)throw Error('لا يوجد إسناد لإلغائه.');
  if(m.op==='assign'&&!coverCandidates(m.teacher,m.period,m.date,pool).some(x=>x.t.id===m.substitute))throw Error('البديل لم يعد متاحًا لهذه الحصة.');
  const cover=m.op==='assign'?createCover({tid:task.teacher,p:task.period,value:task.classCode,subject:task.subject},m.substitute,m.date):null;
  // The adapter must persist only this change and append the verified actor to its audit event.
  return saveCover({previousId:m.expectedCover,date:m.date,teacher:m.teacher,period:m.period,cover,actor:session.actor});
 }
 return {snapshot,change};
}
