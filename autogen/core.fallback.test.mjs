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

function setup(wikiPages){
 const saved=new Map(),calls=[];
 const fetchFn=async(url,opts={})=>{
  const u=String(url),body=opts.body?JSON.parse(opts.body):null;
  calls.push({url:u,body});
  if(u.includes("generativelanguage.googleapis.com")){
   if(body.tools)return{ok:false,status:429,json:async()=>({error:{message:"mock search quota"}})};
   if(body.generationConfig?.responseMimeType==="application/json"){
    const prompt=body.contents[0].parts[0].text;
    const value=prompt.includes("idővonal")?{timeline:[],places:[]}:prompt.includes("válassz ki 20–30")?{terms:[]}:article;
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
