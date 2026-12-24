import assert from "node:assert/strict";
import test from "node:test";
import {createCore} from "./core.mjs";

const longText=Array.from({length:160},(_,i)=>`fact${i}`).join(" ");
const article={
 title:"Aurora Borealis",enTitle:"Aurora Borealis",summary:"A summary supported by the available source [1].",infobox:[],
 sections:Array.from({length:8},(_,i)=>({title:`Section ${i+1}`,level:2,text:`Supported statement [1]. ${longText}`})),
 categories:["Science"],aliases:[],related:[],facts:["Fact [1]","Fact 2","Fact 3","Fact 4","Fact 5"],images:[],verdict:"ok",notes:""
};
const unrelatedPage=title=>({title,fullurl:`https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g,"_"))}`,extract:`${title} is a separate subject. ${longText}`});
const relevantPage={title:"Aurora Borealis",fullurl:"https://en.wikipedia.org/wiki/Aurora",extract:`The aurora borealis, also called the northern lights, is a natural light display. ${longText}`};
const offlineArticle={title:"Photosynthesis",enTitle:"Photosynthesis",summary:"Plants use light to make sugars from carbon dioxide and water.",infobox:[],sections:[{title:"Basic idea",level:2,text:"Plants use light energy to make sugars from water and carbon dioxide."}],categories:["Science"],aliases:[],related:[],facts:[],images:[],verdict:"ok",notes:""};
const longOfflineText=Array.from({length:260},(_,i)=>`stable detail ${i}`).join(" ");
const expandedOfflineArticle={...offlineArticle,summary:"Photosynthesis is a process in which plants and some other organisms use light energy to convert carbon dioxide and water into sugars and oxygen.",sections:["Overview","Inputs and outputs","Role of light","Importance"].map(title=>({title,level:2,text:`A widely taught basic explanation of photosynthesis. ${longOfflineText}`})),facts:["It uses light energy.","It uses carbon dioxide.","It uses water.","It produces sugars."]};
const offlineHuArticle={...expandedOfflineArticle,title:"Fotoszintézis",enTitle:"Photosynthesis"};
const translatedArticle={title:"Photosynthesis",summary:"Plants use light to make sugars.",infobox:[],sections:[{title:"Overview",level:2,text:"Plants use light energy."}],facts:[],related:[],timeline:[],synonyms:[],antonyms:[],examples:[]};

function setup(wikiPages,searchText=null,editedArticle=article,allowOffline=false,initialDocs={},options={}){
 const saved=new Map(),initial=new Map(Object.entries(initialDocs)),calls=[],logs=[];
 const fetchFn=async(url,opts={})=>{
  const u=String(url),body=opts.body?JSON.parse(opts.body):null;
  calls.push({url:u,body,headers:opts.headers});
  if(u.includes("generativelanguage.googleapis.com")){
   if(body.tools)return searchText?{ok:true,status:200,json:async()=>typeof searchText==="string"?({candidates:[{content:{parts:[{text:searchText}]}}]}):searchText}:{ok:false,status:options.searchStatus||429,json:async()=>options.searchError||({error:{message:"mock search quota"}})};
   if(body.generationConfig?.responseMimeType==="application/json"){
    const prompt=body.contents[0].parts[0].text;
    let value;
    if(prompt.includes("pontos jelentésellenőrzője"))value=options.meaningDecision||{ok:allowOffline,exactMatch:allowOffline,confidence:allowOffline?"high":"low",definition:allowOffline?"Photosynthesis is the process by which plants use light to make sugars from water and carbon dioxide.":"",reason:allowOffline?"simple topic":"not a simple topic"};
    else if(prompt.includes("Független, forrás nélküli cikkellenőr"))value=options.verifyDecision||{ok:allowOffline,topicMatch:allowOffline,confidence:allowOffline?"high":"low",reason:allowOffline?"topic matches":"uncertain"};
    else if(prompt.includes("Fordítsd le ezt a Treespeedia-enciklopédiás cikket"))value=options.translation||translatedArticle;
    else if(prompt.includes("Bővítsd"))value=options.expandedArticle||editedArticle;
    else if(prompt.includes("idővonal"))value={timeline:[],places:[]};
    else if(prompt.includes("válassz ki 20–30"))value={terms:[]};
    else value=editedArticle;
    return{ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]})};
   }
   return{ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:"Draft composed without Google Search."}]}}]})};
  }
  if(u.includes("api.tavily.com/search"))return options.tavilyStatus&&options.tavilyStatus!==200?{ok:false,status:options.tavilyStatus,json:async()=>({detail:{error:"mock Tavily error"}})}:{ok:true,status:200,json:async()=>options.tavilyResponse||{results:[]}};
  if(u==="https://api.keirolabs.cloud/api/v2/search/lite")return options.keirolabsStatus&&options.keirolabsStatus!==200?{ok:false,status:options.keirolabsStatus,json:async()=>({error:"mock Keirolabs error"})}:{ok:true,status:200,json:async()=>options.keirolabsResponse||{results:[]}};
  if(u.startsWith("https://s.jina.ai/"))return options.jinaStatus&&options.jinaStatus!==200?{ok:false,status:options.jinaStatus,json:async()=>({detail:{error:"mock Jina error"}})}:{ok:true,status:200,json:async()=>options.jinaResponse||{data:[]}};
  if(u.includes("wikipedia.org"))return{ok:true,status:200,json:async()=>({query:{pages:wikiPages}})};
  throw new Error(`Unexpected URL: ${u}`);
 };
 const doc=path=>({
  get:async()=>{const value=saved.get(path)??initial.get(path);return{exists:value!==undefined,data:()=>value}},
  set:async value=>saved.set(path,value),
  update:async value=>saved.set(path,{...(saved.get(path)||initial.get(path)||{}),...value})
 });
 const collection=()=>({where(){return this},limit(){return this},get:async()=>({empty:true,docs:[]}),add:async()=>({id:"revision-1"})});
 const core=createCore({db:{doc,collection},FieldValue:{serverTimestamp:()=>new Date(),arrayUnion:value=>value},keys:options.keys||["test-key"],model:options.model||"mock-model",tavilyKey:options.tavilyKey||"",jinaKey:options.jinaKey||"",fetchFn,log:(...args)=>logs.push(args)});
 return{core,saved,calls,logs};
}

const isGoogleSearch=call=>Boolean(call.body?.tools);

test("logs sanitized structured Gemini 429 diagnostics for each rotated key",async()=>{
 const apiKey="AIzaSyA1abcdefghijklmnopqrstuv",projectId="private-project-123",projectNumber="12345678901234567890",keys=["key-alpha-secret","key-beta-secret"];
 const searchError={error:{code:429,status:"RESOURCE_EXHAUSTED",message:`Quota exceeded for project:${projectId} projects/${projectNumber}; key ${apiKey}`,details:[
  {"@type":"type.googleapis.com/google.rpc.ErrorInfo",reason:"RATE_LIMIT_EXCEEDED",domain:"googleapis.com",metadata:{service:"generativelanguage.googleapis.com",method:"google.ai.generativelanguage.v1beta.GenerativeService.GenerateContent",consumer:`projects/${projectNumber}`,quota_metric:"generativelanguage.googleapis.com/generate_content_free_tier_requests",quota_limit:"GenerateRequestsPerMinutePerProjectPerModel-FreeTier",quota_limit_value:"20",quota_dimensions:{model:"gemini-3.5-flash-lite",location:"global",project_id:projectId}}},
  {"@type":"type.googleapis.com/google.rpc.QuotaFailure",violations:[{subject:`project:${projectNumber}`,description:`Limit reached for projects/${projectId}`}]}]}};
 const{core,logs,calls}=setup([],null,article,false,{}, {keys,model:"gemini-3.5-flash-lite",searchError});
 await assert.rejects(core.createArticle("Aurora Borealis","en"),e=>e.code==="nodata");
 const diagnostics=logs.filter(([message])=>message==="Gemini 429 quota diagnostics:").map(([,detail])=>detail);
 assert.equal(diagnostics.length,2);
 assert.deepEqual(diagnostics.map(d=>[d.keyIndex,d.keyCount]),[[1,2],[2,2]]);
 assert.ok(diagnostics.every(d=>d.model==="gemini-3.5-flash-lite"&&d.httpStatus===429&&d.apiCode===429&&d.apiStatus==="RESOURCE_EXHAUSTED"));
 const info=diagnostics[0].quotaDetails.find(d=>d.type.includes("ErrorInfo"));
 assert.equal(info.reason,"RATE_LIMIT_EXCEEDED");
 assert.equal(info.quotaMetric,"generativelanguage.googleapis.com/generate_content_free_tier_requests");
 assert.equal(info.quotaLimit,"GenerateRequestsPerMinutePerProjectPerModel-FreeTier");
 assert.equal(info.quotaLimitValue,"20");
 assert.deepEqual(info.quotaDimensions,{model:"gemini-3.5-flash-lite",location:"global"});
 const failure=diagnostics[0].quotaDetails.find(d=>d.type.includes("QuotaFailure"));
 assert.equal(failure.violations[0].subject,"project=[redacted]");
 const logged=JSON.stringify(logs);
 for(const secret of[...keys,apiKey,projectId,projectNumber])assert.ok(!logged.includes(secret),`diagnostics leaked ${secret}`);
 assert.deepEqual(calls.filter(isGoogleSearch).map(c=>c.headers["x-goog-api-key"]),keys);
});

test("skips an irrelevant first Wikipedia result and cites the later relevant page",async()=>{
 const{core,saved,calls}=setup([unrelatedPage("Sahara Desert"),relevantPage]);
 const result=await core.createArticle("Aurora Borealis","en");
 const stored=saved.get("articles/Aurora_Borealis");
 assert.equal(result.sources,1);
 assert.equal(result.grounded,true);
 assert.equal(stored.sources[0].title,"Aurora Borealis");
 assert.equal(stored.sources[0].uri,relevantPage.fullurl);
 assert.ok(!calls.some(isGoogleSearch));
});

test("rejects an invented Butterfly Effect Pre PTE page with irrelevant or missing sources",async()=>{
 const irrelevant={candidates:[{content:{parts:[{text:"Unsupported draft."}]},groundingMetadata:{groundingChunks:[{web:{uri:"https://example.com/teaching-theory",title:"Unrelated Teaching Theory"}}],groundingSupports:[{segment:{endIndex:12},groundingChunkIndices:[0]}]}}]};
 const noSource={candidates:[{content:{parts:[{text:"No grounded results."}]}}]};
 for(const search of[irrelevant,noSource]){
  const{core,saved}=setup([unrelatedPage("PTE testing"),unrelatedPage("Butterflies")],search);
  await assert.rejects(core.createArticle("Butterfly Effect Pre PTE","en"),e=>e.code==="nodata");
  assert.equal(saved.size,0);
 }
});

test("allows an exact offline topic to expand beyond 200 words without images or extras",async()=>{
 const{core,saved,calls}=setup([],null,offlineArticle,true,{}, {expandedArticle:expandedOfflineArticle});
 const result=await core.createArticle("Photosynthesis","en");
 const stored=saved.get("articles/Photosynthesis");
 assert.equal(result.offline,true);
 assert.equal(stored.offline,true);
 assert.equal(stored.grounded,false);
 assert.equal(stored.sourceCount,0);
 assert.deepEqual(stored.sources,[]);
 assert.ok(`${stored.summary} ${stored.sections.map(s=>s.text).join(" ")}`.split(/\s+/).length>200);
 assert.equal(stored.sections.length,4);
 assert.deepEqual(stored.images,[]);
 assert.deepEqual(stored.timeline,[]);
 assert.deepEqual(stored.geo,[]);
 assert.ok(!calls.some(c=>c.url.includes("commons.wikimedia.org")||c.url.includes("nominatim.openstreetmap.org")));
 const schemaPrompts=calls.filter(c=>c.body?.generationConfig).map(c=>c.body.contents[0].parts[0].text);
 assert.ok(schemaPrompts.some(p=>p.includes("Bővítsd")&&p.includes("nincs rögzített szó- vagy szakaszkorlát")));
 assert.ok(schemaPrompts.some(p=>p.includes("Független, forrás nélküli cikkellenőr")));
});

test("automatically creates an English translation for a new offline Hungarian page",async()=>{
 const{core,saved}=setup([],null,offlineHuArticle,true,{}, {expandedArticle:offlineHuArticle});
 const result=await core.createArticle("Fotoszintézis","hu");
 assert.equal(result.offline,true);
 assert.ok(saved.has("articles/Photosynthesis/tr/en"));
 assert.equal(saved.get("articles/Photosynthesis/tr/en").title,"Photosynthesis");
 assert.ok(saved.get("articles/Photosynthesis").langs.includes("en"));
});

test("rewrites an offline page and refreshes its existing translation",async()=>{
 const previous={title:"Photosynthesis",enTitle:"Photosynthesis",kind:"article",lang:"en",summary:"Old summary.",sections:[{title:"Old",level:2,text:"Old text."}],langs:["hu"],sources:[],sourceCount:0,rev:1};
 const{core,saved,calls}=setup([],null,offlineArticle,true,{"articles/Photosynthesis":previous},{expandedArticle:expandedOfflineArticle});
 const result=await core.rewriteArticle("Photosynthesis","");
 const stored=saved.get("articles/Photosynthesis");
 assert.equal(result.offline,true);
 assert.equal(stored.offline,true);
 assert.deepEqual(stored.sources,[]);
 assert.ok(saved.has("articles/Photosynthesis/tr/hu"));
 assert.ok(!calls.some(c=>c.url.includes("commons.wikimedia.org")||c.url.includes("nominatim.openstreetmap.org")));
});

test("rejects low-confidence and ambiguous offline meanings",async()=>{
 const decisions=[
  {ok:true,exactMatch:true,confidence:"medium",definition:"A plausible but uncertain meaning for this topic."},
  {ok:true,exactMatch:false,confidence:"high",definition:"Several common meanings may match this title."}
 ];
 for(const meaningDecision of decisions){
  const{core,saved}=setup([],null,offlineArticle,true,{}, {meaningDecision});
  await assert.rejects(core.createArticle("Mercury","en"),e=>e.code==="nodata");
  assert.equal(saved.size,0);
 }
});

test("does not save an offline draft when the final verifier is uncertain",async()=>{
 const{core,saved,calls}=setup([],null,offlineArticle,true,{}, {expandedArticle:expandedOfflineArticle,verifyDecision:{ok:true,topicMatch:true,confidence:"medium",reason:"not certain"}});
 await assert.rejects(core.createArticle("Photosynthesis","en"),e=>e.code==="nodata");
 assert.equal(saved.size,0);
 assert.ok(calls.some(c=>c.body?.generationConfig&&c.body.contents[0].parts[0].text.includes("Független, forrás nélküli cikkellenőr")));
});

test("explicit noSearchOK=false blocks offline creation and rewriting after search quota failure",async()=>{
 const topicArticle={...offlineArticle,title:"Studielink",enTitle:"Studielink"},previous={...topicArticle,kind:"article",lang:"en",langs:[],sources:[],sourceCount:0,rev:1};
 const scenarios=[
  {run:core=>core.createArticle("Studielink","en",{noSearchOK:false}),initialDocs:{}},
  {run:core=>core.rewriteArticle("Studielink","",{noSearchOK:false}),initialDocs:{"articles/Studielink":previous}}
 ];
 for(const scenario of scenarios){
  const{core,saved,calls}=setup([],null,topicArticle,true,scenario.initialDocs);
  await assert.rejects(scenario.run(core),e=>e.code==="nodata");
  assert.equal(saved.size,0);
  assert.ok(!calls.some(c=>c.body?.generationConfig&&c.body.contents[0].parts[0].text.includes("pontos jelentésellenőrzője")));
 }
});

test("uses a relevant Wikipedia result before a successful Google response without citations",async()=>{
 const search={candidates:[{content:{parts:[{text:"Search without grounding."}]}}]};
 const{core,saved,calls}=setup([relevantPage],search);
 const result=await core.createArticle("Aurora Borealis","en");
 assert.equal(result.grounded,true);
 assert.equal(saved.get("articles/Aurora_Borealis").sources[0].uri,relevantPage.fullurl);
 assert.ok(!calls.some(isGoogleSearch));
 assert.ok(!calls.some(c=>c.url.includes("api.tavily.com")||c.url.startsWith("https://s.jina.ai/")));
 assert.ok(calls.findIndex(c=>c.url==="https://api.keirolabs.cloud/api/v2/search/lite")<calls.findIndex(c=>c.url.includes("wikipedia.org")));
});

test("uses Tavily sources first when the optional key is configured",async()=>{
 const page={title:"Aurora Borealis overview",url:"https://science.example.org/aurora-borealis",content:`Aurora Borealis is a natural light display caused by interactions between charged particles and the atmosphere. ${longText}`};
 const{core,saved,calls}=setup([],null,article,false,{}, {tavilyKey:"tvly-test-secret",jinaKey:"jina-test-secret",tavilyResponse:{results:[page]}});
 const result=await core.createArticle("Aurora Borealis","en");
 assert.equal(result.sources,1);
 assert.equal(saved.get("articles/Aurora_Borealis").sources[0].uri,page.url);
 const tavily=calls.find(c=>c.url==="https://api.tavily.com/search");
 assert.equal(tavily.headers.Authorization,"Bearer tvly-test-secret");
 assert.equal(tavily.body.search_depth,"basic");
 assert.ok(calls.some(c=>c.body?.contents?.[0]?.parts?.[0]?.text.includes(page.title)));
 assert.ok(!calls.some(c=>c.url==="https://api.keirolabs.cloud/api/v2/search/lite"||c.url.startsWith("https://s.jina.ai/")||c.url.includes("wikipedia.org")||isGoogleSearch(c)));
 });

test("uses keyless Keirolabs Search Lite after Tavily fails and before Jina",async()=>{
 const page={title:"Aurora Borealis guide",url:"https://science.example.org/aurora-borealis",snippet:`Aurora Borealis, also called the northern lights, is a natural light display in Earth's sky. ${longText}`};
 const{core,saved,calls}=setup([],null,article,false,{}, {tavilyKey:"tvly-test-secret",jinaKey:"jina-test-secret",tavilyStatus:432,keirolabsResponse:{results:[page]}});
 const result=await core.createArticle("Aurora Borealis","en");
 assert.equal(result.sources,1);
 assert.equal(saved.get("articles/Aurora_Borealis").sources[0].uri,page.url);
 const tavilyIndex=calls.findIndex(c=>c.url==="https://api.tavily.com/search"),liteIndex=calls.findIndex(c=>c.url==="https://api.keirolabs.cloud/api/v2/search/lite");
 assert.ok(tavilyIndex>=0&&liteIndex>tavilyIndex);
 assert.deepEqual(calls[liteIndex].body,{query:"Aurora Borealis",count:5});
 assert.deepEqual(calls[liteIndex].headers,{"Content-Type":"application/json"});
 assert.ok(!calls.some(c=>c.url.startsWith("https://s.jina.ai/")||c.url.includes("wikipedia.org")||isGoogleSearch(c)));
});

test("falls through Tavily and keyless Keirolabs Lite to Jina Search",async()=>{
 const page={title:"Aurora Borealis facts",url:"https://astronomy.example.org/aurora-borealis",content:`Aurora Borealis, also called the northern lights, is a visible atmospheric phenomenon. ${longText}`};
 const{core,saved,calls,logs}=setup([],null,article,false,{}, {tavilyKey:"tvly-test-secret",jinaKey:"jina-test-secret",tavilyStatus:432,jinaResponse:{data:[page]}});
 const result=await core.createArticle("Aurora Borealis","en");
 assert.equal(result.sources,1);
 assert.equal(saved.get("articles/Aurora_Borealis").sources[0].uri,page.url);
 const tavilyIndex=calls.findIndex(c=>c.url==="https://api.tavily.com/search"),liteIndex=calls.findIndex(c=>c.url==="https://api.keirolabs.cloud/api/v2/search/lite"),jinaIndex=calls.findIndex(c=>c.url.startsWith("https://s.jina.ai/"));
 assert.ok(tavilyIndex>=0&&liteIndex>tavilyIndex&&jinaIndex>liteIndex);
 assert.equal(calls[liteIndex].headers.Authorization,undefined);
 assert.equal(calls[jinaIndex].headers.Authorization,"Bearer jina-test-secret");
 assert.ok(!calls.some(c=>c.url.includes("wikipedia.org")||isGoogleSearch(c)));
 const logged=JSON.stringify(logs);
 assert.ok(!logged.includes("tvly-test-secret")&&!logged.includes("jina-test-secret"));
});

test("does not allow source-free save when keyless search fails and optional Jina is unset with noSearchOK=false",async()=>{
 const previous={...article,kind:"article",lang:"en",langs:[],sources:[],sourceCount:0,rev:1};
 const scenarios=[
  {run:core=>core.createArticle("Aurora Borealis","en",{noSearchOK:false}),initialDocs:{}},
  {run:core=>core.rewriteArticle("Aurora_Borealis","",{noSearchOK:false}),initialDocs:{"articles/Aurora_Borealis":previous}}
 ];
 for(const scenario of scenarios){
  const{core,saved,calls}=setup([],null,article,false,scenario.initialDocs,{tavilyKey:"tvly-test-secret",tavilyStatus:432,keirolabsStatus:429});
  await assert.rejects(scenario.run(core),e=>e.code==="nodata");
  assert.equal(saved.size,0);
  assert.ok(calls.some(c=>c.url==="https://api.tavily.com/search"));
  assert.ok(calls.some(c=>c.url==="https://api.keirolabs.cloud/api/v2/search/lite"));
  assert.ok(!calls.some(c=>c.url.startsWith("https://s.jina.ai/")));
  assert.ok(calls.some(isGoogleSearch));
  assert.ok(!calls.some(c=>c.body?.generationConfig&&c.body.contents[0].parts[0].text.includes("pontos jelentésellenőrzője")));
 }
});

test("rejects external search results matching only part of a composite topic",async()=>{
 const partial={title:"Butterfly Effect",url:"https://science.example.org/butterfly-effect",content:`The butterfly effect is an idea in chaos theory and has many common examples. ${longText}`};
 const options={tavilyKey:"tvly-test-secret",jinaKey:"jina-test-secret",tavilyResponse:{results:[partial]},jinaResponse:{data:[partial]}};
 const{core,saved,calls}=setup([],null,article,false,{},options);
 await assert.rejects(core.createArticle("Butterfly Effect Pre PTE","en",{noSearchOK:false}),e=>e.code==="nodata");
 assert.equal(saved.size,0);
 assert.ok(calls.some(c=>c.url==="https://api.tavily.com/search"));
 assert.ok(calls.some(c=>c.url==="https://api.keirolabs.cloud/api/v2/search/lite"));
 assert.ok(calls.some(c=>c.url.startsWith("https://s.jina.ai/")));
 assert.ok(calls.some(isGoogleSearch));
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

test("accepts a relevant Google source only when the draft cites its grounding index",async()=>{
 const search={candidates:[{content:{parts:[{text:"A fact."}]},groundingMetadata:{groundingChunks:[{retrievedContext:{uri:"ignored"}},{web:{uri:"https://example.com/aurora-borealis",title:"Aurora Borealis"}}],groundingSupports:[{segment:{endIndex:7},groundingChunkIndices:[1]}]}}]};
 const edited={...article,summary:"A fact [2].",sections:article.sections.map(s=>({...s,text:s.text.replace(/\[1\]/g,"[2]")})),facts:article.facts.map(s=>s.replace(/\[1\]/g,"[2]"))};
 const{core,saved,calls}=setup([],search,edited);
 const result=await core.createArticle("Aurora Borealis","en");
 const stored=saved.get("articles/Aurora_Borealis");
 assert.equal(result.grounded,true);
 assert.deepEqual(stored.sources,[{title:"Aurora Borealis",uri:"https://example.com/aurora-borealis"}]);
 assert.equal(stored.summary,"A fact [1].");
 assert.ok(calls.some(c=>c.body?.generationConfig&&c.body.contents[0].parts[0].text.includes("A fact.[2]")));
});

test("rejects a Google-grounded draft when the final JSON drops its citations",async()=>{
 const search={candidates:[{content:{parts:[{text:"A fact."}]},groundingMetadata:{groundingChunks:[{web:{uri:"https://example.com/aurora-borealis",title:"Aurora Borealis"}}],groundingSupports:[{segment:{endIndex:7},groundingChunkIndices:[0]}]}}]};
 const edited={...article,summary:"An uncited fact.",sections:article.sections.map(s=>({...s,text:s.text.replace(/\[1\]/g," ")})),facts:article.facts.map(s=>s.replace(/\[1\]/g," "))};
 const{core,saved}=setup([],search,edited);
 await assert.rejects(core.createArticle("Aurora Borealis","en"),e=>e.code==="nodata");
 assert.equal(saved.size,0);
});

test("daily generation tolerates an invalid requested date",async()=>{
 const{core,saved}=setup([],"2026 World Event | A current event.");
 const result=await core.makeDaily("en","2026-99-99");
 assert.equal(saved.get(`daily/${result.id}`).topics[0].title,"2026 World Event");
});
