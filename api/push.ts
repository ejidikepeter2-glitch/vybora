import {createHash} from "node:crypto";
import {getMessaging} from "firebase-admin/messaging";
import {FieldValue,adminServices} from "../server/otp.js";
type Request={method?:string;headers?:Record<string,string|string[]|undefined>;body?:any};
type Response={status:(code:number)=>Response;json:(body:unknown)=>void};
export default async function handler(req:Request,res:Response){
 const json=(status:number,data:unknown)=>res.status(status).json(data);
 if(req.method==="GET"){
  const config={apiKey:process.env.VITE_FIREBASE_API_KEY,authDomain:process.env.VITE_FIREBASE_AUTH_DOMAIN,projectId:process.env.VITE_FIREBASE_PROJECT_ID,appId:process.env.VITE_FIREBASE_APP_ID,messagingSenderId:process.env.VITE_FIREBASE_MESSAGING_SENDER_ID};
  if(Object.values(config).some(v=>!v))return json(503,{error:"Firebase web push configuration is incomplete."});
  return json(200,config);
 }
 if(req.method!=="POST")return json(405,{error:"Method not allowed."});
 try{
  const header=req.headers?.authorization||req.headers?.Authorization;
  const token=typeof header==="string"&&header.startsWith("Bearer ")?header.slice(7).trim():"";
  if(!token)return json(401,{error:"Sign in to manage notifications."});
  const {auth,db}=adminServices(),decoded=await auth.verifyIdToken(token),action=typeof req.body?.action==="string"?req.body.action:"";
  if(action==="register"){
   const pushToken=typeof req.body?.token==="string"?req.body.token.trim():"";
   if(pushToken.length<20||pushToken.length>4096)return json(400,{error:"Invalid notification device token."});
   const id=decoded.uid+"_"+createHash("sha256").update(pushToken).digest("hex").slice(0,40);
   await db.collection("pushTokens").doc(id).set({userId:decoded.uid,token:pushToken,updatedAt:FieldValue.serverTimestamp()},{merge:true});
   return json(200,{ok:true});
  }
  if(action==="send"){
   const notificationId=typeof req.body?.notificationId==="string"?req.body.notificationId:"";
   if(!notificationId)return json(400,{error:"A notification ID is required."});
   const ref=db.collection("notifications").doc(notificationId),snap=await ref.get();
   if(!snap.exists)return json(404,{error:"Notification not found."});
   const n=snap.data()!;
   if(n.actorId!==decoded.uid)return json(403,{error:"You cannot send another member's notification."});
   if(typeof n.receiverId!=="string"||typeof n.title!=="string"||typeof n.body!=="string")return json(400,{error:"Notification data is incomplete."});
   const rows=await db.collection("pushTokens").where("userId","==",n.receiverId).limit(500).get();
   const tokens=rows.docs.map(d=>({id:d.id,token:d.get("token")})).filter(x=>typeof x.token==="string"&&x.token.length>0);
   if(!tokens.length)return json(200,{ok:true,delivered:0,reason:"No registered devices for this recipient."});
   const result=await getMessaging().sendEachForMulticast({tokens:tokens.map(x=>x.token),data:{title:n.title,body:n.body,link:typeof n.link==="string"?n.link:"Home",notificationId}});
   const invalid=new Set(["messaging/invalid-registration-token","messaging/registration-token-not-registered"]);
   await Promise.all(result.responses.map((r,i)=>!r.success&&r.error&&invalid.has(r.error.code)?db.collection("pushTokens").doc(tokens[i].id).delete():Promise.resolve()));
   return json(200,{ok:true,delivered:result.successCount,failed:result.failureCount});
  }
  return json(400,{error:"Choose a valid notification action."});
 }catch(error){console.error("push endpoint error",error);return json(401,{error:"Could not process this notification request."});}
}
