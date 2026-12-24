import admin from "firebase-admin";
import {createCore} from "./core.mjs";
import {refresh} from "./refreshlib.mjs";
const KEYS=(process.env.GEMINI_KEYS_REFRESH||process.env.GEMINI_KEYS||"").split(",").map(s=>s.trim()).filter(Boolean);
if(!KEYS.length)throw new Error("GEMINI_KEYS hiányzik");
admin.initializeApp({credential:admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});admin.firestore().settings({ignoreUndefinedProperties:true});
const db=admin.firestore(),T0=Date.now(),left=()=>45*60000-(Date.now()-T0);
const core=createCore({db,FieldValue:admin.firestore.FieldValue,keys:KEYS,model:process.env.MODEL||"gemini-3.5-flash-lite",tavilyKey:process.env.TAVILY_API_KEY||"",jinaKey:process.env.JINA_API_KEY||"",deadline:left,waitQuota:false});
console.log("Kész:",JSON.stringify(await refresh({db,core,left})));process.exit(0);
