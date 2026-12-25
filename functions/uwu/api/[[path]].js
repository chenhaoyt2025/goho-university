import {api} from '../../../lib/uwu-api.mjs';
export async function onRequest({request,env}) {
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/uwu/api/')) return new Response('Not found',{status:404});
 url.pathname=url.pathname.slice('/uwu'.length);
 try {return await api(request,env,url);}
 catch(e){console.error('UWU demo error',e?.name);return new Response(JSON.stringify({error:'测试服务暂时不可用。'}),{status:500,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});}
}
