import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
for(const f of ['ui','ui-legacy']){
 const html=JSON.parse(fs.readFileSync(f+'.js','utf8').trim().slice(15).replace(/;$/,''));
 const js=[...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].filter(m=>!m[1].includes('application/json')).at(-1)[2];
 new vm.Script(js);
 const part=js.slice(js.indexOf(' function generationSettings(){'),js.indexOf(' function previewDraft()'));
 const ctx=vm.createContext({console});
 vm.runInContext(`
 let data,generationDraft=null,genTeacher='',genClass='';
 const esc=x=>String(x),$=()=>null,unique=a=>[...new Set(a)],clone=x=>JSON.parse(JSON.stringify(x)),getT=id=>data.teachers.find(t=>t.id===id),catalog=()=>data.catalog,
 isClass=v=>/^\\d+\\/\\d+$/.test(v||''),periodUnavailable=(t,i)=>Boolean(t.unavailable?.includes(i)),blankSlot=()=>({value:'',subject:'',note:''}),
 table=(a,b)=>a.join('|')+b,stat=(a,b)=>a+':'+b,btn=(a,b)=>a,options=()=>'',classTitle=c=>c.code;
 `+part,ctx);
 const result=vm.runInContext(`
  const teachers=Array.from({length:3},(_,i)=>({id:'t'+i,name:'علوم '+(i+1),subject:'علوم',target:14,slots:Array.from({length:35},blankSlot)}));
  const classes=Array.from({length:6},(_,i)=>({code:'1/'+(i+1)}));
  const rows=teachers.flatMap((t,i)=>classes.slice(i*2,i*2+2).map(c=>({tid:t.id,code:c.code,subject:'علوم',n:7})));
  data={teachers,catalog:{classes,subjects:['علوم']},generator:{rows}};
  const before=JSON.stringify(data),cfg=generationSettings(),d={...generateSchedule(cfg),settings:cfg};
  generationDraft=d;const rendered=draftPanel(),page=generationPage();
  const out={unchanged:before===JSON.stringify(data),fair:cfg.balancePeriods,valid:validateDraft(d),remaining:d.unfilled.length,rendered,page,
    counts:d.slots.map(t=>Array.from({length:7},(_,p)=>t.slots.filter((v,i)=>v.value&&i%7===p).length))};
  data.teachers[0].unavailable=[0,7,14,21,28];
  data.teachers[0].slots[34]={value:'1/1',subject:'علوم',locked:true,note:''};
  const yes={...generateSchedule(cfg),settings:cfg};
  out.bounded={valid:validateDraft(yes),lock:yes.slots[0].slots[34].locked,first:yes.slots[0].slots.some((s,i)=>i%7===0&&s.value)};
  out.over=generateSchedule({...cfg,rows:cfg.rows.map((r,i)=>({...r,n:i===0?8:r.n}))}).issues;
  data.teachers[1].slots[34]={value:'1/1',subject:'علوم',locked:true,note:''};
  data.generator.rows[2].code='1/1';data.generator.repeat=3;
  out.clash=generateSchedule(generationSettings()).issues;
  JSON.stringify(out)
 `,ctx);
 const o=JSON.parse(result);
 assert.equal(o.unchanged,true);assert.equal(o.fair,true);assert.equal(o.valid,true); assert.equal(o.remaining,0);
 assert.match(o.page,/id="genBalance"[^>]*checked/);assert.match(o.rendered,/الأولى.*السابعة.*الفراغات/);
 assert.deepEqual(o.counts,Array.from({length:3},()=>Array(7).fill(2)));
 assert.deepEqual(o.bounded,{valid:true,lock:true,first:false});assert.match(o.over.join(),/النصاب/);assert.match(o.clash.join(),/متعارضة/);
 console.log('PASS',f,o.counts);
}
