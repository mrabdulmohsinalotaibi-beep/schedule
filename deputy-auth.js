// The only persistent team data are accounts, password verifiers, sessions and retry counters.
const enc=new TextEncoder(), hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const id=/^[a-f0-9]{64}$/, peer=/^[a-f0-9]{32}$/;
const namePattern=/^[a-z0-9][a-z0-9._-]{2,39}$/;
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const equal=(a,b)=>{let d=a.length^b.length;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^(b.charCodeAt(i)||0);return d===0};
const psw=async (password,salt,secret)=>{
 const h=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const pre=await crypto.subtle.sign('HMAC',h,enc.encode('athat-deputy-v1\0'+password));
 const key=await crypto.subtle.importKey('raw',pre,'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},key,256));
};
// Normalize only numeric PINs; leave all existing passwords byte-for-byte unchanged.
const cleanPin=x=>typeof x==='string'&&/^[0-9\u0660-\u0669\u06f0-\u06f9]{6}$/.test(x)
 ?x.replace(/[\u0660-\u0669\u06f0-\u06f9]/g,d=>String(d.charCodeAt(0)&15)):'';
const obviousPin=x=>/^(\d)\1{5}$/.test(x)||'0123456789012345'.includes(x)||
 '9876543210987654'.includes(x)||['121212','123123','112233','654654','101010'].includes(x);
const cleanUser=x=>typeof x==='string'?x.trim().toLowerCase():'';
const response=(value,status=200,headers={})=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}});
const deny=()=>response({error:'unauthorized'},403);
const cookieName='__Secure-athat-deputy';
export const deputyCookie=(v,ttl=28800)=>cookieName+'='+v+'; Secure; HttpOnly; SameSite=Strict; Path=/login/team; Max-Age='+ttl;
export function deputyToken(req){
 const cookies=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'='));
 const v=cookies.length===1?cookies[0].slice(cookieName.length+1):'';
 return id.test(v)?v:'';
}
export function deputyPost(req){
 return req.method==='POST'&&req.headers.get('Origin')===new URL(req.url).origin&&req.headers.get('Sec-Fetch-Site')!=='cross-site'&&req.headers.get('Content-Type')?.split(';')[0].trim()==='application/json';
}
export async function teamRead(req,max){
 const reader=req.body?.getReader(),arr=[];let n=0;
 if(!reader)throw Error('body');
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;if((n+=value.length)>max)throw Error('body');arr.push(value);}
 }catch(e){await reader.cancel().catch(()=>{});throw e}
 const b=new Uint8Array(n);let a=0;for(const x of arr){b.set(x,a);a+=x.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
}
export function deputyStoreCall(env,scope,op,body){
 if(!id.test(scope))return Promise.resolve(deny());
 const stub=env.SCHEDULE.get(env.SCHEDULE.idFromName('team-v1:'+scope));
 return stub.fetch(new Request('https://team.internal/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
}
// Access only from a Worker-generated internal request under the owner's scope.
export async function handleDeputyStore(ctx,req,env,signal){
 const op=new URL(req.url).pathname.slice(1);
 let x;try{x=await teamRead(req,42000);}catch{return response({error:'invalid'},400)}
 if(req.method!=='POST'||!x||typeof x!=='object'||Array.isArray(x)||typeof env.OTP_MAC_KEY!=='string'||env.OTP_MAC_KEY.length!==64)return deny();
 const sql=ctx.storage.sql, now=Date.now();
 sql.exec('CREATE TABLE IF NOT EXISTS team_users (username TEXT PRIMARY KEY, actor TEXT NOT NULL UNIQUE, label TEXT NOT NULL, salt TEXT NOT NULL, verifier TEXT NOT NULL, generation INTEGER NOT NULL, active INTEGER NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS team_sessions (tag TEXT PRIMARY KEY, actor TEXT NOT NULL, generation INTEGER NOT NULL, expires INTEGER NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS team_rate (key TEXT PRIMARY KEY, used INTEGER NOT NULL, expires INTEGER NOT NULL)');
 const all=(q,...v)=>sql.exec(q,...v).toArray(), one=(q,...v)=>all(q,...v)[0];
 const tok=async token=>{
  if(!id.test(token||''))return null;
  return one('SELECT u.actor,u.username,u.label,u.generation FROM team_sessions s JOIN team_users u ON s.actor=u.actor AND s.generation=u.generation WHERE u.active=1 AND s.tag=? AND s.expires>?',await digest(token),now);
 };
 const activeUser=actor=>peer.test(actor||'')?one('SELECT actor,username,label,generation,active FROM team_users WHERE actor=? AND active=1',actor):null;
 if(op==='list')return response({accounts:all('SELECT actor, username, label, active FROM team_users ORDER BY username')});
 if(op==='save'){
  const username=cleanUser(x.username),label=typeof x.label==='string'?x.label.trim():'';
  if(!namePattern.test(username)||!label||label.length>80||!['create','reset'].includes(x.mode))return response({error:'form'},400);
  const pin=cleanPin(x.password);
  if(pin&&obviousPin(pin))return response({error:'pin'},400);
  // Continue supporting strong legacy passwords, including saves from an older open tab.
  const legacy=typeof x.password==='string'&&x.password.length>=14&&x.password.length<=128&&x.password.trim()===x.password&&
    !x.password.toLowerCase().includes(username)&&new Set(x.password).size>=8;
  if(!pin&&!legacy)return response({error:'pin'},400);
  const old=one('SELECT actor,generation FROM team_users WHERE username=?',username);
  if(x.mode==='create'&&old||x.mode==='reset'&&!old)return response({error:'account'},409);
  if(!old&&one('SELECT count(*) AS n FROM team_users').n>=30)return response({error:'limit'},409);
  const salt=random(16),verifier=await psw(pin||x.password,salt,env.OTP_MAC_KEY);
  return ctx.storage.transactionSync(()=>{
   if(old){
    const result=all('UPDATE team_users SET label=?,salt=?,verifier=?,generation=generation+1,active=1 WHERE username=? AND generation=? RETURNING actor',label,salt,verifier,username,old.generation);
    if(!result.length)return response({error:'account'},409);
    sql.exec('DELETE FROM team_sessions WHERE actor=?',old.actor);
    sql.exec('DELETE FROM team_rate WHERE key IN (?,?)','user:'+username,'day:'+username);
   }else{
    if(one('SELECT count(*) AS n FROM team_users').n>=30)return response({error:'limit'},409);
    const result=all('INSERT OR IGNORE INTO team_users VALUES(?,?,?,?,?,1,1) RETURNING actor',username,random(16),label,salt,verifier);
    if(!result.length)return response({error:'account'},409);
   }
   return response({ok:true});
  });
 }
 if(op==='revoke'){
  const u=activeUser(x.actor);if(!u)return response({error:'account'},404);
  ctx.storage.transactionSync(()=>{
   sql.exec('UPDATE team_users SET active=0,generation=generation+1 WHERE actor=?',u.actor);
   sql.exec('DELETE FROM team_sessions WHERE actor=?',u.actor);
  });
  ctx.teamRooms?.delete(u.actor);
  return response({ok:true});
 }
 if(op==='login'){
  const username=cleanUser(x.username);
  if(!namePattern.test(username)||typeof x.password!=='string'||!x.password||x.password.length>128||!id.test(x.client||''))return response({error:'credentials'},401);
  const cap=ctx.storage.transactionSync(()=>{
   sql.exec('DELETE FROM team_rate WHERE expires<=?',now);
   const buckets=[['global',90,900000],['net:'+x.client,8,900000],['user:'+username,5,900000],['day:'+username,15,86400000]];
   let retry=0;
   for(const [key,limit] of buckets){
    const row=one('SELECT used, expires FROM team_rate WHERE key=?',key);
    if(row?.used>=limit)retry=Math.max(retry,row.expires-now);
   }
   if(retry)return retry;
   for(const [key,,window] of buckets)sql.exec('INSERT INTO team_rate VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET used=used+1',key,now+window);
   return 0;
  });
  if(cap)return response({error:'rate'},429,{'Retry-After':String(Math.ceil(cap/1000))});
  const u=one('SELECT actor, salt, verifier, generation, active FROM team_users WHERE username=?',username);
  const verifier=await psw(cleanPin(x.password)||x.password,u?.salt||'c886483f24ed7e18717cacb892822725',env.OTP_MAC_KEY);
  const valid=equal(verifier,u?.verifier||'6'.repeat(64))&&u?.active===1;
  if(!valid)return response({error:'credentials'},401);
  const token=random(32),tag=await digest(token);
  return ctx.storage.transactionSync(()=>{
   if(activeUser(u.actor)?.generation!==u.generation)return response({error:'credentials'},401);
   sql.exec('DELETE FROM team_sessions WHERE actor=? OR expires<=?',u.actor,now);
   sql.exec('INSERT INTO team_sessions VALUES(?,?,?,?)',tag,u.actor,u.generation,now+28800000);
   sql.exec('DELETE FROM team_rate WHERE key=?','user:'+username);
   ctx.teamRooms?.delete(u.actor);
   return response({token});
  });
 }
 if(op==='who'){const u=await tok(x.token);return u?response({actor:u.actor,label:u.label}):deny();}
 if(op==='logout'){
  const u=await tok(x.token);
  if(u){sql.exec('DELETE FROM team_sessions WHERE tag=?',await digest(x.token));ctx.teamRooms?.delete(u.actor);}
  return response({ok:true});
 }
 if(op==='owner-check'){
  const u=activeUser(x.actor),room=ctx.teamRooms?.get(x.actor);
  if(!u||!room||room.generation!==u.generation||room.deputy?.id!==x.peer||room.owner?.id!==x.ownerPeer||now-room.deputy.seen>12000||now-room.owner.seen>12000)return deny();
  return response({actor:u.actor,label:u.label});
 }
 if(op==='owner-signal'||op==='deputy-signal'){
  const isOwner=op==='owner-signal',u=isOwner?activeUser(x.actor):await tok(x.token),msg=x.message;
  if(!u||!msg||typeof msg!=='object'||!peer.test(msg.id||'')||!id.test(msg.key||''))return deny();
  const rooms=ctx.teamRooms??=new Map();
  let r=rooms.get(u.actor);
  if(!r||r.generation!==u.generation){r={generation:u.generation,members:new Map()};rooms.set(u.actor,r);}
  const role=isOwner?'owner':'deputy',other=isOwner?'deputy':'owner',seen=r[role];
  if(seen&&now-seen.seen>12000){r.members.delete(seen.id);delete r[role];}
  if(r[other]&&now-r[other].seen>12000){r.members.delete(r[other].id);delete r[other];}
  if(r[role]&&(r[role].id!==msg.id||r[role].key!==msg.key)||r[other]?.id===msg.id||msg.to&&msg.to!==r[other]?.id)return response({error:'room'},409);
  if(msg.op==='pulse')r[role]={id:msg.id,key:msg.key,seen:now};
  return signal(r.members,new Request('https://team.internal/api/peer-signal',{method:'POST',body:JSON.stringify(msg)}));
 }
 return response({error:'not found'},404);
}
