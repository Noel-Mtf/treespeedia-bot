import assert from "node:assert/strict";
import test from "node:test";
import {buildSite} from "./sitelib.mjs";

const shell='<html lang="en"><head><title>Base</title><meta name="description" content="Base description"></head><body><main id="app"></main></body></html>';

test("pre-rendered citations link to their corresponding source entries",()=>{
 const article={
  id:"Example",lang:"en",title:"Example",summary:"A claim supported by source [2].",
  sections:[{title:"Details",level:2,text:"Another claim [1]."}],
  infobox:[],facts:[],sources:[
   {title:"Unsafe source",uri:"javascript:alert(1)"},
   {title:"Valid source",uri:"https://example.com/source"}
  ]
 };
 const html=buildSite({shell,articles:[article],trs:{},today:"2026-12-24"}).get("en/page/Example/index.html");
 assert.match(html,/<p class="lead">A claim supported by source <sup><a href="#ref-2" aria-label="Source 2">\[2\]<\/a><\/sup>\.<\/p>/);
 assert.match(html,/<p>Another claim <sup><a href="#ref-1" aria-label="Source 1">\[1\]<\/a><\/sup>\.<\/p>/);
 assert.match(html,/<ol id="refs" class="refs">/);
 assert.match(html,/<li id="ref-1">Unsafe source<\/li>/);
 assert.match(html,/<li id="ref-2"><a href="https:\/\/example\.com\/source" rel="noopener nofollow">Valid source<\/a><\/li>/);
 assert.doesNotMatch(html,/href="javascript:/);
});
