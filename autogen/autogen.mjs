// Automatikus lapgenerálás (óránként): népszerű és kapcsolódó témák lapjait írja meg.
import admin from "firebase-admin";
import {createCore,norm,slug,lc} from "./core.mjs";
const KEYS=(process.env.GEMINI_KEYS||"").split(",").map(s=>s.trim()).filter(Boolean);
const MODEL=process.env.MODEL||"gemini-3.5-flash-lite",COUNT=+process.env.COUNT||5,MAX_MIN=+process.env.MAX_MIN||55,NOSEARCH=process.env.ALLOW_NOSEARCH!=="false",LANG=lc(process.env.AUTOGEN_LANG)||"hu",BACKFILL=+(process.env.BACKFILL??3);
const T0=Date.now(),left=()=>MAX_MIN*60000-(Date.now()-T0);
if(!KEYS.length)throw new Error("GEMINI_KEYS hiányzik");
admin.initializeApp({credential:admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});admin.firestore().settings({ignoreUndefinedProperties:true});
const db=admin.firestore(),FieldValue=admin.firestore.FieldValue;
const core=createCore({db,FieldValue,keys:KEYS,model:MODEL,tavilyKey:process.env.TAVILY_API_KEY||"",jinaKey:process.env.JINA_API_KEY||"",deadline:left,waitQuota:true});
{const mr=db.doc("meta/autogen"),ms=await mr.get();if(process.env.FORCE!=="true"&&ms.exists&&Date.now()-ms.data().ts<45*60000){console.log("Nemrég futott, kihagyom.");process.exit(0)}await mr.set({ts:Date.now()})}
async function candidates(){const rs=await db.collection("articles").orderBy("updatedAt","desc").limit(30).get();const day=new Date().toLocaleDateString("sv-SE");const dl=await db.doc("daily/"+day).get();
 let c=[...(dl.exists?(dl.data().topics||[]).map(t=>t.title):[]),...rs.docs.flatMap(d=>d.data().related||[])].filter(Boolean);
 if(c.length<COUNT*3){const have=(await db.collection("articles").orderBy("key").limit(200).get()).docs.map(d=>d.data().title).join(", ");
  try{const t=(await core.gem(`Sorolj fel 8 fontos, enciklopédikus lapcímet (soronként egyet, más szöveg nélkül), amelyek még nincsenek ezek között: ${have||"(még nincs lap)"}`)).candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("")||"";c.push(...t.split("\n").map(l=>l.replace(/^[-*\d.\s]+/,"").trim()).filter(Boolean))}catch{}}
 return [...new Set(c)].sort(()=>Math.random()-.5)}
async function claim(t){return db.runTransaction(async tr=>{const r=db.doc("claims/"+slug(t).slice(0,200)),d=await tr.get(r);if(d.exists&&Date.now()-d.data().ts<1800000)return false;tr.set(r,{ts:Date.now()});return true})}
let done=0,tries=0;
while(done<COUNT&&left()>4*60000&&tries<COUNT*3){const cs=await candidates();let did=false;
 for(const t of cs){if(done>=COUNT||left()<=4*60000)break;if(await core.findExisting(t)||!await claim(t))continue;tries++;did=true;console.log("Lap:",t);
  try{const r=await core.createArticle(t,LANG,{noSearchOK:NOSEARCH});if(!r.existing){done++;console.log("  kész:",r.title,"|",r.sources?"forrásokkal":"forrás nélkül")}}catch(e){console.log("  hiba:",e.code==="nodata"?"nincs adat":e.message)}}
 if(!did){console.log("Nincs több jelölt.");break}}
console.log("Összesen elkészült:",done);
if(BACKFILL>0&&left()>8*60000){const n=await core.backfillEnglish(BACKFILL);console.log("Angol változat készült:",n)}
process.exit(0);
