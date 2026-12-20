import {adminServices} from "../server/otp.js";

type Request={method?:string;headers?:Record<string,string|string[]|undefined>};
type Response={status:(code:number)=>Response;json:(body:unknown)=>void};

export default async function handler(req:Request,res:Response){
 const json=(status:number,data:unknown)=>res.status(status).json(data);
 if(req.method!=="GET")return json(405,{error:"Method not allowed."});
 try{
  const header=req.headers?.authorization||req.headers?.Authorization;
  const token=typeof header==="string"&&header.startsWith("Bearer ")?header.slice(7).trim():"";
  if(!token)return json(401,{error:"Sign in to configure a call."});
  const {auth}=adminServices();await auth.verifyIdToken(token);
  const domain=(process.env.METERED_DOMAIN||"").trim().replace(/\/$/,"");
  const apiKey=(process.env.METERED_CREDENTIAL_API_KEY||"").trim();
  if(!domain||!apiKey)return json(503,{error:"TURN relay is not configured. Add the Metered domain and credential API key in Vercel."});
  if(!/^https:\/\/[a-z0-9.-]+\.metered\.live$/i.test(domain))return json(500,{error:"The Metered domain setting is invalid."});
  const response=await fetch(domain+"/api/v1/turn/credentials?apiKey="+encodeURIComponent(apiKey)+"&region=europe");
  if(!response.ok){console.error("Metered TURN request failed",response.status);return json(502,{error:"Metered could not provide TURN servers. Check the credential and plan."});}
  const iceServers=await response.json();
  if(!Array.isArray(iceServers)||!iceServers.length)return json(502,{error:"Metered returned an empty ICE server list."});
  return json(200,{iceServers});
 }catch(error){console.error("turn-ice error",error);return json(401,{error:"Unable to authorize or load call connection settings."});}
}
