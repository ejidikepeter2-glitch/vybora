import {adminServices} from "./otp.js";
import {FieldValue} from "firebase-admin/firestore";
import {createHash} from "node:crypto";

type RequestLike={headers?:Record<string,string|string[]|undefined>};
type ApiResponse={response?:any[];errors?:any;results?:number};
const cache=new Map<string,{expires:number;value:any}>();
export const LEAGUES=[
 {id:39,name:"Premier League",country:"England",short:"EPL"},
 {id:140,name:"LaLiga",country:"Spain",short:"LALIGA"},
 {id:135,name:"Serie A",country:"Italy",short:"SERIEA"},
 {id:78,name:"Bundesliga",country:"Germany",short:"BUNDES"},
 {id:61,name:"Ligue 1",country:"France",short:"LIGUE1"},
 {id:2,name:"UEFA Champions League",country:"Europe",short:"UCL"},
 {id:3,name:"UEFA Europa League",country:"Europe",short:"UEL"},
 {id:88,name:"Eredivisie",country:"Netherlands",short:"ERE"},
 {id:94,name:"Primeira Liga",country:"Portugal",short:"PORT"}
] as const;
export async function signedIn(req:RequestLike){
 const h=req.headers?.authorization||req.headers?.Authorization;
 const token=typeof h==="string"&&h.startsWith("Bearer ")?h.slice(7).trim():"";
 if(!token)throw Object.assign(new Error("Sign in to use VYBORA Sports."),{status:401});
 const services=adminServices();
 const decoded=await services.auth.verifyIdToken(token);
 return {uid:decoded.uid,db:services.db};
}
async function reserveFootballQuota(db:any){
 const now=Date.now(),day=new Date(now).toISOString().slice(0,10),minute=Math.floor(now/60000);
 const dayRef=db.collection("sportsApiUsage").doc(day),minuteRef=db.collection("sportsApiUsage").doc(day+"_"+minute);
 await db.runTransaction(async(tx:any)=>{
  const [daily,currentMinute]=await Promise.all([tx.get(dayRef),tx.get(minuteRef)]);
  const dailyCount=Number(daily.data()?.calls||0),minuteCount=Number(currentMinute.data()?.calls||0);
  if(dailyCount>=90)throw Object.assign(new Error("Today's free football-data allowance is nearly used. Please try again after the daily reset."),{status:429});
  if(minuteCount>=8)throw Object.assign(new Error("Too many live-data refreshes at once. Please wait a minute and try again."),{status:429});
  tx.set(dayRef,{calls:dailyCount+1,updatedAt:FieldValue.serverTimestamp()},{merge:true});
  tx.set(minuteRef,{calls:minuteCount+1,updatedAt:FieldValue.serverTimestamp()},{merge:true});
 });
}
export async function football(path:string,ttlMs=30000){
 const key=(process.env.FOOTBALL_API_KEY||"").trim();
 if(!key)throw Object.assign(new Error("Football data is not connected yet. Add FOOTBALL_API_KEY in Vercel to activate live fixtures and markets."),{status:503});
 const url="https://v3.football.api-sports.io/"+path.replace(/^\//,"");
 const cached=cache.get(url);
 if(cached&&cached.expires>Date.now())return cached.value;
 const {db}=adminServices();
 const cacheRef=db.collection("sportsApiCache").doc(createHash("sha256").update(url).digest("hex"));
 const stored=await cacheRef.get();
 if(stored.exists&&Number(stored.data()?.expiresAt||0)>Date.now()){
  const value=stored.data()?.value||[];
  cache.set(url,{expires:Number(stored.data()?.expiresAt),value});
  return value;
 }
 await reserveFootballQuota(db);
 const response=await fetch(url,{headers:{"x-apisports-key":key}});
 if(!response.ok)throw Object.assign(new Error("Football data provider returned HTTP "+response.status+"."),{status:502});
 const data=await response.json() as ApiResponse;
 if(data.errors&&Object.keys(data.errors).length)throw Object.assign(new Error("Football data provider: "+JSON.stringify(data.errors)),{status:502});
 const value=Array.isArray(data.response)?data.response:[];
 const expires=Date.now()+ttlMs;
 cache.set(url,{expires,value});
 await cacheRef.set({value,expiresAt:expires,updatedAt:FieldValue.serverTimestamp()});
 return value;
}
export function seasonFor(date=new Date()){return date.getUTCMonth()<6?date.getUTCFullYear()-1:date.getUTCFullYear();}
export function json(res:any,status:number,data:unknown){return res.status(status).json(data);}
export function normalizeOdds(rows:any[]){
 const row=rows?.[0];
 const bookmakers=row?.bookmakers||[];
 const book=bookmakers[0];
 if(!book)return {bookmaker:null,markets:[]};
 const markets=(book.bets||[]).filter((bet:any)=>/match winner|full time result|1x2|double chance|both teams?.*score|btts|goals over\/under|over\/under|total goals|draw no bet/i.test(String(bet.name||""))).map((bet:any)=>({
  id:String(bet.id),name:String(bet.name||"Market"),
  values:(bet.values||[]).map((v:any)=>({value:String(v.value),odd:Number(v.odd),suspended:Boolean(v.suspended)})).filter((v:any)=>Number.isFinite(v.odd)&&v.odd>1)
 })).filter((m:any)=>m.values.length);
 return {bookmaker:book.name||"Sports data provider",markets};
}
export function sendWalletTransaction(tx:any,uid:string,kind:string,amount:number,description:string,betId?:string){
 return tx.set(tx.db.collection("virtualWalletTransactions").doc(),{
  userId:uid,kind,amount,description,...(betId?{betId}:{}),createdAt:FieldValue.serverTimestamp()
 });
}
