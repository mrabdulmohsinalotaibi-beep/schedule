export function installDeputyOwner(html,policy){
 const source=policy.toString()+'\n'+ownerFunctions.toString().split('\n').slice(1,-1).join('\n');
 const anchor='function reconcileSchedule(';
 if(!html.includes(anchor))throw Error('Missing local schedule editor');
 return html.replace(anchor,()=>source+'\n'+anchor);
}
function ownerFunctions(){
 let deputyLink=null;
 function deputyStop(){
  if(deputyLink){deputyLink.transport.stop();deputyLink=null;}
 }
 async function teamPost(op,body={}){
  const r=await fetch('/login/team/admin/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok){let info={};try{info=await r.json()}catch{};throw Error(({form:'أدخل اسم الشخص واسم مستخدم لاتيني من ٣ أحرف على الأقل.',pin:'اختر رمزًا من ٦ أرقام بدون أرقام متكررة كلها أو تسلسل سهل.',account:'اسم المستخدم موجود أو تغيّر الحساب.',limit:'بلغت الحد الحالي للحسابات.'}[info.error])||'تعذّر تنفيذ طلب إدارة الصلاحية. ادخل بحساب المالك مرة أخرى.');}
  return r.json();
 }
 function deputySharingLabel(){
  const el=$('#deputySharing');
  if(el)el.textContent=deputyLink?'المشاركة مفتوحة لهذا الجدول لدى '+deputyLink.label+'. أبقِ الصفحة مفتوحة.':'المشاركة متوقفة. لا يستطيع الوكيل فتح بيانات الجدول حتى تشغّلها.';
 }
 function deputyCanShare(){
  return localMode.sealed===true&&!!localRecord&&writableHere()&&!conflict&&!migrationBusy;
 }
 function currentDeputyPortfolio(){return typeof portfolioId==='string'?portfolioId:'primary';}
 function runDeputyLink(actor,label){
  if(!deputyCanShare())return toast('أكمل نقل الجدول للحفظ المحلي أولًا، وتأكد من فتحه دون تعارض.');
  deputyStop();
  const schoolId=currentDeputyPortfolio(), ctx={actor,label,schoolId,transport:null};
  const still=()=>deputyLink===ctx&&deputyCanShare()&&currentDeputyPortfolio()===schoolId;
  const rules=createDeputyCoverPolicy({
   ownerState:()=>({...data,schoolId}),coverCandidates,coverCounts,createCover:makeCover,now:openPeriodForReplacement,
   saveCover:v=>{
    if(!still()||dirty||saving)throw Error('الحفظ جاري أو تغيّر الجدول. جرّب مرة ثانية.');
    commit('انتظار بواسطة '+ctx.label,()=>{if(v.previousId)data.covers=data.covers.filter(c=>c.id!==v.previousId);if(v.cover)data.covers.push(v.cover);});
   }
  });
  const transport=createSchedulePeerSync({
   endpoint:'/login/team/admin/signal?account='+encodeURIComponent(actor),
   onStatus:s=>{if(s==='auth-required'&&deputyLink===ctx){deputyStop();deputySharingLabel();toast('توقفت مشاركة فريق المدرسة.');}},
   onMessage:async(m,from)=>{
    if(!still()){deputyStop();return;}
    if(!m||typeof m!=='object'||typeof m.rid!=='string'||! /^[a-f0-9-]{36}$/.test(m.rid)||!['view','change'].includes(m.kind)||typeof m.date!=='string')return;
    let principal;
    try{principal=await teamPost('check',{actor,peer:from,ownerPeer:transport.id});}catch{return;}
    if(!still()||principal.actor!==actor)return;
    // Only the selected table and today's duties. No archive, export, or original data feed.
    const today=saudiDate(),s={role:'cover-deputy',active:true,actor,schoolId,from:dateAdd(today,-7),until:today};
    let result;
    try{
     if(m.kind==='change'){
      if(!m.op||Object.keys(m).some(k=>!['kind','rid','op','date','teacher','period','substitute','expectedCover'].includes(k)))throw Error('الإجراء غير متاح.');
      const {kind,rid,...action}=m;rules.change(s,action);
      const until=Date.now()+6000;
      while((dirty||saving)&&Date.now()<until)await new Promise(r=>setTimeout(r,60));
      if(!still()||dirty||saving||conflict)throw Error('لم يتأكد الحفظ بعد. حدّث العرض ولا تكرر الإسناد فورًا.');
     }
     const v=rules.snapshot(s,m.date);
     const tasks=v.tasks.map(t=>{
      const closed=m.date!==today||!openPeriodForReplacement(m.date,t.period);
      return {...t,closed,candidates:closed||t.assignment?.completed?[]:coverCandidates(t.teacher,t.period,m.date,data.covers.filter(c=>c.id!==t.assignment?.id)).map(x=>x.t.id)};
     });
     result={rid:m.rid,view:{...v,tasks},saved:m.kind==='change'};
    }catch(e){result={rid:m.rid,error:e.message||'ما اكتمل الطلب.'};}
    if(still())void transport.send(result,from).catch(()=>{});
   }
  });
  ctx.transport=transport;deputyLink=ctx;transport.start();deputySharingLabel();
 }
 async function loadDeputyAccounts(){
  const el=$('#deputyAccounts');if(!el)return;
  try{
   const {accounts}=await teamPost('list');
   if(!el.isConnected)return;
   el.innerHTML=accounts.length?table(['الاسم','اسم المستخدم','الحالة','إدارة'],accounts.map(u=>'<tr><td>'+esc(u.label)+'</td><td dir="ltr">'+esc(u.username)+'</td><td>'+(u.active?'نشط':'موقوف')+'</td><td><div class="rowactions">'+
     (u.active?'<button type="button" data-deputy-share="'+esc(u.actor)+'">فتح المشاركة</button><button type="button" data-deputy-revoke="'+esc(u.actor)+'">إيقاف الحساب</button>':'')+
     '<button type="button" data-deputy-reset="'+esc(u.actor)+'">تغيير كلمة المرور</button></div></td></tr>').join('')):'<p>ما فيه حسابات للفريق.</p>';
   for(const a of accounts){
    el.querySelector('[data-deputy-share="'+a.actor+'"]')?.addEventListener('click',()=>runDeputyLink(a.actor,a.label));
    el.querySelector('[data-deputy-revoke="'+a.actor+'"]')?.addEventListener('click',async()=>{
     if(!confirm('إيقاف حساب '+a.label+' وإنهاء جلسة دخوله؟'))return;
     if(deputyLink?.actor===a.actor)deputyStop();
     try{await teamPost('revoke',{actor:a.actor});void loadDeputyAccounts();deputySharingLabel();}catch(e){toast(e.message);}
    });
    el.querySelector('[data-deputy-reset="'+a.actor+'"]')?.addEventListener('click',()=>editDeputyAccount(a));
   }
  }catch(e){if(el.isConnected)el.textContent=e.message;}
 }
 function editDeputyAccount(a){
  openModal(a?'تغيير رمز دخول الحساب':'إضافة حساب لفريق المدرسة',
   '<p class="small">الصلاحية لهذا الحساب: متابعة الجدول والغياب وتوزيع الانتظار، بدون تعديل الجدول الأساسي.</p>'+
   '<div class="field"><label for="depLabel">اسم الشخص</label><input id="depLabel" maxlength="80" value="'+esc(a?.label||'')+'"></div>'+
   '<div class="field"><label for="depUser">اسم المستخدم</label><input id="depUser" maxlength="40" dir="ltr" autocomplete="off" '+(a?'readonly ':'')+'value="'+esc(a?.username||'')+'"></div>'+
   '<div class="field"><label for="depPass">رمز الدخول</label><input type="password" id="depPass" inputmode="numeric" minlength="6" maxlength="6" autocomplete="new-password" dir="ltr"><small>٦ أرقام. لن يظهر الرمز بعد حفظه.</small></div>',
   ()=>false);
  const modal=$('#modal'), save=$('#apply');
  save.onclick=async()=>{
   save.disabled=true;const pass=$('#depPass');
   try{
    if(!/^[0-9٠-٩۰-۹]{6}$/.test(pass.value))throw Error('أدخل رمزًا من ٦ أرقام.');
    await teamPost('save',{mode:a?'reset':'create',username:$('#depUser').value,label:$('#depLabel').value,password:pass.value});
    pass.value='';if(a&&deputyLink?.actor===a.actor)deputyStop();
    if(modal.isConnected)openDeputyAccounts();
   }catch(e){if(pass.isConnected)$('#modalError').textContent=e.message;}
   finally{save.disabled=false;}
  };
 }
 function openDeputyAccounts(){
  openModal('صلاحيات فريق المدرسة','<p class="small">أنشئ حسابًا لكل شخص. يُشارك جدول اليوم من جهازك مباشرة، بدون رفع نسخة جديدة من الجدول إلى السحابة.</p>'+
  '<p id="deputySharing" role="status"></p><div class="actions"><button id="deputyAdd" type="button">إضافة حساب</button><button id="deputyStop" type="button">إيقاف المشاركة</button><a href="/login/team" target="_blank" rel="noopener noreferrer">صفحة دخول الفريق</a></div><div id="deputyAccounts" aria-live="polite"></div>',()=>true);
  $('#apply').textContent='إغلاق';
  $('#deputyAdd').onclick=()=>editDeputyAccount(null);
  $('#deputyStop').onclick=()=>{deputyStop();deputySharingLabel();};
  deputySharingLabel();void loadDeputyAccounts();
 }
 addEventListener('pagehide',deputyStop);
}
