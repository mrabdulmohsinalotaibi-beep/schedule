export const deputyHTML=(logged,transport)=>{
 const body=logged?`<header><h1>متابعة الجدول والانتظار</h1><button id="logout" class="quiet">خروج</button></header><p id="connection" role="status">بانتظار فتح المشاركة على جهاز المالك</p>
 <label for="date">اليوم الدراسي</label><select id="date"></select><p>الجدول الأساسي للعرض فقط. لا تظهر بيانات التواصل أو الإفادات.</p><div id="data"></div>`:`<h1>دخول فريق المدرسة</h1><p>استخدم اسم المستخدم ورمز الدخول الذي أعطاك إياه المالك. إذا كان لديك كلمة مرور سابقة، لا تزال تعمل.</p><form id="login">
 <label for="username">اسم المستخدم</label><input id="username" autocomplete="username" dir="ltr" required minlength="3" maxlength="40">
 <label for="password">رمز الدخول أو كلمة المرور</label><input id="password" type="password" autocomplete="current-password" dir="ltr" required maxlength="128"><button>دخول</button></form><p id="status" role="status"></p>`;
 const js=logged?transport+'\n('+deputyApp.toString()+')();':'('+deputyLogin.toString()+')();';
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>فريق المدرسة | جدول الذات</title><style>*{box-sizing:border-box}body{font:16px system-ui,sans-serif;color:#22362a;background:#f5f6f0;margin:0;line-height:1.6}main{max-width:940px;margin:auto;padding:18px}header,.row{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap}section,form{border:1px solid #d1d9cc;border-radius:12px;padding:15px;margin:12px 0;background:white}h1{font-size:23px;margin:8px 0}h2{font-size:19px}label{display:block}input,select,button{font:inherit;min-height:44px;border-radius:8px;border:1px solid #879987;padding:7px 10px;max-width:100%;margin:4px 0}form input,form button{width:100%}button{color:white;background:#293e30;cursor:pointer}.quiet{color:#24382a;background:#ecf1e9}.tablewrap{overflow-x:auto}table{width:100%;border-collapse:collapse;min-width:540px}td,th{padding:6px;border:1px solid #dde4d8;text-align:start}@media(max-width:460px){main{padding:11px}.row{display:block}}</style><main>'+body+'</main><script>'+js+'</script>';
};
function deputyLogin(){
 const $=id=>document.getElementById(id),form=$('login'),status=$('status');
 form.addEventListener('submit',async ev=>{
  ev.preventDefault();const b=form.querySelector('button');b.disabled=true;
  try{
   const r=await fetch('/login/team/signin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:$('username').value,password:$('password').value})});
   $('password').value='';
   if(r.ok){location.replace('/login/team');return;}
   if(r.status===429){
    const minutes=Math.max(1,Math.ceil((Number(r.headers.get('Retry-After'))||900)/60));
    status.textContent=minutes>60?'محاولات كثيرة. جرّب لاحقًا أو اطلب من المدير إعادة ضبط الرمز.':'محاولات كثيرة. جرّب بعد '+new Intl.NumberFormat('ar-SA').format(minutes)+' دقيقة.';
   }else status.textContent='تعذّر الدخول. راجع اسم المستخدم ورمز الدخول أو كلمة المرور.';
  }catch{status.textContent='ما اكتمل الاتصال. جرّب مرة ثانية.';}
  finally{b.disabled=false;}
 });
}
function deputyApp(){
 const $=id=>document.getElementById(id), root=$('data');
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{timeZone:'Asia/Riyadh',weekday:'long',year:'numeric',month:'long',day:'numeric'});
 for(let offset=0;offset>=-7;offset--){
  const d=new Date(now+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);
  if(d.getUTCDay()<=4)$('date').add(new Option((offset===0?'اليوم · ':'')+hijri.format(d),d.toISOString().slice(0,10)));
 }
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const date=()=>$('date').value;
 let owner='', reqId='', busy=false, timer=null;
 const notify=m=>$('connection').textContent=m;
 function render(v){
  const names=new Map(v.teachers.map(t=>[t.id,t.name]));root.innerHTML='';
  const abs=v.absences.filter(a=>a.periods.length||a.returnedFrom!=null);
  const top=document.createElement('section');
  top.innerHTML='<h2>'+esc(v.school)+'</h2><p>سجلات الغياب والعودة: '+abs.length+' · حصص الانتظار: '+v.tasks.length+'</p>'+
   abs.map(t=>'<div>'+esc(names.get(t.teacher))+' · الغياب: '+esc(t.periods.map(p=>p+1).join('، ')||'—')+
    (t.returnedFrom!=null?' · عاد من الحصة '+esc(t.returnedFrom+1):'')+'</div>').join('');
  root.append(top);
  const panel=document.createElement('section');panel.innerHTML='<h2>توزيع الانتظار</h2>';root.append(panel);
  if(!v.tasks.length)panel.append('ما فيه حصص انتظار لهذا اليوم.');
  for(const task of v.tasks){
   const row=document.createElement('div');row.className='row';
   const label=document.createElement('p');label.textContent='الحصة '+(task.period+1)+' · '+task.classCode+' · '+task.subject+' · '+(names.get(task.teacher)||'المعلم');
   row.append(label);panel.append(row);
   if(task.assignment?.completed){row.append('منفّذ: '+(names.get(task.assignment.substitute)||''));continue;}
   if(task.closed){row.append(task.assignment?'مسند: '+(names.get(task.assignment.substitute)||''):'انتهى وقت الحصة');continue;}
   const box=document.createElement('div'), sel=document.createElement('select');
   sel.setAttribute('aria-label','البديل للحصة '+(task.period+1));sel.append(new Option('اختر البديل',''));
   for(const id of task.candidates||[]){const o=new Option(names.get(id)||'البديل',id);sel.add(o);}
   if(task.assignment){if(!Array.from(sel.options).some(o=>o.value===task.assignment.substitute))sel.add(new Option(names.get(task.assignment.substitute)||'البديل الحالي',task.assignment.substitute));sel.value=task.assignment.substitute;}
   const args={date:v.date,teacher:task.teacher,period:task.period,expectedCover:task.assignment?.id??null};
   const action=(name,run)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=run;box.append(b);};
   box.append(sel);action('إسناد',()=>{if(sel.value)void request('change',{op:'assign',substitute:sel.value,...args})});
   if(task.assignment)action('إلغاء الإسناد',()=>{if(confirm('إلغاء تكليف الانتظار لهذه الحصة؟'))void request('change',{op:'cancel',...args})});
   row.append(box);
  }
  const sched=document.createElement('section');
  sched.innerHTML='<h2>جدول اليوم للعرض فقط</h2><div class="tablewrap"><table><thead><tr><th>المعلم</th>'+Array.from({length:7},(_,i)=>'<th>'+(i+1)+'</th>').join('')+
   '</tr></thead><tbody>'+v.teachers.map(t=>'<tr><th>'+esc(t.name)+'</th>'+t.slots.map(s=>'<td>'+esc(s.classCode||'—')+(s.subject?'<br><small>'+esc(s.subject)+'</small>':'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  root.append(sched);
 }
 async function request(kind,input={}){
  if(!owner||busy)return;
  busy=true;reqId=crypto.randomUUID();
  try{
   const n=await peer.send({kind,rid:reqId,date:date(),...input},owner);
   if(!n)throw Error('closed');
   timer=setTimeout(()=>{busy=false;notify('ما وصل الرد. اضغط تحديث أو اطلب من المالك إعادة فتح المشاركة.');},9000);
  }catch{busy=false;notify('انقطع الاتصال بجهاز المالك.');}
 }
 const peer=createSchedulePeerSync({endpoint:'/login/team/signal',
  onPeer:(id,up)=>{if(up){owner=id;notify('متصل بجهاز المالك');void request('view');}
   else if(owner===id){owner='';root.replaceChildren();busy=false;clearTimeout(timer);notify('انقطع الاتصال بجهاز المالك.');}},
  onMessage:(m,id)=>{if(id!==owner||m?.rid!==reqId)return;clearTimeout(timer);busy=false;
   if(m.error){notify(m.error);return;}if(m.view?.date===date()){notify(m.saved?'تم حفظ الإسناد':'متصل بجهاز المالك');render(m.view);}},
  onStatus:s=>{if(s==='auth-required'){root.replaceChildren();notify('انتهت الجلسة أو أُلغيت الصلاحية.');}else if(s==='unsupported')notify('متصفحك ما يدعم الاتصال المباشر.');}
 });
 $('date').addEventListener('change',()=>{clearTimeout(timer);busy=false;root.replaceChildren();void request('view')});
 const refresh=document.createElement('button');refresh.textContent='تحديث العرض';refresh.onclick=()=>void request('view');$('date').after(refresh);
 $('logout').onclick=async()=>{peer.stop();await fetch('/login/team/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});location.replace('/login/team');};
 addEventListener('pagehide',()=>peer.stop());
 peer.start();
}
