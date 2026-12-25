const COOKIE_NAME='uwu_visit_v1';
const TOKEN=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validToken=value=>typeof value==='string'&&TOKEN.test(value)?value.toLowerCase():null;

// Display only a rolling three-digit ornament. Never send the total itself.
// Requested sequence: 979, 989, 999, 900; then tens advance normally with
// carry within this segment (990 -> 000), wrapping at 1000.
export function visitDisplay(count){
  if(!Number.isSafeInteger(count)||count<0)throw Error('invalid visitor aggregate');
  const middle=count<3?979+count*10:(900+((count-3)%100)*10)%1000;
  return '3.14159265358'+String(middle).padStart(3,'0')+'32384626';
}
function readCookie(request){
  for(const part of (request.headers.get('Cookie')||'').split(';')){
    const i=part.indexOf('=');
    if(i>=0&&part.slice(0,i).trim()===COOKIE_NAME)return validToken(part.slice(i+1).trim());
  }
  return null;
}
function publicResponse(data,status=200,cookie){
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if(cookie)headers['Set-Cookie']=COOKIE_NAME+'='+cookie+'; Path=/uwu/; Secure; HttpOnly; SameSite=Strict; Max-Age=31536000';
  return new Response(JSON.stringify(data),{status,headers});
}
export async function recordVisit(request,env,url){
  if(request.method!=='POST')return publicResponse({error:'不支持此操作。'},405);
  if(request.headers.get('Origin')!==url.origin)return publicResponse({error:'请求来源不正确。'},403);
  const site=request.headers.get('Sec-Fetch-Site');
  if(site&&site!=='same-origin')return publicResponse({error:'请求来源不正确。'},403);
  if(!env.UWU_DEMO_DB)return publicResponse({error:'访客计数暂不可用。'},503);
  // A first-party local browser token makes simultaneous first tabs idempotent;
  // the HttpOnly cookie is preferred and covers browsers without localStorage.
  // Neither IP address nor browser fingerprint is read or retained.
  const offered=request.headers.get('X-UWU-Visitor');
  if(offered!==null&&!validToken(offered))return publicResponse({error:'访客标识无效。'},400);
  const existing=readCookie(request);
  const token=existing||validToken(offered)||crypto.randomUUID();
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('uwu-2027:v1:'+token));
  const digest=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
  const db=env.UWU_DEMO_DB;
  await db.prepare('INSERT OR IGNORE INTO uwu_visitors_v1(visitor_digest) VALUES(?)').bind(digest).run();
  const row=await db.prepare('SELECT COUNT(*) AS unique_visitors FROM uwu_visitors_v1').first();
  return publicResponse({display:visitDisplay(row.unique_visitors)},200,existing?undefined:token);
}
