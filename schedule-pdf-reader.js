// Pure extraction and validation. Never sends PDF data off device.
export function schedulePdfReader(){
 const days=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'];
 const bad='تعذّر تحديد أعمدة الجدول. اختر PDF نصيًا فيه أسماء المعلمين ورؤوس الأيام والحصص.';
 const trim=v=>String(v??'').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').replace(/\s+/g,' ').trim();
 const normal=v=>trim(v).replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[ـ\p{M}]/gu,'').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c<'۰'?0x660:0x6f0)));
 const word=v=>normal(v).replace(/\s/g,'');
 const dayHeaders=['الاحد','الاثنين','الثلاثاء','الاربعاء','الخميس'];
 const ordinal=['الاولي','الثانيه','الثالثه','الرابعه','الخامسه','السادسه','السابعه'];
 const teacherHead=/^(?:اسم)?(?:المعلم(?:ة)?|المدرس(?:ة)?|المعلمين|المعلمات|المعلمون|المعلمة|اسماءالمعلمين)$/u;
 const subjectHead=/^(?:المادة|المواد|التخصص)(?:الدراسية)?$/u;
 const countHead=/^(?:النصاب(?:المستهدف)?|المجموع|الاجمالي|عددالحصص|م|ت|الرقم)$/u;
 const period=v=>{const k=word(v).replace(/^الحصة/,'');return /^[1-7]$/.test(k)?Number(k):ordinal.indexOf(k.replace(/ة$/,'ه'))+1};
 const issue=t=>{throw Error(t)};
 function lineText(items){
  if(items.length===1)return trim(items[0].s);
  const rtl=items.some(o=>/[\u0621-\u064a]/.test(o.s)), seq=items.slice().sort((a,b)=>rtl?b.cx-a.cx:a.cx-b.cx);
  return trim(seq.map(i=>i.s).join(' ')).replace(/\s*\/\s*/g,'/');
 }
 function linesOf(items,tol=1.65){
  const out=[];
  for(const o of items.slice().sort((a,b)=>b.y-a.y)){
   if(out.length&&out.at(-1).y-o.y<=tol)out.at(-1).items.push(o);
   else out.push({y:o.y,items:[o]});
  }
  // Chrome and some school exports encode shaped Arabic as individual glyphs.
  for(const line of out){
   const runs=[];
   for(const o of line.items.sort((a,b)=>a.x-b.x)){
    const last=runs.at(-1),end=last?.end;
    if(last&&o.x-end<=Math.max(2.6,Math.min(o.h,last.h)*.47)){
     last.items.push(o);last.end=Math.max(end,o.x+o.w);
    }else runs.push({items:[o],x:o.x,end:o.x+o.w,h:o.h});
   }
   line.items=runs.map(g=>{
    const seq=g.items,rtl=seq.some(o=>/[\u0621-\u064a]/.test(o.s));
    const digit=o=>/^[0-9٠-٩۰-۹/⁄∕ .:-]+$/.test(o.s);
    const run=[];let i=0;
    if(rtl){
     const back=seq.slice().reverse();
     while(i<back.length){if(!digit(back[i])){run.push(back[i++]);continue;}
      const group=[];while(i<back.length&&digit(back[i]))group.push(back[i++]);run.push(...group.reverse());}
    }else run.push(...seq);
    let joined='',prev;
    for(const o of run){
     const gap=prev?Math.max(o.x-(prev.x+prev.w),prev.x-(o.x+o.w)):0;
     if(gap>Math.max(1.3,Math.min(o.h,prev?.h||o.h)*.15))joined+=' ';
     joined+=o.s;prev=o;
    }
    return {s:trim(joined),x:g.x,w:g.end-g.x,cx:(g.x+g.end)/2,y:line.y,h:g.h};
   });
  }
  return out;
 }
 function baseItems(content){
  if(!Array.isArray(content)||content.length>52000)issue('محتوى الصفحة أكبر من الحد المدعوم.');
  return content.flatMap((i,n)=>{
   const t=i.transform,s=trim(i.str);
   if(!s||!t||Math.abs(t[1])>.25||Math.abs(t[2])>.25)return [];
   const [x,y,w,h]=[t[4],t[5],i.width,Math.abs(i.height||t[3])];
   return [x,y,w,h].every(Number.isFinite)&&w>=0?[{s,x,y,w,h,cx:x+w/2,n}]:[];
  });
 }
 const overlap=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<1.8);
 function findHeader(lines){
  for(let i=0;i<lines.length-1;i++){
   const g=lines[i];
   const dh=g.items.map(o=>({...o,day:dayHeaders.indexOf(word(o.s).replace(/^يوم/,''))})).filter(o=>o.day>=0);
   if(!dh.length||new Set(dh.map(o=>o.day)).size!==dh.length)continue;
   for(let j=i+1;j<Math.min(i+5,lines.length);j++){
    const row=lines[j]; if(g.y-row.y>75)break;
    const ph=row.items.map(o=>({...o,p:period(o.s)})).filter(o=>o.p).sort((a,b)=>a.cx-b.cx);
    const possibilities=[];
    for(const reversed of [false,true]){
     const ps=reversed?ph.slice().reverse():ph; if(ps[0]?.p!==1)continue;
     const groups=[];
     for(const o of ps){
      if(o.p===1)groups.push([o]);
      else if(groups.at(-1)?.length===o.p-1)groups.at(-1).push(o);
      else {groups.length=0;break}
     }
     if(groups.length!==dh.length||groups.some(z=>z.length<4))continue;
     const daySpans=groups.map(z=>({lo:Math.min(...z.map(o=>o.cx)),hi:Math.max(...z.map(o=>o.cx))}));
     const align=daySpans.map(z=>dh.filter(d=>d.cx>=z.lo-1&&d.cx<=z.hi+1));
     if(align.some(z=>z.length!==1)||new Set(align.map(z=>z[0].day)).size!==groups.length)continue;
     possibilities.push(groups.flatMap((z,k)=>z.map(o=>({...o,slot:align[k][0].day*7+o.p-1}))));
    }
    if(possibilities.length!==1)continue;
    const slots=possibilities[0].sort((a,b)=>a.cx-b.cx);
    const widths=slots.slice(1).map((o,k)=>o.cx-slots[k].cx).sort((a,b)=>a-b), w=widths[Math.floor(widths.length/2)];
    if(w<7||widths.some(x=>x<.42*w||x>4*w))continue;
    const low=slots[0].cx-(slots[1].cx-slots[0].cx)*.62,high=slots.at(-1).cx+(slots.at(-1).cx-slots.at(-2).cx)*.62;
    const support=lines.slice(Math.max(0,i-1),j+1).flatMap(r=>r.items).filter(o=>o.cx<low||o.cx>high);
    const tn=support.filter(o=>teacherHead.test(word(o.s)));
    if(tn.length!==1)continue;
    const meta=[{...tn[0],kind:'name'},...support.filter(o=>subjectHead.test(word(o.s))).map(o=>({...o,kind:'subject'})),
      ...support.filter(o=>countHead.test(word(o.s))).map(o=>({...o,kind:word(o.s).startsWith('النصاب')?'target':'ignore'}))];
    if(meta.filter(o=>o.kind==='subject').length>1)continue;
    const edges=[low,...slots.slice(1).map((o,k)=>(o.cx+slots[k].cx)/2),high];
    return {j,slots,edges,meta,days:dh.map(o=>o.day),w};
   }
  }
  return null;
 }
 function parsePage(content){
  const items=baseItems(content);
  if(!items.length)issue('هذه الصفحة صورة بدون نص قابل للتحديد. استخدم نسخة PDF الأصلية المصدّرة من برنامج الجدول.');
  const lines=linesOf(items), header=findHeader(lines);
  if(!header)issue(bad);
  const {j,slots,edges,meta,w}=header;
  const side=o=>meta.filter(m=>(m.cx<edges[0])===(o.cx<edges[0])).sort((a,b)=>Math.abs(a.cx-o.cx)-Math.abs(b.cx-o.cx))[0];
  const groups=[];
  for(const band of lines.slice(j+1)){
   const blocks=new Map();
   for(const o of band.items){
    const k=edges.findIndex(x=>x>o.cx)-1;
    const onGrid=o.cx>=edges[0]&&o.cx<edges.at(-1)&&k>=0;
    const key=onGrid?slots[k].slot:side(o)?.kind;
    if(key===undefined||key==='ignore')continue;
    // A wide text run crossing a slot boundary cannot reliably identify a lesson.
    if(onGrid&&o.w>1.18*(edges[k+1]-edges[k])&&o.w>1.65*w)issue('وُجد نص يمتد بين أكثر من حصة. لم تُستورد بيانات غير مؤكدة.');
    if(!blocks.has(key))blocks.set(key,[]);
    blocks.get(key).push(o);
   }
   const name=lineText(blocks.get('name')||[]);
   const plausibleName=name&&/\p{L}/u.test(name)&&name.length<=130&&!teacherHead.test(word(name))&&!/^(?:مجموع|اجمالي|ملاحظة|طبع|صفحة|توقيع|مدير|وكيل|الجدول|المدرسة|الاعتماد|التاريخ)/.test(normal(name));
   const kv=[...blocks].filter(([k])=>typeof k==='number').map(([k,z])=>[k,lineText(z)]);
   const subject=lineText(blocks.get('subject')||[]);
   const target=lineText(blocks.get('target')||[]);
   const noteOnly=kv.length===1&&/^(?:صفحة|ملاحظة|تمت الطباعة|مدير المدرسة|التاريخ|عام دراسي|الفصل الدراسي|توقيع|الجدول)/.test(normal(kv[0][1]));
   if(plausibleName){
    const last=groups.at(-1);
    // When the PDF wraps a name over separate baselines, refuse to silently split.
    if(last&&last.y-band.y<Math.max(3,Math.max(...band.items.map(o=>o.h))*.76))issue('تعذّر فصل اسمين متقاربين. صدّر بصف مستقل لكل معلم.');
    groups.push({name,subject,target,y:band.y,contents:new Map(kv.map(([k,v])=>[k,[v]]))});
   }else if(kv.length&&!noteOnly){
    const last=groups.at(-1);
    const height=Math.max(...band.items.map(o=>o.h));
    if(!last||last.y-band.y>Math.max(4,height*1.55))issue('وُجدت حصص دون اسم معلم يمكن التحقق منه.');
    for(const [k,v] of kv){if(!last.contents.has(k))last.contents.set(k,[]);last.contents.get(k).push(v);}
   }
  }
  if(!groups.length)issue('لم تُقرأ صفوف معلمين من الصفحة.');
  if(groups.length>500)issue('عدد المعلمين يتجاوز الحد المدعوم.');
  return {groups,days:header.days};
 }
 function translate(raw,teacherSubject){
  const s=trim(raw), n=normal(s).replace(/[⁄∕\\]/g,'/').replace(/\s*\/\s*/g,'/');
  if(!s||/^[—–\-·.]+$/.test(s))return {value:'',subject:'',note:'',source:''};
  if(/^(?:انتظار|احتياط(?:ي)?|مناوبة|نشاط|اشراف)$/.test(n))return {value:s,subject:'',note:'',source:'PDF'};
  const codes=n.match(/(?<!\d)\d{1,2}\/\d{1,2}(?!\d)/g)||[];
  if(codes.length!==1||codes[0].split('/').some(x=>Number(x)===0))
   return {value:'؟',subject:'',note:'راجع خانة PDF: '+s.slice(0,145),source:s.slice(0,145)};
  const value=codes[0];
  const pos=n.indexOf(value);
  // Extract from original text after normalizing separators/digits, preserving Arabic spelling.
  let original=s.replace(/[⁄∕\\]/g,'/').replace(/\s*\/\s*/g,'/').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c<'۰'?0x660:0x6f0)));
  const at=original.indexOf(value);
  let subject=trim((at<0?n.slice(0,pos)+' '+n.slice(pos+value.length):original.slice(0,at)+' '+original.slice(at+value.length)).replace(/^[\s:؛،()\[\]\-|]+|[\s:؛،()\[\]\-|]+$/g,''));
  subject=subject.replace(/^(?:الصف|الفصل)\s*[:：]?\s*$/,'');
  if(!subject&&teacherSubject&&!/[,،|/]/.test(teacherSubject))subject=teacherSubject;
  if(!subject||subject.length>80||!/\p{L}/u.test(subject))
   return {value,subject:'',note:'المادة غير واضحة في PDF',source:s.slice(0,145)};
  return {value,subject,note:'',source:s.slice(0,145)};
 }
 function combine(pages){
  const byName=new Map(), importedDays=new Set();
  for(const p of pages){
   for(const d of p.days)importedDays.add(d);
   const seen=new Set();
   for(const g of p.groups){
    const k=trim(g.name);
    if(seen.has(k))issue('اسم معلم مكرر في الصفحة. يلزم صف واحد لكل معلم أو تمييز الاسمين.');
    seen.add(k);
    const row=byName.get(k)||{name:k,subject:'',secondarySubject:'',target:null,slots:Array(35).fill(null),days:new Set()};
    if(p.days.some(d=>row.days.has(d)))issue('تكرّر اسم معلم في صفحات تغطي اليوم نفسه. راجع تكرار الجدول داخل الملف.');
    for(const d of p.days)row.days.add(d);
    const tar=Number(normal(g.target));if(g.target&&Number.isInteger(tar)&&tar>=0&&tar<=35)row.target=tar;
    for(const [i,ss] of g.contents)row.slots[i]=translate(ss.join(' '),g.subject);
    byName.set(k,row);
   }
  }
  const coverage=[];
  const teachers=[...byName.values()].map(({days:seen,...x})=>{
   const absent=[...importedDays].filter(d=>!seen.has(d));
   if(absent.length)coverage.push({name:x.name,days:absent.sort()});
   x.slots=x.slots.map((s)=>s||{value:'',subject:'',note:'',source:''});
   const subjects=[...new Set(x.slots.map(s=>s.subject).filter(Boolean))];
   x.subject=subjects[0]||'';x.secondarySubject=subjects[1]||'';
   return x;
  });
  return summarize(teachers,[...importedDays].sort(),coverage);
 }
 function summarize(teachers,importedDays,coverage){
  if(teachers.length>500)issue('عدد المعلمين يتجاوز ٥٠٠ معلم.');
  const classes=new Set(),subjects=new Set(),hits=new Map(),issues=[];let lessons=0,count=0;
  for(const t of teachers)for(const [i,s] of t.slots.entries()){
   if(s.note)issues.push({name:t.name,i,text:s.note});
   if(!s.value)continue;count++;
   if(s.subject)subjects.add(s.subject);
   if(!/^\d+\/\d+$/.test(s.value))continue;
   lessons++;classes.add(s.value);
   const k=i+':'+s.value,prior=hits.get(k);
   if(prior){issues.push({name:t.name,i,text:'تعارض الفصل '+s.value+' مع '+prior});s.note=[s.note,'تعارض فصل في الحصة نفسها'].filter(Boolean).join(' · ');}
   else hits.set(k,t.name);
  }
  if(!count)issue('لم تُستخرج أي حصص أو رموز من الجدول.');
  if(!lessons)issue('لم تُقرأ رموز فصول موثوقة مثل ١/٢، فلا يمكن إنشاء جدول حصص كامل.');
  return {teachers,classes:[...classes],subjects:[...subjects],issues,days:importedDays,coverage,lessons,count};
 }
 const nativePrefix='ATHAT-WEEKLY-PDF-V1:';
 function encodeNative(teachers){
  if(!teachers.length||teachers.length>50)issue('يدعم ملف A3 القابل للاستيراد من معلم واحد إلى ٥٠ معلمًا.');
  const text=(v,max)=>{const a=String(v||'');if(a.length>max||/[\u0000-\u001f\u007f]/.test(a))issue('توجد خانة طويلة أو غير قابلة للتصدير. لم يُنشأ الملف.');return a;};
  const table=teachers.map(t=>[text(t.name,140),t.slots.map(s=>[text(s.value,120),text(s.subject,100),s.note||s.value==='؟'?1:0])]);
  const bytes=new TextEncoder().encode(JSON.stringify(table));
  let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const payload=btoa(raw);if(payload.length>790000)issue('حجم تفاصيل الجدول أكبر من حد ملف A3 القابل للاستيراد.');
  return nativePrefix+payload;
 }
 function decodeNative(key){
  if(typeof key!=='string'||!key.startsWith(nativePrefix))return null;
  try{
   const payload=key.slice(nativePrefix.length);
   if(payload.length>790000||!/^[A-Za-z0-9+/]+={0,2}$/.test(payload))throw Error();
   const list=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(payload),c=>c.charCodeAt(0))));
   const valid=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
   if(!Array.isArray(list)||list.length<1||list.length>50)throw Error();
   const teachers=list.map(row=>{
    if(!Array.isArray(row)||row.length!==2||!valid(row[0],140)||!row[0].trim()||!Array.isArray(row[1])||row[1].length!==35)throw Error();
    const slots=row[1].map(s=>{
     if(!Array.isArray(s)||s.length!==3||!valid(s[0],120)||!valid(s[1],100)||![0,1].includes(s[2]))throw Error();
     return {value:s[0],subject:s[1],note:s[2]?'الخانة معلّمة للمراجعة في ملف المصدر':'',source:s[0]||s[2]?'PDF':''};
    });
    const subjects=[...new Set(slots.map(s=>s.subject).filter(Boolean))];
    return {name:row[0],subject:subjects[0]||'',secondarySubject:subjects[1]||'',target:null,slots};
   });
   return summarize(teachers,[0,1,2,3,4],[]);
  }catch(e){if(/[\u0600-\u06ff]/.test(e?.message||''))throw e;issue('بيانات جدول الذات المضمّنة في هذا الملف غير سليمة. نزّل نسخة جديدة من مصدرها.');}
 }
 return {parsePage,combine,days,translate,encodeNative,decodeNative};
}
