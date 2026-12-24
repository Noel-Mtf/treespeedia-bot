// Statikus lapok, sitemap és keresőindex előállítása (tiszta függvény, nincs benne hálózat).
import {norm,slug} from "./core.mjs";
export const SITE="https://treespeedia.web.app";
const E=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const RTL=["ar","he","fa","ur","yi","ps"],okLang=c=>/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(c);
const CJK=/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]+/gu;
export function tokens(s){const out=[],n=norm(String(s||""));
 for(const w of n.split(" ")){if(!w)continue;const rest=w.replace(CJK,m=>{for(let i=0;i<Math.max(1,m.length-1);i++)out.push(m.slice(i,i+2));return" "});for(const x of rest.split(" "))if(x.length>1)out.push(x)}return out}
export const shard=t=>t.codePointAt(0).toString(16);
const plain=t=>String(t||"").replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,(m,a,b)=>b||a).replace(/\*\*/g,"").replace(/\[\d+\]/g,"");
const url=(id,l)=>(l?"/"+l:"")+"/page/"+encodeURIComponent(id);
const rich=(t,l)=>E(t).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,(m,a,b)=>`<a href="${url(slug(a.replace(/&amp;/g,"&")),l)}">${b||a}</a>`).replace(/\[(\d+)\]/g,(m,n)=>`<sup><a href="#ref-${n}" aria-label="Source ${n}">[${n}]</a></sup>`);
const paras=(t,l)=>String(t||"").split(/\n{2,}/).filter(Boolean).map(p=>`<p>${rich(p,l)}</p>`).join("");
function body(a,v,l,views){return`<article class="art"><h1>${E(v.title)}</h1><p class="lead">${rich(v.summary,l)}</p>`
 +(v.infobox?.length?`<table>${v.infobox.map(r=>`<tr><th>${E(r.label)}</th><td>${rich(r.value,l)}</td></tr>`).join("")}</table>`:"")
 +(v.sections||[]).map(s=>`<h${s.level===3?3:2}>${E(s.title)}</h${s.level===3?3:2}>${paras(s.text,l)}`).join("")
 +(v.facts?.length?`<ul>${v.facts.map(f=>`<li>${rich(f,l)}</li>`).join("")}</ul>`:"")
 +[["synonyms",v],["antonyms",v],["examples",v]].map(([k])=>v[k]?.length?`<ul class="${k}">${v[k].map(x=>`<li>${rich(x,l)}</li>`).join("")}</ul>`:"").join("")
 +((a.sources||[]).length?`<ol id="refs" class="refs">${a.sources.map((s,i)=>`<li id="ref-${i+1}">${/^https?:\/\//.test(s.uri||"")?`<a href="${E(s.uri)}" rel="noopener nofollow">${E(s.title||s.uri)}</a>`:E(s.title||s.uri||"")}</li>`).join("")}</ol>`:"")
 +`<p>${views.map(x=>`<a href="${url(a.id,x)}" hreflang="${x}">${x}</a>`).join(" · ")}</p></article>`}
function render(shell,{lang,title,desc,canon,alts,html}){
 const must=(s,re,to)=>{if(!re.test(s))throw new Error("Az index.html-ből hiányzik: "+re);return s.replace(re,()=>to)};
 let s=must(shell,/<html[^>]*>/,`<html lang="${lang}"${RTL.includes(lang.split("-")[0])?' dir="rtl"':""}>`);
 s=must(s,/<title>[\s\S]*?<\/title>/,`<title>${E(title)} – Treespeedia</title>`);
 s=must(s,/<meta name="description"[^>]*>/,`<meta name="description" content="${E(desc)}">\n<link rel="canonical" href="${canon}">\n${alts.map(([l,u])=>`<link rel="alternate" hreflang="${l}" href="${u}">`).join("\n")}`);
 return must(s,/<main id="app"><\/main>/,`<main id="app">${html}</main>`)}
/** @returns Map<relatív útvonal, tartalom> */
export function buildSite({shell,articles,trs,today}){
 const files=new Map(),index={},urls=[[SITE+"/",[]]];
 for(const a of articles){
  if(!a.id||/[\/\\]/.test(a.id)||a.id==="."||a.id===".."||!a.title||Buffer.byteLength(a.id)>240)continue;
  const base=a.lang||"hu",versions={[base]:a};
  for(const[l,t]of Object.entries(trs[a.id]||{}))if(okLang(l)&&l!==base&&t.title)versions[l]=t;
  const langs=Object.keys(versions),def=versions.en?"en":base;
  const alts=[...langs.map(l=>[l,SITE+url(a.id,l)]),["x-default",SITE+url(a.id)]];
  for(const l of langs){const v=versions[l];
   const page={lang:l,title:v.title,desc:plain(v.summary).slice(0,160),canon:SITE+url(a.id,l),alts,html:body(a,v,l,langs)};
   files.set(`${l}/page/${a.id}/index.html`,render(shell,page));
   if(l===def)files.set(`page/${a.id}/index.html`,render(shell,page));
   urls.push([SITE+url(a.id,l),alts]);
   const ix=index[l]||(index[l]={docs:[],words:new Map()}),i=ix.docs.push([a.id,v.title,plain(v.summary).slice(0,200)])-1;
   const text=[v.title,v.summary,...(v.sections||[]).flatMap(s=>[s.title,s.text]),...(v.infobox||[]).map(r=>r.value),...(v.facts||[])].map(plain).join(" ");
   for(const w of new Set(tokens(text))){if(!ix.words.has(w))ix.words.set(w,[]);ix.words.get(w).push(i)}
  }
 }
 for(const[l,ix]of Object.entries(index)){const sh={};for(const[w,ids]of ix.words){const k=shard(w);(sh[k]||(sh[k]=Object.create(null)))[w]=ids}
  files.set(`search/${l}/docs.json`,JSON.stringify(ix.docs));
  for(const[k,o]of Object.entries(sh))files.set(`search/${l}/${k}.json`,JSON.stringify(o))}
 files.set("sitemap.xml",`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n`
  +urls.map(([u,al])=>`<url><loc>${E(u)}</loc><lastmod>${today}</lastmod>${al.map(([l,h])=>`<xhtml:link rel="alternate" hreflang="${l}" href="${E(h)}"/>`).join("")}</url>`).join("\n")+"\n</urlset>\n");
 return files}
