import admin from "firebase-admin";
import {createCore} from "./core.mjs";
import {patrol} from "./patrollib.mjs";
const KEYS=(process.env.GEMINI_KEYS||"").split(",").map(s=>s.trim()).filter(Boolean);
if(!KEYS.length)throw new Error("GEMINI_KEYS hiányzik");
admin.initializeApp({credential:admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});admin.firestore().settings({ignoreUndefinedProperties:true});
const db=admin.firestore(),FieldValue=admin.firestore.FieldValue,T0=Date.now(),left=()=>20*60000-(Date.now()-T0);
const core=createCore({db,FieldValue,keys:KEYS,model:process.env.MODEL||"gemini-3.5-flash-lite",tavilyKey:process.env.TAVILY_API_KEY||"",jinaKey:process.env.JINA_API_KEY||"",deadline:left,waitQuota:false});
console.log("Kész:",JSON.stringify(await patrol({db,core,FieldValue,left})));process.exit(0);
