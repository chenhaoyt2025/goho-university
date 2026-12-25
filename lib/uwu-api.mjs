import {recordVisit} from './uwu-visitors.mjs';
const LIMIT=6, PER_WORK=3, DEADLINE=Date.parse('2027-01-16T00:00:00+08:00');
const COLORS=['#ff9ecd','#8ed6f4','#d6ed8c','#ffb675','#c5adfa','#79ded0'];
const EXAMPLES=[['迟一点的底鼓','小满'],['折起来的节奏','阿岚'],['夜里调频','小满'],['声场试切','旧磁带'],['半格之后','颜十'],['空插孔','白噪'],['八拍短路','岑'],['碎片接力','小鹿'],['偏移 16','白松'],['三角回声','阿斐'],['慢一点响','夜游'],['重音移位','奈']];
const response=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra}});
const fail=(message,status=400)=>response({error:message},status);
const uuid=()=>crypto.randomUUID();
const asString=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
const safeUrl=v=>{try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&u.hostname.length>0?u.href:null;}catch{return null;}};
const query=(db,sql,...values)=>db.prepare(sql).bind(...values);
const get=async(db,sql,...v)=>await query(db,sql,...v).first();
const rows=async(db,sql,...v)=>(await query(db,sql,...v).all()).results||[];
const run=async(db,sql,...v)=>await query(db,sql,...v).run();
const audit=(db,owner,actor,event,target)=>query(db,'INSERT INTO demo_audit(owner,event_id,actor_id,event,target,at) VALUES(?,?,?,?,?,?)',owner,uuid(),actor,event,target,Date.now());
function parseCookies(s=''){return Object.fromEntries(s.split(';').flatMap(p=>{const i=p.indexOf('=');return i<0?[]:[[p.slice(0,i).trim(),p.slice(i+1).trim()]];}));}
// Prior event preview links, not claimed as confirmed real registrations.
const BILI_COVERS={"BV19cmAYdEy7":{"title":"泻火「Random Play」演出片段丨2024上海乐展Day3","name":"Ciiyte","cover":"/uwu/cover-BV19cmAYdEy7.webp"},"BV1pZCGzPEsu":{"title":"【Patch】迷糊舞曲一下🫨🫨🫨","name":"fmthings","cover":"/uwu/cover-BV1pZCGzPEsu.webp"},"BV1H5ZNBhEqr":{"title":"Eurorack教学 pt.4 RM, AM, 与移频器","name":"泻火spitfire","cover":"/uwu/cover-BV1H5ZNBhEqr.webp"},"BV1tU4y1d7su":{"title":"DIY模块合成器指南01_零基础必看入门准备篇","name":"Ciiyte","cover":"/uwu/cover-BV1tU4y1d7su.webp"}};
const REFERENCES=[
 ['DIY 模块合成器指南 01','B 站','https://www.bilibili.com/video/BV1tU4y1d7su/'],
 ['B 站测试作品 2','B 站','https://www.bilibili.com/video/BV1H5ZNBhEqr/'],
 ['B 站测试作品 3','B 站','https://www.bilibili.com/video/BV1pZCGzPEsu/'],
 ['视频号测试作品 1','微信视频号','https://weixin.qq.com/sph/AlyELj9ber'],
 ['视频号测试作品 2','微信视频号','https://weixin.qq.com/sph/AA0Np0LODy'],
 ['视频号测试作品 3','微信视频号','https://weixin.qq.com/sph/AlQo7x0VYt'],
 ['泻火「Random Play」演出片段丨2024上海乐展Day3','Ciiyte','https://www.bilibili.com/video/BV19cmAYdEy7/']
];
function biliId(value){try{const u=new URL(value);if(u.hostname!=='www.bilibili.com')return null;return /^\/video\/(BV[a-zA-Z0-9]{10})\/?$/.exec(u.pathname)?.[1]||null;}catch{return null;}}
function officialCover(value){try{const u=new URL(value);if(!/^i[0-2]\.hdslb\.com$/.test(u.hostname)||!u.pathname.startsWith('/bfs/archive/')||u.username||u.password||u.port||!['https:','http:'].includes(u.protocol))return null;u.protocol='https:';return u.href;}catch{return null;}}
async function lookupBiliCover(url){const id=biliId(url);if(!id)return null;if(BILI_COVERS[id])return BILI_COVERS[id].cover;try{const r=await fetch('https://api.bilibili.com/x/web-interface/view?bvid='+id,{redirect:'error',signal:AbortSignal.timeout(2600)});if(!r.ok)return null;const j=await r.json();return j.code===0?officialCover(j.data?.pic):null;}catch{return null;}}
const THUMB_PREFIX='data:image/jpeg;base64,', THUMB_MAX=160000;
// Accept only a small raster JPEG, never HTML/SVG or an arbitrary remote URL.
function decodeThumbnail(value){
 if(typeof value!=='string'||!value.startsWith(THUMB_PREFIX)||value.length>THUMB_PREFIX.length+Math.ceil(THUMB_MAX/3)*4)return null;
 const raw=value.slice(THUMB_PREFIX.length);if(!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))return null;
 let bytes;try{bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));}catch{return null;}
 if(bytes.length<16||bytes.length>THUMB_MAX||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return null;
 let i=2,valid=false;
 while(i+4<bytes.length){if(bytes[i++]!==255)return null;while(bytes[i]===255)i++;const marker=bytes[i++];if(marker===218||marker===217)break;if(i+2>bytes.length)return null;const len=bytes[i]*256+bytes[i+1];if(len<2||i+len>bytes.length)return null;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){if(len<7)return null;const h=bytes[i+3]*256+bytes[i+4],w=bytes[i+5]*256+bytes[i+6];if(w<1||h<1||w>720||h>450)return null;valid=true;break;}i+=len;}
 return valid?bytes:null;
}
async function readLimited(request,max){
 const length=Number(request.headers.get('Content-Length'));if(Number.isFinite(length)&&length>max)return null;
 if(!request.body)return '';const reader=request.body.getReader(),decoder=new TextDecoder();let size=0,txt='';
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return null;}txt+=decoder.decode(value,{stream:true});}return txt+decoder.decode();}finally{reader.releaseLock();}
}
function decorate(w,covers){const id=biliId(w.url);const known=id&&BILI_COVERS[id];const ref=w.id.startsWith('reference-');return {...w,...(known&&ref?{title:known.title,name:known.name}:{}),cover:covers?.get(w.id)==='uploaded'?'/uwu/api/cover?id='+encodeURIComponent(w.id):known?.cover||covers?.get(w.id)||null};}
function guestState(){const entries=REFERENCES.map(([title,name,url],i)=>decorate({id:'reference-'+i,recipientId:'reference-actor-'+i,title,name,url,color:i%6,isOwn:false,total:0,sockets:Array.from({length:10},()=>[])}));return {demo:true,rule:{limit:LIMIT,perWork:PER_WORK,noSelf:false,deadline:DEADLINE,closed:Date.now()>=DEADLINE},actor:{id:'guest',role:'guest',eligible:0,name:'访客'},actors:[],entries,mine:[],ballot:null};}
async function ensureReferences(db,owner){
 if(await get(db,'SELECT id FROM demo_entries WHERE owner=? AND id=?',owner,'reference-6'))return;
 const now=Date.now();
 await db.batch(REFERENCES.map(([title,name,url],i)=>query(db,'INSERT OR IGNORE INTO demo_entries(owner,id,actor_id,name,title,url,status,color,submitted_at,published_at) VALUES(?,?,?,?,?,?,?,?,?,?)',owner,'reference-'+i,'reference-actor-'+i,name,title,url,'published',i%6,now-i,now-i)));
}
async function ensureSpace(db,owner){
 if(await get(db,'SELECT owner FROM demo_spaces WHERE owner=?',owner)){await ensureReferences(db,owner);return;}
 const now=Date.now();
 const ops=[query(db,'INSERT OR IGNORE INTO demo_spaces(owner,created_at) VALUES(?,?)',owner,now)];
 for(const [id,name,role] of [['viewer-a','试玩者 A','voter'],['viewer-b','试玩者 B','voter'],['viewer-c','试玩者 C','voter'],['admin','活动管理员','admin']]){
  ops.push(query(db,'INSERT OR IGNORE INTO demo_actors(owner,id,name,role,eligible) VALUES(?,?,?,?,?)',owner,id,name,role,role==='voter'?1:0));
  if(role==='voter')ops.push(query(db,'INSERT OR IGNORE INTO demo_ballots(owner,actor_id) VALUES(?,?)',owner,id));
 }
 EXAMPLES.forEach(([title,name],i)=>ops.push(query(db,'INSERT OR IGNORE INTO demo_entries(owner,id,actor_id,name,title,url,status,color,submitted_at,published_at,module,power,trial) VALUES(?,?,?,?,?,?,?, ?,?,?,?,?,?)',owner,'work-'+i,'example-'+i,name,title,'','published',i%6,now-i*1000,now-i*1000,1,i%2,0)));
 // Published demo votes are simulated, not real participants. They provide varied socket densities.
 for(let k=0;k<7;k++){
  const id='sample-voter-'+k;const votes=Array.from({length:6},(_,slot)=>({slot,workId:'work-'+((k*3+Math.floor(slot/2)*2)%12),socket:(k+slot*3)%10}));
  ops.push(query(db,'INSERT OR IGNORE INTO demo_actors(owner,id,name,role,eligible) VALUES(?,?,?,?,1)',owner,id,'测试历史投票 '+k,'voter'));
  ops.push(query(db,'INSERT OR IGNORE INTO demo_ballots(owner,actor_id,revision,locked,allocations,confirmed_at) VALUES(?,?,0,1,?,?)',owner,id,JSON.stringify(votes),now));
 }
 await db.batch(ops);await ensureReferences(db,owner);
}
const demoCookie=(owner)=>`uwu_demo=${owner}; Path=/uwu/; Secure; HttpOnly; SameSite=Strict; Max-Age=604800`;
async function getSession(db,owner){
 const sid=owner;
 let session=await get(db,'SELECT actor_id FROM demo_sessions WHERE owner=? AND sid=?',owner,sid);
 if(!session){
  await run(db,'INSERT OR IGNORE INTO demo_sessions(owner,sid,actor_id) VALUES(?,?,?)',owner,sid,'viewer-a');
  session=await get(db,'SELECT actor_id FROM demo_sessions WHERE owner=? AND sid=?',owner,sid);
 }
 const actor=await get(db,'SELECT id,name,role,eligible FROM demo_actors WHERE owner=? AND id=?',owner,session.actor_id);
 return {sid,actor};
}
// This is an identity-reconciliation reference, not an account credential.
// The DB's UNIQUE(code) constraint is the global non-collision guard.
const codeEligibleId=id=>typeof id==='string'&&(id.startsWith('applicant-')||/^viewer-[abc]$/.test(id));
function randomCode(){const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ';let code='';while(code.length<6){const bytes=crypto.getRandomValues(new Uint8Array(12));for(const b of bytes){if(b<234){code+=letters[b%26];if(code.length===6)break;}}}return code;}
async function ensureVerification(db,owner,actorId){
 if(!codeEligibleId(actorId))return null;
 for(let i=0;i<64;i++){
  const existing=await get(db,'SELECT code FROM demo_verification WHERE owner=? AND actor_id=?',owner,actorId);if(existing)return existing;
  await run(db,'INSERT OR IGNORE INTO demo_verification(owner,actor_id,code) VALUES(?,?,?)',owner,actorId,randomCode());
  const row=await get(db,'SELECT code FROM demo_verification WHERE owner=? AND actor_id=?',owner,actorId);if(row)return row;
 }
 throw Error('核对码生成失败');
}
async function readState(db,owner,actor){
 const work=await rows(db,'SELECT id,actor_id,name,title,url,color,status,published_at FROM demo_entries WHERE owner=? AND status=\'published\' ORDER BY CASE WHEN actor_id LIKE \'applicant-%\' THEN 0 WHEN id IN (\'reference-0\',\'reference-1\',\'reference-2\',\'reference-6\') THEN 1 WHEN id LIKE \'reference-%\' THEN 2 ELSE 3 END,published_at DESC,id',owner);
 const all=await rows(db,'SELECT actor_id,allocations FROM demo_ballots WHERE owner=? AND locked=1',owner);
 const counts=new Map(work.map(w=>[w.id,{total:0,sockets:Array.from({length:10},()=>[])}]));
 for(const b of all){for(const a of JSON.parse(b.allocations)){const entry=counts.get(a.workId);if(!entry||!Number.isInteger(a.socket)||a.socket<0||a.socket>9)continue;entry.total++;const i=(a.slot+ [...b.actor_id].reduce((s,c)=>s+c.charCodeAt(0),0))%COLORS.length;entry.sockets[a.socket].push(COLORS[i]);}}
 const coverRows=await rows(db,'SELECT entry_id,CASE WHEN cover_url LIKE \'data:image/jpeg;base64,%\' THEN \'uploaded\' ELSE cover_url END AS cover_url FROM demo_video_covers WHERE owner=?',owner);const covers=new Map(coverRows.map(x=>[x.entry_id,x.cover_url]));const entries=work.map(({actor_id,...w})=>decorate({...w,recipientId:actor_id,isOwn:actor_id===actor.id,...counts.get(w.id)},covers));
 const ballot=actor.role==='voter'?await get(db,'SELECT revision,locked,allocations FROM demo_ballots WHERE owner=? AND actor_id=?',owner,actor.id):null;
 const actors=await rows(db,'SELECT id,name,role,eligible FROM demo_actors WHERE owner=? AND id NOT LIKE \'sample-voter-%\' ORDER BY role,id',owner);
 const mine=await rows(db,'SELECT id,title,status,submitted_at,published_at FROM demo_entries WHERE owner=? AND actor_id=? ORDER BY submitted_at DESC',owner,actor.id);
 const state={demo:true,rule:{limit:LIMIT,perWork:PER_WORK,noSelf:false,deadline:DEADLINE,closed:Date.now()>=DEADLINE},actor,actors,entries,mine,ballot:ballot?{revision:ballot.revision,locked:JSON.parse(ballot.allocations).length>=LIMIT,allocations:JSON.parse(ballot.allocations)}:null};
 if(actor.role==='voter'){state.verification=await ensureVerification(db,owner,actor.id);}
 if(actor.role==='admin'){
  state.pending=await rows(db,'SELECT id,actor_id,name,title,url,contact,module,power,trial,status,submitted_at FROM demo_entries WHERE owner=? AND status=\'pending\' ORDER BY submitted_at,id',owner);
  state.pending=state.pending.map(w=>decorate(w,covers));
  state.manage=await rows(db,'SELECT a.id,a.name,a.eligible,b.locked,b.allocations,b.revision FROM demo_actors a JOIN demo_ballots b ON a.owner=b.owner AND a.id=b.actor_id WHERE a.owner=? AND a.id NOT LIKE \'sample-voter-%\' ORDER BY a.name',owner);
  state.manage=state.manage.map(x=>({...x,allocations:JSON.parse(x.allocations)}));
  state.audit=await rows(db,'SELECT actor_id,event,target,at FROM demo_audit WHERE owner=? ORDER BY at DESC LIMIT 30',owner);
 }
 return state;
}
async function commit(db,owner,actor,body){
 if(actor.role!=='voter'||!actor.eligible)return fail('当前身份没有投票资格。',403);
 if(Date.now()>=DEADLINE)return fail('投票已截止。',403);
 const a=body.allocations;
 if(!Array.isArray(a)||a.length<1||a.length>LIMIT||!Number.isInteger(body.revision))return fail('请选择 1–6 票后确认。');
 const slots=new Set(),counts=new Map();
 for(const v of a){if(!v||!Number.isInteger(v.slot)||v.slot<0||v.slot>=LIMIT||slots.has(v.slot)||typeof v.workId!=='string'||!Number.isInteger(v.socket)||v.socket<0||v.socket>9)return fail('无效票号或重复票。');slots.add(v.slot);counts.set(v.workId,(counts.get(v.workId)||0)+1);if(counts.get(v.workId)>PER_WORK)return fail('同一作品最多 3 票。');}
 for(const id of counts.keys()){const entry=await get(db,'SELECT actor_id,status FROM demo_entries WHERE owner=? AND id=?',owner,id);if(!entry||entry.status!=='published')return fail('只能投已发布作品。');}
 const before=await get(db,'SELECT revision,locked,allocations FROM demo_ballots WHERE owner=? AND actor_id=?',owner,actor.id);
 if(!before||before.revision!==body.revision)return fail('投票状态已变化，请刷新后查看。',409);
 const fixed=JSON.parse(before.allocations);
 if(!fixed.every(v=>a.some(n=>n.slot===v.slot&&n.workId===v.workId&&n.socket===v.socket)))return fail('已确认的票不能修改。',409);
 if(a.length<=fixed.length)return fail('请选择至少一张未确认的票。',409);
 // Conditional update is atomic; stale/replayed or concurrent confirmations cannot add votes twice.
 const clean=a.map(({slot,workId,socket})=>({slot,workId,socket}));
 const result=await run(db,'UPDATE demo_ballots SET allocations=?,locked=1,confirmed_at=?,revision=revision+1 WHERE owner=? AND actor_id=? AND revision=?',JSON.stringify(clean),Date.now(),owner,actor.id,body.revision);
 if(!result.meta?.changes)return fail('投票状态已变化，请刷新后查看。',409);
 await db.batch([audit(db,owner,actor.id,'确认投票',String(clean.length-fixed.length)+' 新票；累计 '+clean.length+' 票')]);return response({ok:true});
}
export async function api(request,env,url){
 if(url.pathname==='/api/visit')return recordVisit(request,env,url);
 if(!env.UWU_DEMO_DB)return fail('独立测试数据库未连接。',503);
 const db=env.UWU_DEMO_DB;
 const isState=request.method==='GET'&&url.pathname==='/api/state';
 const supplied=parseCookies(request.headers.get('Cookie')||'').uwu_demo;
 let owner=typeof supplied==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(supplied)&&await get(db,'SELECT owner FROM demo_spaces WHERE owner=?',supplied)?supplied:null;
 let cookie=null;
 if(!owner){
  if(!isState)return fail('请刷新页面开始独立模拟测试。',401);
  owner=uuid();cookie=demoCookie(owner);
 }
 await ensureSpace(db,owner);const s=await getSession(db,owner);const actor=s.actor;
 if(!actor)return fail('测试身份不存在。',409);
 if(isState)return response(await readState(db,owner,actor),200,cookie?{'Set-Cookie':cookie}:{});
 if(request.method==='GET'&&url.pathname==='/api/cover'){
  const id=asString(url.searchParams.get('id'),100);if(!id)return fail('封面不存在。',404);
  const row=await get(db,'SELECT c.cover_url,e.status,e.actor_id FROM demo_video_covers c JOIN demo_entries e ON e.owner=c.owner AND e.id=c.entry_id WHERE c.owner=? AND c.entry_id=?',owner,id);
  if(!row||(row.status!=='published'&&actor.role!=='admin'&&row.actor_id!==actor.id))return fail('封面不存在。',404);
  const bytes=decodeThumbnail(row.cover_url);if(!bytes)return fail('封面不存在。',404);
  return new Response(bytes,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(request.method!=='POST')return fail('不支持此操作。',405);
 if(request.headers.get('Origin')!==url.origin)return fail('请求来源不正确。',403);
 const text=await readLimited(request,url.pathname==='/api/register'?230000:12000);if(text===null)return fail('表单太长。',413);let body;try{body=JSON.parse(text);}catch{return fail('表单格式错误。');}
 if(url.pathname==='/api/switch'){
  const next=await get(db,'SELECT id FROM demo_actors WHERE owner=? AND id=? AND id NOT LIKE \'sample-voter-%\'',owner,asString(body.id,100));if(!next)return fail('无效测试身份。');await run(db,'UPDATE demo_sessions SET actor_id=? WHERE owner=? AND sid=?',next.id,owner,s.sid);return response({ok:true},200,s.cookie?{'Set-Cookie':s.cookie}:{});
 }
 if(url.pathname==='/api/register'){
  if(Date.now()>=DEADLINE)return fail('报名已截止。',403);
  if(actor.role==='admin')return fail('请切换为报名者进行模拟。',403);
  const name=asString(body.name,60),url=safeUrl(asString(body.url,1000));
  if(!name||!url)return fail('请填写微信昵称与有效 HTTPS/HTTP 视频链接。');
  const title=BILI_COVERS[biliId(url)]?.title||name+' 的作品',contact='';
  if(body.thumbnail!=null&&body.thumbnail!==''&&!decodeThumbnail(body.thumbnail))return fail('缩略图格式或大小不正确。');
  const id=uuid(),now=Date.now();const cover=body.thumbnail||await lookupBiliCover(url);
  // Registration is a new simulated applicant, deliberately not an already-approved voter.
  const applicant='applicant-'+id;
  await db.batch([query(db,'INSERT INTO demo_actors(owner,id,name,role,eligible) VALUES(?,?,?,\'voter\',0)',owner,applicant,name),query(db,'INSERT INTO demo_ballots(owner,actor_id) VALUES(?,?)',owner,applicant),query(db,'INSERT INTO demo_entries(owner,id,actor_id,name,title,url,contact,module,power,trial,status,color,submitted_at) VALUES(?,?,?,?,?,?,?,?,?,?,\'pending\',?,?)',owner,id,applicant,name,title,url,contact,0,0,0,Math.floor(Math.random()*6),now),query(db,'UPDATE demo_sessions SET actor_id=? WHERE owner=? AND sid=?',applicant,owner,s.sid),audit(db,owner,applicant,'提交报名',id)]);
  if(cover)await run(db,'INSERT OR REPLACE INTO demo_video_covers(owner,entry_id,cover_url) VALUES(?,?,?)',owner,id,cover);await ensureVerification(db,owner,applicant);return response({ok:true,id,actorId:applicant});
 }
 if(url.pathname==='/api/confirm')return await commit(db,owner,actor,body);
 if(actor.role!=='admin')return fail('此操作仅测试管理员可执行。',403);
 if(url.pathname==='/api/verify'){
  const id=asString(body.id,100),code=typeof body.code==='string'?body.code.trim().toUpperCase():'';
  if(!codeEligibleId(id)||!(/^[A-Z]{6}$/).test(code))return fail('请输入六位字母核对码。');
  const target=await get(db,"SELECT id FROM demo_actors WHERE owner=? AND id=? AND role='voter'",owner,id);if(!target)return fail('报名不存在。',404);
  const count=await get(db,"SELECT COUNT(*) AS n FROM demo_audit WHERE owner=? AND actor_id=? AND event='核对码尝试' AND target=? AND at>?",owner,actor.id,id,Date.now()-60000);if(count?.n>=5)return fail('尝试次数过多，请一分钟后重试。',429);
  await db.batch([audit(db,owner,actor.id,'核对码尝试',id)]);
  const row=await ensureVerification(db,owner,id);return response({match:row?.code===code});
 }
 if(url.pathname==='/api/publish'){
  const ids=Array.isArray(body.ids)?[...new Set(body.ids.filter(x=>typeof x==='string'))]:[];
  if(!ids.length)return fail('请选择要发布的待审核作品。');
  const ops=[];for(const id of ids){const entry=await get(db,'SELECT actor_id,status FROM demo_entries WHERE owner=? AND id=?',owner,id);if(!entry||entry.status!=='pending')return fail('选择包含已处理或不存在的作品。',409);ops.push(query(db,'UPDATE demo_entries SET status=\'published\',published_at=? WHERE owner=? AND id=? AND status=\'pending\'',Date.now(),owner,id),query(db,'UPDATE demo_actors SET eligible=1 WHERE owner=? AND id=?',owner,entry.actor_id),audit(db,owner,actor.id,'审核发布',id));}
  await db.batch(ops);return response({ok:true,count:ids.length});
 }
 if(url.pathname==='/api/reject'){
  const id=asString(body.id,100);const result=await run(db,'UPDATE demo_entries SET status=\'rejected\' WHERE owner=? AND id=? AND status=\'pending\'',owner,id);if(!result.meta?.changes)return fail('该报名已处理。',409);await db.batch([audit(db,owner,actor.id,'审核退回',id)]);return response({ok:true});
 }
 if(url.pathname==='/api/reset'){
  const id=asString(body.id,100);const result=await run(db,'UPDATE demo_ballots SET locked=0,allocations=\'[]\',confirmed_at=NULL,revision=revision+1 WHERE owner=? AND actor_id=? AND actor_id NOT LIKE \'sample-voter-%\'',owner,id);if(!result.meta?.changes)return fail('该测试投票者不存在。',404);await db.batch([audit(db,owner,actor.id,'管理员撤票并恢复6票',id)]);return response({ok:true});
 }
 return fail('未找到该操作。',404);
}
