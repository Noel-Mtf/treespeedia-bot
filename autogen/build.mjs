// Éjszakai oldalépítés: ../site/public + ../site/firebase.json (a telepítést a workflow végzi).
import fs from "node:fs";import path from "node:path";
import admin from "firebase-admin";
import {buildSite,SITE} from "./sitelib.mjs";
admin.initializeApp({credential:admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});admin.firestore().settings({ignoreUndefinedProperties:true});
const db=admin.firestore();
const get=async p=>{const r=await fetch(SITE+p,{headers:{"Cache-Control":"no-cache"}});if(!r.ok)throw new Error(p+" nem tölthető le: "+r.status);return r.text()};
const shell=await get("/index.html");
if(!shell.includes('"/search/"'))throw new Error("Az élő oldal még a régi index.html. Előbb telepítsd az újat (firebase deploy).");
const articles=(await db.collection("articles").get()).docs.map(d=>({id:d.id,...d.data()}));
if(!articles.length)throw new Error("Nincs egyetlen lap sem, nem telepítek.");
const trs={};for(const d of(await db.collectionGroup("tr").get()).docs){const id=d.ref.parent.parent.id;(trs[id]||(trs[id]={}))[d.id]=d.data()}
const files=buildSite({shell,articles,trs,today:new Date().toISOString().slice(0,10)});
files.set("index.html",shell);
files.set("robots.txt",(await get("/robots.txt").catch(()=>"User-agent: *\nAllow: /\n")).replace(/\nSitemap:.*|$/s,"")+`\nSitemap: ${SITE}/sitemap.xml\n`);
files.set("googledc1fe33686213fac.html","google-site-verification: googledc1fe33686213fac.html\n");
const root=path.resolve("../site");fs.rmSync(root,{recursive:true,force:true});
for(const[f,c]of files){const p=path.join(root,"public",f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,c)}
fs.writeFileSync(path.join(root,"firebase.json"),JSON.stringify({hosting:{public:"public",trailingSlash:false,ignore:["firebase.json","**/.*"],rewrites:[{source:"**",destination:"/index.html"}]}}));
console.log(`Kész: ${articles.length} lap, ${files.size} fájl.`);process.exit(0);
