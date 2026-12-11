import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleDeputyStore} from './deputy-auth.js';

const db=new DatabaseSync(':memory:');
const ctx={storage:{
 sql:{exec:(q,...args)=>{const rows=db.prepare(q).all(...args);return {toArray:()=>rows}}},
 transactionSync:f=>{db.exec('BEGIN');try{const r=f();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}
}};
const env={OTP_MAC_KEY:'3'.repeat(64)};
const call=(op,x,handler=handleDeputyStore)=>handler(ctx,new Request('https://team.internal/'+op,{method:'POST',body:JSON.stringify(x)}),env);
const form={mode:'create',username:'deputy-demo',label:'وكيل تجريبي'};
const good='048392', arabic='٠٤٨٣٩٢';
for(const password of ['04839','0483927','00482a','123456','111111',' 048392',48392]){
 assert.equal((await call('save',{...form,password})).status,400);
}
assert.equal((await call('save',{...form,password:arabic})).status,200);
const login=(password,client='a'.repeat(64))=>call('login',{username:form.username,password,client});
const first=await login(good);
assert.equal(first.status,200);
const {token}=await first.json();
assert.equal((await call('who',{token})).status,200);
assert.match(db.prepare('SELECT verifier FROM team_users').get().verifier,/^[0-9a-f]{64}$/);
assert.equal((await login('۰۴۸۳۹۲')).status,200);
assert.equal((await call('who',{token})).status,403);
for(let n=0;n<5;n++)assert.equal((await login('incorrect',String(n).repeat(64))).status,401);
const blocked=await login(good,'b'.repeat(64));
assert.equal(blocked.status,429);
assert.ok(Number(blocked.headers.get('Retry-After'))>0);

const current=Date.now;
const base=current();
try{
 // Across three separate windows, the persisted daily account limit still applies.
 for(let i=1;i<=2;i++){
  Date.now=()=>base+i*901000;
  for(let n=0;n<5;n++)assert.equal((await login('incorrect',String(n).repeat(64))).status,i===2&&n>=3?429:401);
 }
 const day=await login(good);
 assert.equal(day.status,429);
 assert.ok(Number(day.headers.get('Retry-After'))>3600);
}finally{Date.now=current;}
assert.equal((await call('save',{...form,mode:'reset',password:'760428'})).status,200);
assert.equal((await login(good)).status,401);
assert.equal((await login('760428')).status,200);
// Old verifier format remains supported; no schema conversion is required.
const legacy='SyntheticCover!2719';
assert.equal((await call('save',{...form,username:'legacy-deputy',password:legacy})).status,200);
assert.equal((await call('login',{username:'legacy-deputy',password:legacy,client:'f'.repeat(64)})).status,200);
console.log('PASS exact PIN, Arabic digits, leading zero, retry limits, reset, legacy credentials');
