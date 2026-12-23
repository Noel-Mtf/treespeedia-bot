// Frissítési kör: a kevés forrású, majd a legrégebben ellenőrzött lapok újraírása, és a hiányzó linkek pótlása.
import {linkCount} from "./core.mjs";
const ms=t=>t?.toMillis?t.toMillis():(+t||0);
export async function refresh({db,core,log=console.log,left=()=>1e9,now=Date.now,count=5,links=10}){
 const all=(await db.collection("articles").get()).docs.map(d=>({id:d.id,...d.data()}));
 const out={rewritten:0,skipped:0,linked:0};
 const weak=a=>(a.sources||[]).length<3?0:1,last=a=>ms(a.checkedAt)||ms(a.createdAt);
 const due=all.filter(a=>now()-last(a)>(weak(a)?30:3)*86400000).sort((a,b)=>weak(a)-weak(b)||last(a)-last(b)).slice(0,count);
 for(const a of due){if(left()<8*60000)break;
  try{const r=await core.rewriteArticle(a.id,"",{onlyIfBetter:true});r.skipped?out.skipped++:out.rewritten++;log("  ",r.skipped?"marad:":"frissítve:",a.title)}
  catch(e){log("  hiba:",a.title,e.message);if(e.quota||e.searchQuota)break}}
 for(const a of all.filter(a=>!a.linkedAt&&linkCount(a)<10&&!due.includes(a)).slice(0,links)){if(left()<4*60000)break;
  try{if(await core.linkArticle(a.id)){out.linked++;log("  linkek pótolva:",a.title)}}catch(e){log("  hiba:",a.title,e.message);if(e.quota)break}}
 return out}
