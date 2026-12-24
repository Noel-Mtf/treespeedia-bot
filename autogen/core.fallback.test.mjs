import assert from "node:assert/strict";
import test from "node:test";
import {createCore} from "./core.mjs";

const longText=Array.from({length:160},(_,i)=>`fact${i}`).join(" ");
const article={
 title:"Aurora Borealis",enTitle:"Aurora Borealis",summary:"A summary supported by the available source [1].",infobox:[],
 sections:Array.from({length:8},(_,i)=>({title:`Section ${i+1}`,level:2,text:`Supported statement [1]. ${longText}`})),
 categories:["Science"],aliases:[],related:[],facts:["Fact [1]","Fact 2","Fact 3","Fact 4","Fact 5"],images:[],verdict:"ok",notes:""
};
const unrelatedPage=(title)=>({title,fullurl:`https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g,"_"))}`,extract:`${title} is a separate subject. ${longText}`});
const relevantPage={title:"Aurora Borealis",fullurl:"https://en.wikipedia.org/wiki/Aurora",extract:`The aurora borealis, also called the northern lights, is a natural light display. ${longText}`};

function setup(wikiPages,searchText=null,editedArticle=article){
 const saved=new Map(),calls=[];
 const fetchFn=async(url,opts={})=>{
  const u=String(url),body=opts.body?JSON.parse(opts.body):null;
  calls.push({url:u,body});
  if(u.includes("generativelanguage.googleapis.com")){
   if(body.tools)return searchText?{ok:true,status:200,json:async()=>typeof searchText==="string"?({candidates:[{content:{parts:[{text:searchText}]}}]}):searchText}:{ok:false,status:429,json:async()=>({error:{message:"mock search quota"}})};
   if(body.generationConfig?.responseMimeType==="application/json"){
    const prompt=body.contents[0].parts[0].text;
    const value=prompt.includes("idővonal")?{timeline:[],places:[]}:prompt.includes("válassz ki 20–30")?{terms:[]}:editedArticle;
    return{ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]})};
   }
   return{ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:"Draft composed without Google Search."}]}}]})};
  }
  if(u.includes("wikipedia.org"))return{ok:true,status:200,json:async()=>({query:{pages:wikiPages}})};
  throw new Error(`Unexpected URL: ${u}`);
 };
 const doc=path=>({
  get:async()=>({exists:false,data:()=>undefined}),
  set:async value=>saved.set(path,value),
  update:async value=>saved.set(path,{...(saved.get(path)||{}),...value})
 });
 const collection=()=>({where(){return this},limit(){return this},get:async()=>({empty:true,docs:[]}),add:async()=>({id:"revision-1"})});
 const core=createCore({db:{doc,collection},FieldValue:{serverTimestamp:()=>new Date(),arrayUnion:value=>value},keys:["test-key"],model:"mock-model",fetchFn,log:()=>{}});
 return{core,saved,calls};
}

test("skips an irrelevant first Wikipedia result and cites the later relevant page",async()=>{
 const{core,saved}=setup([unrelatedPage("Sahara Desert"),relevantPage]);
 const result=await core.createArticle("Aurora Borealis","en");
 const stored=saved.get("articles/Aurora_Borealis");
 assert.equal(result.sources,1);
 assert.equal(result.grounded,true);
 assert.equal(stored.sources[0].title,"Aurora Borealis");
 assert.equal(stored.sources[0].uri,relevantPage.fullurl);
});

test("uses no Wikipedia source when none of the results clearly match the topic",async()=>{
 const{core,saved,calls}=setup([unrelatedPage("Sahara Desert"),unrelatedPage("Amazon Rainforest")]);
 const result=await core.createArticle("Aurora Borealis","en");
 const stored=saved.get("articles/Aurora_Borealis");
 assert.equal(result.sources,0);
 assert.equal(result.grounded,false);
 assert.deepEqual(stored.sources,[]);
 assert.equal(stored.sourceCount,0);
 assert.ok(calls.some(x=>x.url.includes("generativelanguage.googleapis.com")&&!x.body?.tools&&!x.body?.generationConfig&&x.body.contents[0].parts[0].text.includes("Wikipedia API-ban sem találtam megfelelő oldalt")));
});

test("uses Wikipedia when a successful Google response contains no usable sources",async()=>{
 const search={candidates:[{content:{parts:[{text:"Search without grounding."}]}}]};
 const{core,saved}=setup([relevantPage],search);
 const result=await core.createArticle("Aurora Borealis","en");
 assert.equal(result.grounded,true);
 assert.equal(saved.get("articles/Aurora_Borealis").sources[0].uri,relevantPage.fullurl);
});

test("daily topics use the requested date in their generation prompt",async()=>{
 const{core,saved,calls}=setup([],[
  "Christmas Day | The day celebrates Christmas.",
  "2026 World Event | A current event on the requested date."
 ].join("\n"));
 await core.makeDaily("hu","2026-12-25");
 const stored=saved.get("daily/2026-12-25");
 assert.equal(stored.topics.length,2);
 assert.equal(stored.topics[0].title,"Christmas Day");
 assert.equal(stored.topics[1].title,"2026 World Event");
 assert.ok(calls[0].body.contents[0].parts[0].text.includes("A cél dátum: 2026-12-25"));
});

test("grounding chunk indices remain aligned when a non-web chunk comes first",async()=>{
 const search={candidates:[{content:{parts:[{text:"A fact."}]},groundingMetadata:{groundingChunks:[{retrievedContext:{uri:"ignored"}},{web:{uri:"https://example.com/source",title:"Correct source"}}],groundingSupports:[{segment:{endIndex:7},groundingChunkIndices:[1]}]}}]};
 const edited={...article,summary:"A fact [2].",sections:article.sections.map(s=>({...s,text:s.text.replace(/\[1\]/g,"[2]")})),facts:article.facts.map(s=>s.replace(/\[1\]/g,"[2]"))};
 const{core,saved,calls}=setup([],search,edited);
 const result=await core.createArticle("Aurora Borealis","en");
 const stored=saved.get("articles/Aurora_Borealis");
 assert.equal(result.grounded,true);
 assert.deepEqual(stored.sources,[{title:"Correct source",uri:"https://example.com/source"}]);
 assert.equal(stored.summary,"A fact [1].");
 assert.ok(calls.some(c=>c.body?.generationConfig&&c.body.contents[0].parts[0].text.includes("A fact.[2]")));
});

test("an article without any retained citations is not marked as grounded",async()=>{
 const search={candidates:[{content:{parts:[{text:"A fact."}]},groundingMetadata:{groundingChunks:[{web:{uri:"https://example.com/source",title:"Source"}}]}}]};
 const edited={...article,summary:"An uncited fact.",sections:article.sections.map(s=>({...s,text:s.text.replace(/\[1\]/g,"")})),facts:article.facts.map(s=>s.replace(/\[1\]/g,""))};
 const{core,saved}=setup([],search,edited);
 const result=await core.createArticle("Aurora Borealis","en");
 assert.equal(result.grounded,false);
 assert.equal(saved.get("articles/Aurora_Borealis").sourceCount,0);
});

test("daily generation tolerates an invalid requested date",async()=>{
 const{core,saved}=setup([],"2026 World Event | A current event.");
 const result=await core.makeDaily("en","2026-99-99");
 assert.equal(saved.get(`daily/${result.id}`).topics[0].title,"2026 World Event");
});
