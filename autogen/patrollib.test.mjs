import assert from "node:assert/strict";
import test from "node:test";
import {patrol} from "./patrollib.mjs";

async function rollback(previousData){
 const article={id:"demo",title:"Demo",summary:"Edited vandalism",sections:[],infobox:[],categories:[],related:[],sources:[{title:"New source",uri:"https://example.com/new"}],sourceCount:1,grounded:true,facts:[],images:[],rev:2,badRevs:[],notes:"Edited",updatedAt:{toMillis:()=>2}};
 const savedRevisions=[];
 const articleRef={update:async patch=>Object.assign(article,patch)};
 const articleSnap={id:"demo",exists:true,ref:articleRef,data:()=>article};
 const previous={rev:1,author:"editor",data:previousData};
 const collection=(docs=[])=>({where(){return this},orderBy(){return this},limit(){return this},get:async()=>({docs}),add:async value=>savedRevisions.push(value)});
 const db={
  doc:path=>path==="meta/patrol"?{get:async()=>({data:()=>({ts:1})}),set:async()=>{}}:{get:async()=>articleSnap},
  collection:path=>path==="reports"?collection():path==="articles"?collection([articleSnap]):collection([{data:()=>previous}])
 };
 const result=await patrol({db,core:{json:async()=>({verdict:"revert",reason:"vandalism"}),retranslate:async()=>{}},FieldValue:{serverTimestamp:()=>new Date(0)},left:()=>1e9,now:()=>100,log:()=>{}});
 return{article,result,savedRevisions};
}

test("rollback recomputes source count and grounded status from restored sources",async()=>{
 const sources=[{title:"Old source",uri:"https://example.com/old"}];
 const{article,result,savedRevisions}=await rollback({summary:"Restored",sections:[],infobox:[],categories:[],related:[],sources,facts:[],images:[]});
 assert.equal(result.reverted,1);
 assert.deepEqual(article.sources,sources);
 assert.equal(article.sourceCount,1);
 assert.equal(article.grounded,true);
 assert.equal(savedRevisions[0].data.sourceCount,1);
 assert.equal(savedRevisions[0].data.grounded,true);
});

test("rollback clears stale source metadata when the prior revision had no sources",async()=>{
 const{article,result,savedRevisions}=await rollback({summary:"Restored without citations",sections:[],infobox:[],categories:[],related:[],facts:[],images:[]});
 assert.equal(result.reverted,1);
 assert.deepEqual(article.sources,[]);
 assert.equal(article.sourceCount,0);
 assert.equal(article.grounded,false);
 assert.deepEqual(savedRevisions[0].data.sources,[]);
 assert.equal(savedRevisions[0].data.sourceCount,0);
 assert.equal(savedRevisions[0].data.grounded,false);
});
