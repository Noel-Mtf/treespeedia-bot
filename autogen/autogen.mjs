import admin from "firebase-admin";
const KEYS=(process.env.GEMINI_KEYS||"").split(",").map(s=>s.trim()).filter(Boolean);
const MODEL=process.env.MODEL||"gemini-3.5-flash-lite",COUNT=+process.env.COUNT||5,MAX_MIN=+process.env.MAX_MIN||55,NOSEARCH=process.env.ALLOW_NOSEARCH!=="false";
const T0=Date.now(),left=()=>MAX_MIN*60000-(Date.now()-T0),sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(!KEYS.length)throw new Error("GEMINI_KEYS hiányzik");
admin.initializeApp({credential:admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});
const db=admin.firestore(),TS=()=>admin.firestore.FieldValue.serverTimestamp();
{const mr=db.doc("meta/autogen"),ms=await mr.get();if(process.env.FORCE!=="true"&&ms.exists&&Date.now()-ms.data().ts<45*60000){console.log("Nemrég futott, kihagyom.");process.exit(0)}await mr.set({ts:Date.now()})}
const norm=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim();
const slug=t=>t.trim().replace(/\s+/g,"_").replace(/[\/?#\[\]%\\]/g,"");
const ST={type:"STRING"},SA=i=>({type:"ARRAY",items:i}),SO=p=>({type:"OBJECT",properties:p,required:Object.keys(p)});
const SCH=SO({title:ST,summary:ST,infobox:SA(SO({label:ST,value:ST})),sections:SA(SO({title:ST,level:{type:"INTEGER"},text:ST})),categories:SA(ST),aliases:SA(ST),related:SA(ST),facts:SA(ST),images:SA(SO({query:ST,caption:ST})),verdict:ST,notes:ST});
let kix=0;
async function gem(prompt,{search=false,json=false}={}){let err,all429=true;for(let n=0;n<KEYS.length;n++){const k=(kix+n)%KEYS.length,body={contents:[{role:"user",parts:[{text:prompt}]}]};
 if(search)body.tools=[{google_search:{}}];if(json)body.generationConfig={responseMimeType:"application/json",responseSchema:SCH};
 const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":KEYS[k]},body:JSON.stringify(body)});
 const j=await r.json().catch(()=>({}));if(r.ok){kix=k;return j}
 err=new Error(`${r.status} ${j.error?.message||""}`);if(r.status!==429)all429=false;if(![401,403,429].includes(r.status)&&r.status<500)throw err}err.quota=all429;throw err}
async function gemW(p,o){for(;;){try{return await gem(p,o)}catch(e){if(!e.quota)throw e;if(left()<6*60000)throw new Error("Az időkeret lejárt, a kvóta még tele van");console.log("  a kvóta betelt, várakozás 5 percet…");await sleep(300000)}}}
const text=j=>(j.candidates?.[0]?.content?.parts||[]).map(x=>x.text||"").join("");
function cite(t,md){const en=new TextEncoder();let b=en.encode(t);const ins=(md?.groundingSupports||[]).map(x=>({at:x.segment?.endIndex,ids:[...new Set(x.groundingChunkIndices||[])]})).filter(x=>x.ids.length&&x.at!=null).sort((p,q)=>q.at-p.at);
 for(const{at,ids}of ins){const m=en.encode(ids.map(i=>`[${i+1}]`).join(""));const n=new Uint8Array(b.length+m.length);n.set(b.slice(0,at));n.set(m,at);n.set(b.slice(at),at+m.length);b=n}return new TextDecoder().decode(b)}
function renum(a,src){const used=[];[a.summary,...a.sections.map(x=>x.text),...a.infobox.map(x=>x.value),...a.facts].join(" ").replace(/\[(\d+)\]/g,(m,n)=>{n=+n;if(src[n-1]&&!used.includes(n))used.push(n)});
 const map=Object.fromEntries(used.map((n,i)=>[n,i+1])),rf=t=>t.replace(/\[(\d+)\]/g,(m,n)=>map[+n]?`[${map[+n]}]`:"");
 a.summary=rf(a.summary);a.sections.forEach(x=>x.text=rf(x.text));a.infobox.forEach(x=>x.value=rf(x.value));a.facts=a.facts.map(rf);a.sources=used.map(n=>src[n-1]);return a}
async function findImgs(qs){const out=[];for(const q of qs.slice(0,8)){try{const r=await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=4&gsrsearch=${encodeURIComponent(q.query)}&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=800`);
 const pg=Object.values((await r.json()).query?.pages||{}).sort((x,y)=>x.index-y.index);const p=pg.find(x=>/image\/(jpeg|png)/.test(x.imageinfo?.[0]?.mime)&&x.imageinfo[0].thumburl);
 if(p){const i=p.imageinfo[0],m=i.extmetadata||{};if(!out.some(o=>o.url===i.thumburl))out.push({url:i.thumburl,page:i.descriptionurl,caption:q.caption||"",credit:((m.Artist?.value||"").replace(/<[^>]*>/g,"")+" · "+(m.LicenseShortName?.value||"")).trim()})}}catch{}}return out}
async function exists(t){if((await db.doc("articles/"+slug(t)).get()).exists)return true;return !(await db.collection("articles").where("key","==",norm(t)).limit(1).get()).empty}
async function candidates(){const rs=await db.collection("articles").orderBy("updatedAt","desc").limit(30).get();const day=new Date().toLocaleDateString("sv-SE");const dl=await db.doc("daily/"+day).get();
 let c=[...(dl.exists?(dl.data().topics||[]).map(t=>t.title):[]),...rs.docs.flatMap(d=>d.data().related||[])].filter(Boolean);
 if(c.length<COUNT*3){const have=(await db.collection("articles").orderBy("key").limit(200).get()).docs.map(d=>d.data().title).join(", ");
  try{c.push(...text(await gem(`Sorolj fel 8 fontos, enciklopédikus lapcímet (soronként egyet, más szöveg nélkül), amelyek még nincsenek ezek között: ${have||"(még nincs lap)"}`)).split("\n").map(l=>l.replace(/^[-*\d.\s]+/,"").trim()).filter(Boolean))}catch{}}
 return [...new Set(c)].sort(()=>Math.random()-.5)}
async function claim(t){return db.runTransaction(async tr=>{const r=db.doc("claims/"+slug(t).slice(0,200)),d=await tr.get(r);if(d.exists&&Date.now()-d.data().ts<1800000)return false;tr.set(r,{ts:Date.now()});return true})}
async function make(topic){
 const dp=`Te a Treespeedia enciklopédia szerzője vagy. Írj magyar nyelvű, semleges hangvételű, nagyon részletes, hosszú (legalább 1500 szavas), lexikális stílusú cikket erről: „${topic}”. Használj Google-keresést, és csak ellenőrizhető tényeket írj le. Szerkezet: bevezető bekezdés, majd 8–12 "## Szakasz" címsor ("### Alszakasz" is lehet) alapos bekezdésekkel, egy "ÉRDEKESSÉGEK:" sor pár érdekességgel, végül "INFOBOX:" sor után legfeljebb 8 "címke: érték" sor. Ha a témáról nincs megbízható információ, ne találj ki semmit, csak ennyit írd: NINCS_ADAT.`;
 let r;try{r=await gem(dp,{search:true})}catch(e){if(!e.quota)throw e;if(NOSEARCH){console.log("  keresés nélkül:",topic);r=await gemW(dp.replace("Használj Google-keresést, és csak","Csak"))}else r=await gemW(dp,{search:true})}
 let txt=text(r);const md=r.candidates?.[0]?.groundingMetadata;
 if(/NINCS_ADAT/.test(txt)&&txt.length<200){console.log("  nincs adat:",topic);return false}
 const src=(md?.groundingChunks||[]).map(c=>({title:c.web?.title||"",uri:c.web?.uri||""}));txt=cite(txt,md);
 const e=await gemW(`Te a Treespeedia szerkesztője vagy. Alább egy MI által írt cikkvázlat. A [n] jelölések forráshivatkozások: tartsd meg őket a megfelelő mondatok végén, és ne találj ki újakat. Feladatod: 1) ellenőrizd a tényszerűséget, semlegességet, nyelvhelyességet, ismétléseket; 2) javítsd a hibákat, töröld az alátámasztatlan vagy gyanús állításokat; 3) add vissza a végleges cikket JSON-ban. title: a szokásos cikkcím; summary: bevezető 2–4 mondat; infobox: legfeljebb 8 sor; sections: level 2 vagy 3, a text bekezdései üres sorral elválasztva, a fontos fogalmakat [[Lap címe]] jelöléssel linkeld (legfeljebb 10 helyen); categories: 2–5; aliases: alternatív nevek, az angol névvel is; related: 5 kapcsolódó lapcím; facts: 5–8 rövid, hiteles érdekesség; images: 0–8 kép, mindegyikhez angol Wikimedia Commons keresőkifejezés (query) és magyar képaláírás (caption); verdict: "ok"; notes: egy rövid mondat arról, mit javítottál. A cikk legyen hosszú és részletes: ne rövidíts.\n\nVÁZLAT:\n${txt}`,{json:true});
 let a=JSON.parse(text(e));a.sections=a.sections||[];a.infobox=a.infobox||[];a.facts=a.facts||[];
 const wc=x=>[x.summary,...(x.sections||[]).map(t=>t.text)].join(" ").split(/\s+/).length;
 if(wc(a)<1100||a.facts.length<4){try{const b=JSON.parse(text(await gemW(`Bővítsd ezt a Treespeedia-cikket: legyen legalább 1500 szavas, 8–12 szakasszal, részletes bekezdésekkel, és legyen 5–8 érdekesség a facts mezőben. Csak megbízható tényeket írj. A [n] jelöléseket tartsd meg. A többi mező maradjon, verdict: "ok".\n\n${JSON.stringify(a)}`,{json:true})));if(wc(b)>wc(a)){b.sections=b.sections||[];b.infobox=b.infobox?.length?b.infobox:a.infobox;b.facts=b.facts||[];a=b}}catch(x){console.log("  bővítés sikertelen:",x.message)}}
 a=renum(a,src);const id=slug(a.title);if((await db.doc("articles/"+id).get()).exists)return false;
 const images=await findImgs(a.images||[]),aliases=(a.aliases||[]).slice(0,10);
 const doc={title:a.title,key:norm(a.title),aliases,aliasKeys:[...new Set(aliases.map(norm).filter(Boolean))],image:images[0]?{url:images[0].url,src:images[0].page,lang:"commons"}:null,images,facts:a.facts,summary:a.summary,sections:a.sections,infobox:a.infobox,categories:a.categories||[],related:a.related||[],sources:a.sources,views:0,rev:1,model:MODEL,auto:true,notes:a.notes||"",createdAt:TS(),updatedAt:TS()};
 await db.doc("articles/"+id).set(doc);
 await db.collection(`articles/${id}/revisions`).add({rev:1,ts:TS(),author:"MI (automata)",summary:"Első változat",data:{summary:a.summary,sections:a.sections,infobox:a.infobox,categories:a.categories||[],related:a.related||[],sources:a.sources,facts:a.facts,images}});
 console.log("  kész:",a.title,"|",a.sources.length?"forrásokkal":"forrás nélkül");return true}
let done=0,tries=0;
while(done<COUNT&&left()>4*60000&&tries<COUNT*3){const cs=await candidates();let did=false;
 for(const t of cs){if(done>=COUNT||left()<=4*60000)break;if(await exists(t)||!await claim(t))continue;tries++;did=true;console.log("Lap:",t);
  try{if(await make(t))done++}catch(e){console.log("  hiba:",e.message)}}
 if(!did){console.log("Nincs több jelölt.");break}}
console.log("Összesen elkészült:",done);
