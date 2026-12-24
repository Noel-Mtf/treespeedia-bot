// A várólista feldolgozásának belépési pontja (GitHub Actions hívja 5 percenként).
import admin from "firebase-admin";
import {createCore} from "./core.mjs";
import {processQueue} from "./queuelib.mjs";
const KEYS=(process.env.GEMINI_KEYS||"").split(",").map(s=>s.trim()).filter(Boolean);
const MODEL=process.env.MODEL||"gemini-3.5-flash-lite",MAX_MIN=+process.env.MAX_MIN||20,DAILY_CAP=+process.env.DAILY_CAP||120;
const T0=Date.now(),left=()=>MAX_MIN*60000-(Date.now()-T0);
if(!KEYS.length)throw new Error("GEMINI_KEYS hiányzik");
admin.initializeApp({credential:admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});admin.firestore().settings({ignoreUndefinedProperties:true});
const db=admin.firestore(),FieldValue=admin.firestore.FieldValue;
const core=createCore({db,FieldValue,keys:KEYS,model:MODEL,tavilyKey:process.env.TAVILY_API_KEY||"",jinaKey:process.env.JINA_API_KEY||"",deadline:left,waitQuota:false});
const r=await processQueue({db,core,FieldValue,left,dailyCap:DAILY_CAP,noSearchOK:process.env.ALLOW_NOSEARCH_USER==="true"});
console.log("Kész:",JSON.stringify(r));
process.exit(0);
