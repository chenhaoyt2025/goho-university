export const samples=[
 ["迟一点的底鼓","小满",0],["折起来的节奏","阿岚",1],["夜里调频","小满",2],["声场试切","旧磁带",3],
 ["半格之后","颜十",4],["空插孔","白噪",5],["八拍短路","岑",2],["碎片接力","小鹿",0],
 ["偏移 16","白松",4],["三角回声","阿斐",1],["慢一点响","夜游",5],["重音移位","奈",3]
].map(([title,name,color],id)=>({id,title,name,color,demo:true}));
export function postDemo(all,n){return [{id:1000+n,title:'试验投稿 '+n,name:'小满',color:n%6,demo:true},...all];}
