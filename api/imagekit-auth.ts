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

    let firebaseAuth;
    try {
      firebaseAuth=adminServices().auth;
    } catch(error) {
      console.error("imagekit-auth server configuration error",error);
      return json(503,{error:"VYBORA media authorization is not configured correctly on the server."});
    }
    try {
      await firebaseAuth.verifyIdToken(token);
    } catch(error) {
      console.error("imagekit-auth token verification error",error);
      return json(401,{error:"Your sign-in session could not be verified. Sign out and sign in again."});
    }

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
    console.error("imagekit-auth unexpected error",error);
    return json(500,{error:"VYBORA could not prepare the media upload. Please try again."});
  }
}
