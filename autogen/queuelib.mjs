// Várólista-feldolgozó: a böngészőből érkező kéréseket (requests gyűjtemény) dolgozza fel.
import {lc} from "./core.mjs";
const tsMs=t=>t?.toMillis?t.toMillis():(+t||0);
export async function processQueue({db,core,FieldValue,left,log=console.log,now=Date.now,dailyCap=300,noSearchOK=false,maxJobs=40}){
 const TS=()=>FieldValue.serverTimestamp(),day=new Date(now()).toISOString().slice(0,10);
 const res={processed:0,done:0,failed:0,rejected:0,requeued:0};
 // --- takarítás: elakadt, régi kérések és naplók ---
 for(const d of (await db.collection("requests").where("status","==","working").get()).docs){const r=d.data();if(now()-(r.startedAt||0)>25*60000){const tries=(r.tries||0)+1;await d.ref.update(tries>=3?{status:"failed",msg:"timeout",finishedAt:TS()}:{status:"queued",tries})}}
 for(const st of["failed","rejected","done"]){const maxAge=st==="done"?24*3600000:30*60000;
  for(const d of (await db.collection("requests").where("status","==",st).get()).docs){const r=d.data();if(now()-tsMs(r.finishedAt||r.ts)>maxAge)await d.ref.delete()}}
 for(const d of (await db.collection("logs").where("ms0","<",now()-7*86400000).limit(200).get()).docs)await d.ref.delete();
 // --- napi keret ---
 const st=(await db.doc("meta/stats").get()).data()||{};let used=st.day===day?(st.n||0):0;
 const queue=(await db.collection("requests").where("status","==","queued").get()).docs.map(d=>({ref:d.ref,id:d.id,...d.data()})).filter(r=>!(r.retryAt>now())).sort((a,b)=>tsMs(a.ts)-tsMs(b.ts)).slice(0,maxJobs);
 log(`Várólista: ${queue.length} kérés, mai felhasznált: ${used}/${dailyCap}`);
 await db.doc("meta/stats").set({lastQueueRun:now(),queueLen:queue.length,day,n:used},{merge:true});
 for(const req of queue){
  if(left()<3*60000){log("Az időkeret fogy, a többi a következő futásra marad.");break}
  if(used>=dailyCap){log("A napi keret betelt.");break}
  const claimed=await db.runTransaction(async tr=>{const s=await tr.get(req.ref);if(!s.exists||s.data().status!=="queued")return false;tr.update(req.ref,{status:"working",startedAt:now()});return true});if(!claimed)continue;
  const t0=now();let out;
  try{out=await handle(req)}
  catch(e){
   if(e.quota||e.searchQuota){await req.ref.update({status:"queued",retryAt:now()+(e.searchQuota?30:10)*60000,msg:"quota"});res.requeued++;log("  kvóta, később újra:",req.id,e.searchQuota?"(keresés)":"");if(!e.searchQuota)break;continue}
   out=e.code==="nodata"?{status:"failed",msg:"nodata"}:{status:"failed",msg:"error",note:String(e.message).slice(0,300)};log("  hiba:",req.id,e.message)}
  used++;res.processed++;res[out.status]=(res[out.status]||0)+1;
  const{status,msg,note,resultId,resultLang}=out;
  await req.ref.update({status,finishedAt:TS(),...(msg?{msg}:{}),...(note?{note}:{}),...(resultId?{resultId}:{}),...(resultLang?{resultLang}:{})});
  await db.collection("logs").add({ms0:now(),ts:TS(),type:req.type,topic:req.topic||req.articleId||"",lang:req.lang||"",status,msg:msg||"",note:note||"",ms:now()-t0,uid:req.uid||""});
  await db.doc("meta/stats").set({day,n:used,last:now()},{merge:true});
  log(`  ${req.type} ${req.topic||req.articleId||req.id}: ${status}${msg?" ("+msg+")":""}`)}
 return res;
 async function handle(req){const lang=lc(req.lang)||"hu";
  // a kliensből érkező mezők ellenőrzése
  if(req.articleId!==undefined&&(typeof req.articleId!=="string"||!req.articleId||req.articleId.includes("/")))return{status:"failed",msg:"missing"};
  if(["translate","rewrite","edit"].includes(req.type)&&!req.articleId)return{status:"failed",msg:"missing"};
  if(req.type==="edit"){const arr=x=>Array.isArray(x)&&x.length<=60,str=x=>typeof x==="string";
   if(!str(req.summary)||!arr(req.sections)||!req.sections.every(x=>x&&str(x.title)&&str(x.text))||!arr(req.infobox)||!req.infobox.every(x=>x&&str(x.label)&&str(x.value))||!arr(req.categories)||!req.categories.every(str)||JSON.stringify(req.sections).length>200000)return{status:"failed",msg:"error"}}
  if(req.type==="daily"&&!(Math.abs(Date.parse(req.date)-now())<2*86400000))return{status:"failed",msg:"error"};
  switch(req.type){
   case"create":{const topic=String(req.topic||"").trim().slice(0,150);if(!topic)return{status:"failed",msg:"error"};
    let kind=req.kind==="expression"?"expression":"article";
    if(!(await core.findExisting(topic))){const ck=await core.checkTopic(topic+(req.instr?" (a kérő utasítása: "+String(req.instr).slice(0,600)+")":""));if(!ck.ok)return{status:"rejected",msg:"topic_rejected",note:ck.reason};if(ck.kind==="expression")kind="expression"}
    const r=await core.createArticle(topic,lang,{instr:String(req.instr||"").slice(0,600),noSearchOK,kind,onReady:id=>req.ref.update({status:"done",resultId:id,resultLang:lang,finishedAt:TS()})});return{status:"done",resultId:r.id,resultLang:lang}}
   case"translate":{const s=await db.doc("articles/"+req.articleId).get();if(!s.exists)return{status:"failed",msg:"missing"};if(!core.hasLang({id:s.id,...s.data()},lang))await core.translateArticle(req.articleId,lang);return{status:"done",resultId:req.articleId,resultLang:lang}}
   case"rewrite":{const r=await core.rewriteArticle(req.articleId,String(req.instr||"").slice(0,600),{noSearchOK});return{status:"done",resultId:r.id}}
   case"edit":{const r=await core.applyEdit(req);return{...r,resultId:req.articleId}}
   case"daily":{const date=/^\d{4}-\d{2}-\d{2}$/.test(req.date||"")?req.date:new Date(now()).toISOString().slice(0,10);const ex=await db.doc("daily/"+(lang==="hu"?date:date+"_"+lang)).get();if(!ex.exists||!(ex.data().topics||[]).length)await core.makeDaily(lang,date);return{status:"done"}}
   default:return{status:"failed",msg:"error",note:"ismeretlen típus"}}}
}
