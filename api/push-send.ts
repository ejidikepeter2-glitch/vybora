import {getMessaging} from "firebase-admin/messaging";
import {adminServices} from "../server/otp.js";
type Request={method?:string;headers?:Record<string,string|string[]|undefined>;body?:any};
type Response={status:(code:number)=>Response;json:(body:unknown)=>void};
export default async function handler(req:Request,res:Response){
 const json=(status:number,data:unknown)=>res.status(status).json(data);
 if(req.method!=="POST")return json(405,{error:"Method not allowed."});
 try{
  const header=req.headers?.authorization||req.headers?.Authorization;
  const token=typeof header==="string"&&header.startsWith("Bearer ")?header.slice(7).trim():"";
  if(!token)return json(401,{error:"Sign in to send a notification."});
  const {auth,db}=adminServices();const decoded=await auth.verifyIdToken(token);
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
  const removals=result.responses.map((r,i)=>!r.success&&r.error&&invalid.has(r.error.code)?db.collection("pushTokens").doc(tokens[i].id).delete():Promise.resolve());
  await Promise.all(removals);
  return json(200,{ok:true,delivered:result.successCount,failed:result.failureCount});
 }catch(error){console.error("push-send error",error);return json(401,{error:"Could not send this push notification."});}
}
