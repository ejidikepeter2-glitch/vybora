import {createHmac,randomInt,timingSafeEqual} from "node:crypto";
import {cert,getApps,initializeApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {FieldValue,getFirestore} from "firebase-admin/firestore";

export function adminServices(){
  const raw=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if(!raw) throw new Error("Server authentication is not configured.");
  const serviceAccount=JSON.parse(raw);
  const app=getApps()[0]||initializeApp({credential:cert(serviceAccount)});
  return {auth:getAuth(app),db:getFirestore(app),pepper:serviceAccount.private_key};
}
export function normalizeEmail(value:unknown){
  if(typeof value!=="string") return "";
  return value.trim().toLowerCase();
}
export function otpHash(email:string,code:string,pepper:string){
  return createHmac("sha256",pepper).update(email+":"+code).digest("hex");
}
export function safeEqual(a:string,b:string){
  const aa=Buffer.from(a,"hex"),bb=Buffer.from(b,"hex");
  return aa.length===bb.length&&timingSafeEqual(aa,bb);
}
export function newOtp(){return String(randomInt(0,1000000)).padStart(6,"0");}
export function validEmail(email:string){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=254;}
export function sendJson(res:any,status:number,data:unknown){res.status(status).json(data);}
export function methodPost(req:any){return req.method==="POST";}
export function parseBody(req:any){return req.body&&typeof req.body==="object"?req.body:{};}
export {FieldValue};
