import {createHash} from "node:crypto";
import {FieldValue,adminServices} from "../server/otp.js";
type Request={method?:string;headers?:Record<string,string|string[]|undefined>;body?:any};
type Response={status:(code:number)=>Response;json:(body:unknown)=>void};
export default async function handler(req:Request,res:Response){
 const json=(status:number,data:unknown)=>res.status(status).json(data);
 if(req.method!=="POST")return json(405,{error:"Method not allowed."});
 try{
  const header=req.headers?.authorization||req.headers?.Authorization;
  const token=typeof header==="string"&&header.startsWith("Bearer ")?header.slice(7).trim():"";
  if(!token)return json(401,{error:"Sign in to enable notifications."});
  const {auth,db}=adminServices();const decoded=await auth.verifyIdToken(token);
  const pushToken=typeof req.body?.token==="string"?req.body.token.trim():"";
  if(pushToken.length<20||pushToken.length>4096)return json(400,{error:"Invalid notification device token."});
  const id=decoded.uid+"_"+createHash("sha256").update(pushToken).digest("hex").slice(0,40);
  await db.collection("pushTokens").doc(id).set({userId:decoded.uid,token:pushToken,updatedAt:FieldValue.serverTimestamp()},{merge:true});
  return json(200,{ok:true});
 }catch(error){console.error("push-register error",error);return json(401,{error:"Could not register this device for notifications."});}
}
