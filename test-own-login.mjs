import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const base='https://schedule.athat.app';
let time=1700000000000, sent=[], scheduleReads=0;
class MockDate extends Date{static now(){return time;}}
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'unit-test-only'};
const issuer='https://curly-bonus-2d13.cloudflareaccess.com';
const ctx=vm.createContext({Request,Response,URL,Blob,TextEncoder,TextDecoder,atob,crypto,Date:MockDate,fetch:async url=>{assert.equal(url,issuer+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]});}});
const code=fs.readFileSync('worker.js','utf8');
const m=new vm.SourceTextModule(code,{context:ctx});
let auth;
await m.link(p=>{
  if(p==='cloudflare:workers')return new vm.SyntheticModule(['DurableObject'],function(){this.setExport('DurableObject',class{})},{context:ctx});
  if(p.includes('own-login'))return auth=new vm.SourceTextModule(fs.readFileSync('own-login.js','utf8'),{context:ctx});
  if(p.includes("schedule-hijri"))return new vm.SourceTextModule(fs.readFileSync("schedule-hijri.js","utf8"),{context:ctx});
  if(p.includes("schedule-portfolio"))return new vm.SourceTextModule(fs.readFileSync("schedule-portfolio.js","utf8"),{context:ctx});
  if(p.includes("attendance-letter-assets"))return new vm.SourceTextModule(fs.readFileSync("attendance-letter-assets.js","utf8"),{context:ctx});
  if(p.includes("cover-operations"))return new vm.SourceTextModule(fs.readFileSync("cover-operations.js","utf8"),{context:ctx});
  if(p==="./ui.js"||p==="./ui-legacy.js")return new vm.SourceTextModule(fs.readFileSync(p,"utf8"),{context:ctx});
  if(['./deputy-auth.js','./deputy-ui.js','./deputy-owner.js','./deputy-cover-policy.js'].includes(p))return new vm.SourceTextModule(fs.readFileSync(p,'utf8'),{context:ctx});
  throw Error('Unexpected fixture import: '+p);
});
await m.evaluate();
const mem=new Map(), store={
 async get(k){return structuredClone(mem.get(k));},async put(k,v){mem.set(k,structuredClone(v));},
 async delete(k){for(const a of Array.isArray(k)?k:[k])mem.delete(a);},
 async list({prefix,limit}){return new Map([...mem].filter(([k])=>k.startsWith(prefix)).slice(0,limit));}
};
let queue=Promise.resolve();store.transaction=function(fn){const p=queue.then(()=>fn(this));queue=p.catch(()=>{});return p;};
const env={OWNER_EMAIL:'owner@example.test',OTP_MAC_KEY:'a'.repeat(64),OTP_FROM:'sender@example.test',OTP_EMAIL:{async send(v){sent.push(v)}},SCHEDULE:{idFromName:x=>x,get:name=>name==='owner-login-v1'?{fetch:r=>auth.namespace.ownAuthDO(store,r,env)}:{async fetch(r){scheduleReads++;const p=new URL(r.url).pathname;if(p==='/api/local-migration')return Response.json({sealed:true});if(p==='/api/peer-signal')return Response.json({ok:true});throw Error(p);}}}};
function request(path,{payload,cookie,origin=base}={}){const headers={};if(cookie)headers.Cookie=cookie;if(payload!==undefined){headers.Origin=origin;headers['Content-Type']='application/json';}return m.namespace.default.fetch(new Request(base+path,{method:payload===undefined?'GET':'POST',headers,body:payload===undefined?undefined:JSON.stringify(payload)}),env);}
assert.equal((await request('/')).status,403);
assert.equal((await request('/connect-login')).status,403);
assert.equal((await request('/login/workspace')).status,303);
assert.equal((await request('/login/workspace/api/local-migration')).status,403);
assert.equal(scheduleReads,0);
assert.match(await (await request('/login')).text(),/ربط حسابي الحالي/);
const scope='3'.repeat(64);
env.ACCESS_AUD='schedule-app-test';
env.ACCESS_UNIFIED_OWNER_EMAIL='new@example.test';
async function access(email,over={},path='/'){
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const header=enc({alg:'RS256',kid:jwk.kid});
 const data=enc({email,iss:issuer,aud:[env.ACCESS_AUD],exp:Math.floor(time/1000)+3600,sub:'signed-test-'+email,...over});
 const sig=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,Buffer.from(header+'.'+data))).toString('base64url');
 return m.namespace.default.fetch(new Request(base+path,{headers:{'Cf-Access-Jwt-Assertion':header+'.'+data+'.'+sig}}),env);
}
assert.equal((await access(env.ACCESS_UNIFIED_OWNER_EMAIL)).status,403);
assert.equal((await access(env.ACCESS_UNIFIED_OWNER_EMAIL,{},'/connect-login')).status,403);

assert.equal((await auth.namespace.connectOwnLogin(env,scope)).status,200);
assert.equal((await auth.namespace.connectOwnLogin(env,'4'.repeat(64))).status,409);
assert.equal((await access('third@example.test')).status,403);
assert.equal((await access(env.ACCESS_UNIFIED_OWNER_EMAIL,{aud:['another-app']})).status,403);
assert.equal((await access(env.ACCESS_UNIFIED_OWNER_EMAIL,{exp:Math.floor(time/1000)-10})).status,403);
const shared=await access(env.ACCESS_UNIFIED_OWNER_EMAIL.toUpperCase());
assert.equal(shared.status,200);assert.match(await shared.text(),new RegExp(scope));
const oldAccess=await access(env.OWNER_EMAIL);
assert.equal(oldAccess.status,200);assert.doesNotMatch(await oldAccess.text(),new RegExp(scope));
assert.equal(await store.get('ownerScope'),scope);

const page=await request('/login');assert.match(await page.text(),/إرسال رمز الدخول/);
assert.match(page.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Strict/);
const flow=page.headers.get('Set-Cookie').split(';')[0];
assert.equal((await request('/login/request',{cookie:flow,payload:{email:'other@example.test'}})).status,200);
assert.equal(sent.length,0);
assert.equal((await request('/login/request',{cookie:flow,payload:{email:env.OWNER_EMAIL},origin:'https://example.test'})).status,403);
assert.equal((await request('/login/request',{cookie:flow,payload:{email:env.OWNER_EMAIL}})).status,200);
assert.equal(sent.length,1);assert.equal(sent[0].to,env.OWNER_EMAIL);
const otp=sent[0].text.match(/\d{6}/)[0];
assert.equal((await request('/login/request',{cookie:flow,payload:{email:env.OWNER_EMAIL}})).status,429);
const otherPage=await request('/login');const flow2=otherPage.headers.get('Set-Cookie').split(';')[0];
assert.equal((await request('/login/verify',{cookie:flow2,payload:{code:otp}})).status,401);
const verified=await request('/login/verify',{cookie:flow,payload:{code:otp}});assert.equal(verified.status,200);
assert.match(verified.headers.get('Set-Cookie'),/Max-Age=34560000$/);
const token=verified.headers.get('Set-Cookie').split(';')[0];assert.deepEqual(await verified.json(),{ok:true});
assert.equal((await request('/login/verify',{cookie:flow,payload:{code:otp}})).status,401);
const view=await request('/login/workspace',{cookie:token});assert.equal(view.status,200);const viewBody=await view.text();assert.match(viewBody,new RegExp(scope));assert.match(viewBody,/\/login\/workspace\/api\/peer-signal/);assert.match(viewBody,/\/login\/workspace\/api\/local-migration/);assert.match(viewBody,/تقرير إقفال الشهر/);assert.match(viewBody,/src="\/login\/activity\.js"/);
assert.equal((await request('/login/workspace/api/peer-signal',{cookie:token,payload:{}})).status,200);
assert.equal((await request('/login/workspace/api/peer-signal',{cookie:token,payload:{},origin:'https://example.test'})).status,403);
assert.equal((await request('/login/signout',{cookie:token,payload:{},origin:'https://example.test'})).status,403);
assert.equal((await request('/login/signout',{cookie:token,payload:{}})).status,200);
assert.equal((await request('/login/workspace',{cookie:token})).status,303);
time+=65000;assert.equal((await request('/login/request',{cookie:flow,payload:{email:env.OWNER_EMAIL}})).status,200);
const otp2=sent.at(-1).text.match(/\d{6}/)[0],bad=otp2==='111111'?'000000':'111111';
for(let i=0;i<5;i++)assert.equal((await request('/login/verify',{cookie:flow,payload:{code:bad}})).status,401);
assert.equal((await request('/login/verify',{cookie:flow,payload:{code:otp2}})).status,401);
time+=65000;await request('/login/request',{cookie:flow,payload:{email:env.OWNER_EMAIL}});
time+=601000;assert.equal((await request('/login/verify',{cookie:flow,payload:{code:sent.at(-1).text.match(/\d{6}/)[0]}})).status,401);
console.log('PASS — exact owner, linkage, rate limits, one-time and expiring OTP, scope continuity, sessions and CSRF. Synthetic mail only.');
