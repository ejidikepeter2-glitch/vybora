import {createHmac,randomUUID} from "node:crypto";
import {adminServices} from "../server/otp.js";

type Request = {method?:string;headers?:Record<string,string|string[]|undefined>};
type Response = {status:(code:number)=>Response;json:(body:unknown)=>void};

export default async function handler(req:Request,res:Response){
  const json=(status:number,data:unknown)=>res.status(status).json(data);
  if(req.method!=="GET") return json(405,{error:"Method not allowed."});
  try{
    const authorization=req.headers?.authorization||req.headers?.Authorization;
    const token=typeof authorization==="string"&&authorization.startsWith("Bearer ")
      ?authorization.slice(7).trim():"";
    if(!token) return json(401,{error:"Sign in to upload media."});

    const {auth}=adminServices();
    await auth.verifyIdToken(token);

    const publicKey=process.env.IMAGEKIT_PUBLIC_KEY;
    const privateKey=process.env.IMAGEKIT_PRIVATE_KEY;
    if(!publicKey||!privateKey) return json(503,{error:"Media uploads are not configured yet."});

    const expire=Math.floor(Date.now()/1000)+60*10;
    const uploadToken=randomUUID();
    const signature=createHmac("sha1",privateKey)
      .update(uploadToken+expire)
      .digest("hex");

    return json(200,{token:uploadToken,expire,signature,publicKey});
  }catch(error){
    console.error("imagekit-auth error",error);
    return json(401,{error:"Unable to authorize this upload. Please sign in again."});
  }
}
