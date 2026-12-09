import UI from './ui.js';
import SEED from './private-seed.js';
import { DurableObject } from 'cloudflare:workers';
const HOST='schedule.athat.app',ISS='https://curly-bonus-2d13.cloudflareaccess.com';
const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const json=(v,status=200)=>Response.json(v,{status,headers});
const safe=v=>JSON.stringify(v).replace(/</g,'\\u003c');
const dec=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const parse=s=>JSON.parse(new TextDecoder().decode(dec(s)));
let jwks=null,until=0;
async function authenticated(req,env){
 try{const token=req.headers.get('Cf-Access-Jwt-Assertion');if(!token||token.length>20000)return false;
 const p=token.split('.');if(p.length!==3)return false;const h=parse(p[0]),c=parse(p[1]),now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||typeof h.kid!=='string'||c.iss!==ISS||!Array.isArray(c.aud)||!c.aud.includes(env.ACCESS_AUD)||typeof c.exp!=='number'||c.exp<=now||(c.nbf&&c.nbf>now)||String(c.email||'').toLowerCase()!==env.OWNER_EMAIL)return false;
 if(!jwks||Date.now()>until||!jwks.some(k=>k.kid===h.kid)){const res=await fetch(ISS+'/cdn-cgi/access/certs');if(!res.ok)return false;jwks=(await res.json()).keys;until=Date.now()+300000;}
 const key=jwks.find(k=>k.kid===h.kid&&k.kty==='RSA');if(!key)return false;
 const pub=await crypto.subtle.importKey('jwk',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pub,dec(p[2]),new TextEncoder().encode(p[0]+'.'+p[1]));
 }catch{return false;}
}
function valid(x){return x&&x.version===1&&Array.isArray(x.days)&&x.days.length===5&&x.periods===7&&Array.isArray(x.teachers)&&x.teachers.length<=500&&x.teachers.every(t=>typeof t.id==='string'&&typeof t.name==='string'&&Array.isArray(t.slots)&&t.slots.length===35&&t.slots.every(s=>s&&typeof s.value==='string'&&typeof s.note==='string'))&&new Set(x.teachers.map(t=>t.id)).size===x.teachers.length&&Array.isArray(x.absences)&&Array.isArray(x.covers)&&Array.isArray(x.history)&&x.settings&&typeof x.school==='string'}
export class ScheduleStore extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;this.sql.exec('CREATE TABLE IF NOT EXISTS schedule (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL, original TEXT NOT NULL)');}
 async fetch(req){const url=new URL(req.url);
 if(req.method==='GET'){this.sql.exec('INSERT OR IGNORE INTO schedule VALUES(1,0,?,?)',JSON.stringify(SEED),JSON.stringify(SEED));const row=this.sql.exec('SELECT revision,data,original FROM schedule WHERE id=1').one();return json({revision:row.revision,data:JSON.parse(row.data),original:JSON.parse(row.original)});}
 if(req.method==='PUT'){let payload;try{const raw=await req.text();if(new TextEncoder().encode(raw).length>1500000)return json({error:'too large'},413);payload=JSON.parse(raw)}catch{return json({error:'invalid'},400)}
 if(!Number.isInteger(payload.revision)||payload.revision<0||!valid(payload.data))return json({error:'invalid'},400);
 this.sql.exec('INSERT OR IGNORE INTO schedule VALUES(1,0,?,?)',JSON.stringify(SEED),JSON.stringify(SEED));
 const updated=this.sql.exec('UPDATE schedule SET revision=revision+1,data=? WHERE id=1 AND revision=? RETURNING revision',JSON.stringify(payload.data),payload.revision).toArray();
 return updated.length?json({revision:updated[0].revision}):json({error:'conflict'},409);}
 return json({error:'method'},405);
 }
}
export default {async fetch(req,env){const url=new URL(req.url);if(url.hostname!==HOST)return new Response('Not found',{status:404,headers});if(!await authenticated(req,env))return new Response('Access denied',{status:403,headers});
 const store=env.SCHEDULE.get(env.SCHEDULE.idFromName('owner'));if(url.pathname==='/api/schedule'&&req.method==='PUT'){if(req.headers.get('Origin')!==url.origin||!req.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'origin'},403);return store.fetch(req);}
 if(url.pathname==='/'&&req.method==='GET'){const res=await store.fetch(new Request('https://internal/state'));if(!res.ok)return new Response('Unavailable',{status:503,headers});const state=await res.json();const body=UI.replace('__PRIVATE_ORIGINAL__',()=>safe(state.original)).replace('__PRIVATE_CURRENT__',()=>safe({data:state.data,revision:state.revision}));return new Response(body,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}});}
 return new Response('Not found',{status:404,headers});}};