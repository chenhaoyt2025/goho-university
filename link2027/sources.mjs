const videoIds = ["BV1tU4y1d7su","BV1H5ZNBhEqr","BV1pZCGzPEsu"];
const channelIds = ["AlyELj9ber","AA0Np0LODy","AlQo7x0VYt"];
export const originals = [
  ...videoIds.map((clip,i)=>({id:'b'+i,kind:'bilibili',clip,color:i,name:'B 站',title:i===0?'DIY 模块合成器指南 01':'B 站测试作品 '+(i+1),url:'https://www.bilibili.com/video/'+clip+'/'})),
  ...channelIds.map((clip,i)=>({id:'w'+i,kind:'wechat',clip,color:i+3,name:'微信视频号',title:'视频号测试作品 '+(i+1),url:'https://weixin.qq.com/sph/'+clip}))
];
export function bilibiliPlayer(work, muted) {
  if(work.kind!=='bilibili'||!/^BV[a-zA-Z0-9]{10}$/.test(work.clip)) throw new TypeError('Invalid Bilibili video');
  const u=new URL('https://player.bilibili.com/player.html');
  u.search=new URLSearchParams({bvid:work.clip,autoplay:'1',muted:muted?'1':'0',danmaku:'0',p:'1'});
  return u.href;
}
