// The root stays the original schedule; alternate IDs are independent snapshots.
// Only the selected ID is device/tab UI state. Editing one never projects it over another.
export function validateSchedulePortfolio(value,validateBody){
 const portfolio=value?.schedulePortfolio;
 if(portfolio===undefined)return true;
 if(!portfolio||Object.getPrototypeOf(portfolio)!==Object.prototype||typeof portfolio.primaryLabel!=='string'||!portfolio.primaryLabel.trim()||portfolio.primaryLabel.length>70)return false;
 const tables=portfolio.tables;
 if(!tables||Object.getPrototypeOf(tables)!==Object.prototype||Object.keys(tables).length>9)return false;
 return Object.entries(tables).every(([id,entry])=>/^table-[a-f0-9-]{36}$/.test(id)&&entry&&typeof entry.name==='string'&&entry.name.trim()&&entry.name.length<=70&&entry.data?.schedulePortfolio===undefined&&validateBody(entry.data));
}

function portfolioClient(){
 const allBackupFormat='athat-schedule-all-tables-v1';
 function backupFilename(kind='single',ext='athat'){
  const time=new Date().toISOString().slice(11,19).replaceAll(':','');
  if(kind==='all')return 'جدول-الذات-جميع-الجداول-'+saudiDate()+'-'+time+'.'+ext;
  const name=activeScheduleLabel().replace(/[\u0000-\u001f<>:"/\\|?*]/g,' ').trim().slice(0,50)||'جدول';
  const suffix=portfolioId==='primary'?'رئيسي':portfolioId.slice(-8);
  return 'جدول-الذات-'+name+'-'+suffix+'-'+saudiDate()+'-'+time+'.'+ext;
 }
 function downloadAllTables(){
  const envelope=clone(envelopeFromActive());
  void encryptedBackup({format:allBackupFormat,envelope},backupFilename('all'));
 }
 function portfolioEntries(root){
  const box=portfolioMeta(root);
  return [['primary',box.primaryLabel,scheduleBody(root)],...Object.entries(box.tables).map(([id,t])=>[id,t.name,t.data])];
 }
 function reviewPortableTables(file,filename){
  const root=file?.envelope;
  if(file?.format!==allBackupFormat||!root||!safeImportData(root)||!validateSchedulePortfolio(root,safeImportData)||!portfolioFits(root))throw Error('نسخة الجداول غير صالحة أو تتجاوز سعة الحفظ');
  const fresh=typeof writableHere==='function'&&!localRecord;
  if(fresh&&(!localMode.sealed||!localVault||migrationBusy))throw Error('أكمل إعداد الحفظ المحلي قبل استعادة كل الجداول');
  if(!fresh&&!canChangePortfolio())return;
  if(!fresh&&typeof writableHere==='function'&&localRecord?.pending)throw Error('حل اختلاف نسختي الجهازين قبل استعادة ملف الجداول');
  const current=fresh?null:envelopeFromActive(),before=JSON.stringify(current);
  const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  const currentIds=new Map(current?portfolioEntries(current).map(([id,,d])=>[id,canonical(d)]):[]);
  const labels=new Set(current?portfolioEntries(current).map(([,label])=>label):[]);
  const cfg=current?portfolioMeta(current):emptyPortfolio(),tables={...cfg.tables};
  let inserts=0;
  function uniqueCopyName(label){
   if(!labels.has(label)){labels.add(label);return label}
   let n=1,candidate;
   do{const tail=' · من النسخة'+(n>1?' '+n:'');candidate=label.slice(0,70-tail.length)+tail;n++}while(labels.has(candidate));
   labels.add(candidate);return candidate;
  }
  const list=portfolioEntries(root).map(([id,label,body])=>{
   const same=currentIds.has(id)&&currentIds.get(id)===canonical(body);
   if(current&&!same){
    const nextId=(id!=='primary'&&!currentIds.has(id))?id:'table-'+crypto.randomUUID();
    tables[nextId]={name:uniqueCopyName(label),data:body};inserts++;
   }
   return [label,body.teachers.length,body.absences.length,body.covers.length+(body.archivedCovers||[]).length,same?'موجود كما هو':fresh?'استعادة':'إضافة كجدول مستقل'];
  });
  const next=fresh?root:{...current,schedulePortfolio:{primaryLabel:cfg.primaryLabel,tables}};
  if(!validateSchedulePortfolio(next,safeImportData)||!portfolioFits(next))throw Error('لا تتسع كل الجداول هنا. استخدم نسخة من جدول واحد؛ لم يتغير شيء.');
  const dlg=$('#modal');
  openModal('معاينة استعادة جميع الجداول',`<div class="notice">${fresh?'الاستعادة تحمّل كل الجداول إلى هذا الجهاز.':'تُضاف الجداول المختلفة دون استبدال أي جدول موجود.'}</div><p class="small muted">${esc(filename)}</p>${table(['الجدول','المعلمون','الغياب','الانتظار الحالي والسابق','العملية'],list.map(row=>'<tr>'+row.map(v=>'<td>'+esc(String(v))+'</td>').join('')+'</tr>').join(''))}${fresh||inserts?`<label><input id="confirmPortfolioRestore" class="check" type="checkbox"> أوافق على ${fresh?'استعادة':'إضافة'} الجداول المعروضة</label>`:'<p>كل الجداول موجودة بنفس البيانات. لا يلزم إجراء.</p>'}`,()=>{
   if(!fresh&&!inserts)return true;
   if(!$('#confirmPortfolioRestore').checked)throw Error('حدد الموافقة أولًا');
   if(fresh){
    const apply=$('#apply');apply.disabled=true;
    void deferPeer(async()=>{
     try{
      if(localRecord||!localMode.sealed||migrationBusy)throw Error('ظهر جدول على الجهاز قبل الاستعادة؛ أعد المعاينة');
      await persistLocal(makeLocalState(next,next));
      dlg.close();displayLocal();sendSaved();toast('استعدت جميع الجداول على الجهاز');
     }catch(e){$('#modalError').textContent=e.message;apply.disabled=false}
    });
    return false;
   }
   if(!canChangePortfolio()||(typeof writableHere==='function'&&localRecord?.pending)||JSON.stringify(envelopeFromActive())!==before)throw Error('تغيرت الجداول؛ أعد المعاينة');
   // Legacy keeps its usual prior-revision snapshot; local persistence retains its existing backups.
   installScheduleEnvelope(next,portfolioOriginal,portfolioId);save();render();toast('تمت إضافة الجداول دون استبدال الموجود');
   return true;
  });
  $('#apply').textContent=fresh?'استعادة جميع الجداول':inserts?'إضافة الجداول':'إغلاق';
 }

 let portfolioRoot=null,portfolioOriginal=null,portfolioId='primary';
 const portfolioCap=typeof writableHere==='function'?1600000:1499900;
 const portfolioHeadKey='athat-schedule-selected-table-v1';
 function portfolioSelected(){
  try{return sessionStorage.getItem(portfolioHeadKey)||'primary'}catch{return 'primary'}
 }
 function rememberPortfolio(id){try{sessionStorage.setItem(portfolioHeadKey,id)}catch{}}
 function scheduleBody(root){const {schedulePortfolio,...body}=root;return body}
 function emptyPortfolio(){return {primaryLabel:'الجدول الرئيسي',tables:{}}}
 function portfolioMeta(root=portfolioRoot){return root?.schedulePortfolio||emptyPortfolio()}
 function activeScheduleLabel(){const box=portfolioMeta();return portfolioId==='primary'?box.primaryLabel:box.tables[portfolioId]?.name||'جدول آخر'}
 function envelopeFromActive(){
  const part=scheduleBody(data);
  if(!portfolioRoot)return part;
  if(portfolioId==='primary')return portfolioRoot.schedulePortfolio?{...part,schedulePortfolio:portfolioRoot.schedulePortfolio}:part;
  const box=portfolioMeta(),entry=box.tables[portfolioId];
  if(!entry)throw Error('الجدول المحدد غير موجود');
  return {...portfolioRoot,schedulePortfolio:{...box,tables:{...box.tables,[portfolioId]:{...entry,data:part}}}};
 }
 function portfolioFits(x){return new TextEncoder().encode(JSON.stringify(x)).length<=portfolioCap;}
 function installScheduleEnvelope(root,original,selected=portfolioSelected()){
  if(!validateSchedulePortfolio(root,safeImportData))throw Error('تعذر التحقق من بيانات الجداول');
  const box=portfolioMeta(root);
  portfolioRoot=clone(root);portfolioOriginal=clone(original||root);
  portfolioId=Object.hasOwn(box.tables,selected)?selected:'primary';
  data=clone(portfolioId==='primary'?scheduleBody(root):box.tables[portfolioId].data);
  seed=clone(portfolioId==='primary'?scheduleBody(portfolioOriginal):data);
  rememberPortfolio(portfolioId);
  undoStack=[];redoStack=[];generationDraft=null;swap=null;
 }
 function canChangePortfolio(){
  if(dirty||saving||conflict||(typeof writableHere==='function'&&!writableHere())){
   toast('انتظر اكتمال الحفظ أو حل تعارض الأجهزة قبل تبديل الجداول.');return false;
  }
  return true;
 }
 function chooseSchedulePortfolio(id){
  if(!canChangePortfolio())return;
  const root=envelopeFromActive();
  if(id!=='primary'&&!Object.hasOwn(portfolioMeta(root).tables,id))return toast('الجدول غير موجود');
  $('#modal').close();
  installScheduleEnvelope(root,portfolioOriginal,id);
  teacherFilter='';classFilter='';absenceDate=saudiDate();coverFilter='';genTeacher='';genClass='';
  go('master');
 }
 function portfolioBanner(){
  if(!portfolioRoot)return '';
  return `<div class="schedule-portfolio-bar"><span>الجدول المفتوح: <strong>${esc(activeScheduleLabel())}</strong></span>${btn('إدارة الجداول','openSchedulePortfolio()')}</div>`;
 }
 function openSchedulePortfolio(){
  const meta=portfolioMeta(),list=[['primary',meta.primaryLabel],...Object.entries(meta.tables).map(([id,e])=>[id,e.name])];
  const rows=list.map(([id,name])=>`<tr><td>${esc(name)}</td><td>${id===portfolioId?'مفتوح الآن':btn('فتح الجدول',`chooseSchedulePortfolio('${id}')`)}</td></tr>`).join('');
  openModal('إدارة الجداول',`<p class="small muted">كل جدول مستقل بحصصه وغيابه وانتظاره. اختيار جدول آخر لا يغيّر جداولك الأخرى.</p>${table(['اسم الجدول','الحالة'],rows)}<div class="actions">${btn('+ جدول جديد','editSchedulePortfolio(false)','primary')}${btn('تغيير اسم الجدول المفتوح','editSchedulePortfolio(true)')}</div>`,()=>true);
  $('#apply').textContent='إغلاق';
 }
 function editSchedulePortfolio(rename){
  if(!canChangePortfolio())return;
  const root=envelopeFromActive(),meta=portfolioMeta(root);
  if(!rename&&Object.keys(meta.tables).length>=9)return toast('الحد الحالي عشرة جداول، بما فيها الجدول الرئيسي.');
  openModal(rename?'تغيير اسم الجدول':'إنشاء جدول جديد',`<div class="field"><label for="portfolioName">اسم الجدول</label><input id="portfolioName" maxlength="70" value="${rename?esc(activeScheduleLabel()):''}" placeholder="مثال: الفصل الدراسي الثاني"></div>${rename?'':`<div class="field"><label for="portfolioMode">بداية الجدول</label><select id="portfolioMode"><option value="blank-classes">نفس المعلمين والفصول، بدون حصص</option><option value="copy">نسخ الحصص من الجدول المفتوح</option><option value="empty">فارغ تمامًا</option></select></div><p class="small muted">لا يُنسخ الغياب أو الانتظار أو أرشيف الجدول السابق.</p>`}`,()=>{
   if(!canChangePortfolio())return false;
   const name=$('#portfolioName').value.trim();
   if(!name||name.length>70)throw Error('أدخل اسمًا للجدول');
   const entries=[['primary',meta.primaryLabel],...Object.entries(meta.tables).map(([id,v])=>[id,v.name])];
   if(entries.some(([id,label])=>label===name&&(!rename||id!==portfolioId)))throw Error('الاسم موجود، اختر اسمًا مختلفًا');
   const tables={...meta.tables};
   let id=portfolioId,primaryLabel=meta.primaryLabel;
   if(rename){
    if(id==='primary')primaryLabel=name;
    else tables[id]={...tables[id],name};
   }else{
    id='table-'+crypto.randomUUID();
    const mode=$('#portfolioMode').value,empty=mode==='empty';
    const next={version:1,school:data.school,days:clone(data.days),periods:data.periods,settings:clone(data.settings),teachers:[],absences:[],covers:[],archivedCovers:[],history:[]};
    if(!empty){
     next.catalog=catalog();next.teachers=clone(data.teachers);
     if(data.coverSettings)next.coverSettings=clone(data.coverSettings);
     for(const t of next.teachers){delete t.coverBlocks;if(mode!=='copy')t.slots=Array.from({length:35},blankSlot);}
     if(mode==='copy'&&data.generator)next.generator=clone(data.generator);
    }
    next.history=[{time:new Date().toISOString(),label:'إنشاء جدول مستقل'}];
    tables[id]={name,data:next};
   }
   const updated={...root,schedulePortfolio:{primaryLabel,tables}};
   if(!portfolioFits(updated))throw Error('حجم الجداول يتجاوز حد الحفظ. جرب إنشاء جدول فارغ.');
   installScheduleEnvelope(updated,portfolioOriginal,id);
   teacherFilter='';classFilter='';absenceDate=saudiDate();coverFilter='';genTeacher='';genClass='';
   save();go('master');toast(rename?'تم تغيير اسم الجدول':'تم إنشاء جدول مستقل');
   return true;
  });
 }
 function scheduleRestoreTarget(next,stored){
  if(!next||typeof next!=='object'||!validateSchedulePortfolio(next,safeImportData))return null;
  const box=next.schedulePortfolio;
  if(!box)return stored&&portfolioId!=='primary'?null:next;
  if(portfolioId==='primary')return scheduleBody(next);
  return Object.hasOwn(box.tables,portfolioId)?box.tables[portfolioId].data:null;
 }
}
function injectBody(fn){const x=fn.toString();return x.slice(x.indexOf('{')+1,x.lastIndexOf('}'));}
export function enhanceSchedulePortfolio(html,local){
 const replace=(a,b)=>{if(!html.includes(a))throw Error('Schedule portfolio anchor missing: '+a.slice(0,70));html=html.replace(a,()=>b)};
 replace('</style></head>','.schedule-portfolio-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border:1px solid #dce6d5;border-radius:10px;background:#f3f6ef;padding:8px 12px;margin-bottom:12px}.schedule-portfolio-bar strong{overflow-wrap:anywhere}@media print{.schedule-portfolio-bar{display:none!important}}</style></head>');
 replace("$('#content').innerHTML=({dashboard", "$('#content').innerHTML=portfolioBanner()+({dashboard");
 replace('function resetSeed(){restorePreview(seed,','function resetSeed(){if(portfolioId!==\x27primary\x27)return toast(\x27نسخة الاستيراد الأصلية تخص الجدول الرئيسي.\x27);restorePreview(seed,');
 replace('function restorePreview(next,label){if(!safeImportData(next))', 'function restorePreview(next,label,stored=false){next=scheduleRestoreTarget(next,stored);if(!next)return toast(\x27هذه النسخة لا تحتوي على الجدول المفتوح؛ لم يتغير أي جدول.\x27);if(!safeImportData(next))');
 replace("openModal('معاينة الاستعادة',", "openModal('معاينة الاستعادة · '+esc(activeScheduleLabel()),");
 replace("'تحميل نسخة مشفرة','encryptedBackup()','primary'", "'نسخة مشفرة من الجدول المفتوح','encryptedBackup()'");
 replace("${btn('نسخة مشفرة من الجدول المفتوح','encryptedBackup()')}", "${btn('نسخة مشفّرة لجميع الجداول','downloadAllTables()','primary')}${btn('نسخة مشفرة من الجدول المفتوح','encryptedBackup()')}");
 replace("'تحميل JSON غير مشفر','backup()'", "'JSON للجدول المفتوح (غير مشفّر)','backup()'");
 replace("'جداول الذات - نسخة '+new Date().toISOString().slice(0,10)+'.json'", "backupFilename('single','json')");
 replace("'جداول الذات - '+saudiDate()+'.athat'", "filename");
 replace('الاستعادة تستبدل البيانات الحالية بالكامل.', 'الاستعادة تستبدل الجدول المفتوح فقط. الجداول الأخرى تبقى كما هي.');
 replace('restorePreview(result.data,result.label)', 'restorePreview(result.data,result.label,true)');
 const insert=validateSchedulePortfolio.toString()+'\n'+injectBody(portfolioClient);
 if(local){
  replace('async function encryptedBackup(payload=data)', "async function encryptedBackup(payload=data,filename=backupFilename(payload?.schedulePortfolio?'all':'single'))");
  replace('next=await decryptBackup(next);if(next&&!localRecord)', 'next=await decryptBackup(next);if(next?.format===allBackupFormat){reviewPortableTables(next,f.name);return;}if(next&&!localRecord)');
  replace('seed=cleanClone(localRecord.original||localRecord.data);data=cleanClone(localRecord.data);undoStack=[];redoStack=[];generationDraft=null;swap=null;','installScheduleEnvelope(localRecord.data,localRecord.original||localRecord.data);');
  replace('const snapData=cleanClone(data),old=localRecord;', 'const snapData=cleanClone(envelopeFromActive()),old=localRecord;');
  replace('return safeImportData(v)&&bytesIn(v)<=LOCAL_PEER_DATA_CAP', 'return safeImportData(v)&&validateSchedulePortfolio(v,safeImportData)&&bytesIn(v)<=LOCAL_PEER_DATA_CAP');
  replace('  const key=path.at(-1),kind=path[0];','  if(path[0]===\x27schedulePortfolio\x27&&path[1]===\x27tables\x27&&path[3]===\x27data\x27&&path.length===4&&[a,b,c].every(plain)){const nested=reconcileSchedule(a,b,c);if(nested.conflicts){for(const p of nested.conflicts)conflicts.push([...path,...p]);return b;}return nested.data;}\n  const key=path.at(-1),kind=path[0];');
  replace("renderLocalStart();void startLocalSchedule();\n</script>",insert+"\nrenderLocalStart();void startLocalSchedule();\n</script>");
 }else{
  replace('async function encryptedBackup(){', 'async function encryptedBackup(payload=data,filename=backupFilename()){');
  replace('key,new TextEncoder().encode(JSON.stringify(data)))', 'key,new TextEncoder().encode(JSON.stringify(payload)))');
  replace("if(next?.format==='athat-schedule-encrypted-v1')next=await decryptBackup(next);", "if(next?.format==='athat-schedule-encrypted-v1'){next=await decryptBackup(next);if(next?.format===allBackupFormat){reviewPortableTables(next,f.name);return;}}");
  replace("const seed=JSON.parse(","let seed=JSON.parse(");
  replace('const body=JSON.stringify({revision,data});','const body=JSON.stringify({revision,data:envelopeFromActive()});');
  replace("render();\n</script>",insert+"\ninstallScheduleEnvelope(data,seed);render();\n</script>");
 }
 replace("undoStack.push(clone(data));if(undoStack.length>40)undoStack.shift();redoStack=[];fn();data.updated=new Date().toISOString();data.history.unshift({time:data.updated,label});data.history=data.history.slice(0,200);save();render();toast(label)","const before=clone(data);fn();data.updated=new Date().toISOString();data.history.unshift({time:data.updated,label});data.history=data.history.slice(0,200);if(!portfolioFits(envelopeFromActive())){data=before;render();return toast('بلغت مساحة حفظ الجداول حدها؛ لم يُحفظ هذا التعديل.');}undoStack.push(before);if(undoStack.length>40)undoStack.shift();redoStack=[];save();render();toast(label)");
 return html;
}
