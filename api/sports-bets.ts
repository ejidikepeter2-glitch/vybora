import {FieldValue} from "firebase-admin/firestore";
import {football,json,signedIn,normalizeOdds} from "../server/sports.js";
type Req={method?:string;headers?:Record<string,string|string[]|undefined>;body?:any;query?:Record<string,string|string[]|undefined>};
type Res={status:(n:number)=>Res;json:(v:unknown)=>void};
export default async function handler(req:Req,res:Res){
 try{
  const {uid,db}=await signedIn(req);
  if(req.method==="GET"){
   const snap=await db.collection("virtualBets").where("userId","==",uid).limit(100).get();
   return json(res,200,{bets:snap.docs.map(d=>({id:d.id,...d.data()})).sort((a:any,b:any)=>(b.createdAt?._seconds||0)-(a.createdAt?._seconds||0))});
  }
  if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
  const input=Array.isArray(req.body?.selections)?req.body.selections:[req.body];
  const stake=Number(req.body?.stake);
  if(!input.length||input.length>10||!Number.isSafeInteger(stake)||stake<10||stake>5000)
   return json(res,400,{error:"Add 1–10 selections and enter a whole-number stake between 10 and 5,000 coins."});
  const fixtureIds=input.map((x:any)=>Number(x.fixtureId));
  if(fixtureIds.some((id:number)=>!Number.isInteger(id)||id<=0)||new Set(fixtureIds).size!==fixtureIds.length)
   return json(res,400,{error:"Each accumulator selection must be from a different valid match."});
  const legs=await Promise.all(input.map(async(x:any)=>{
   const marketId=String(x.marketId||""),selection=String(x.selection||"").trim();
   if(!marketId||!selection)throw Object.assign(new Error("One selection is incomplete."),{status:400});
   const rows=await football("fixtures?id="+Number(x.fixtureId),60*1000),fixture=rows[0];
   if(!fixture)throw Object.assign(new Error("A selected match could not be found."),{status:404});
   const status=String(fixture.fixture?.status?.short||""),live=["1H","HT","2H","ET","BT","P","LIVE"].includes(status);
   if(!live&&new Date(fixture.fixture?.date||0).getTime()<=Date.now())throw Object.assign(new Error("A selected market is closed. Refresh the fixtures and try again."),{status:409});
   const oddsRows=await football((live?"odds/live?fixture=":"odds?fixture=")+Number(x.fixtureId),live?30*1000:3*60*60*1000);
   const odds=normalizeOdds(oddsRows),market=odds.markets.find((m:any)=>String(m.id)===marketId),pick=market?.values?.find((v:any)=>v.value===selection);
   if(!pick||pick.suspended||!Number.isFinite(pick.odd)||pick.odd<=1)throw Object.assign(new Error("One of your selections has changed, closed or been suspended. Refresh the bet slip."),{status:409});
   return {fixtureId:Number(x.fixtureId),leagueId:Number(fixture.league?.id),leagueName:String(fixture.league?.name||""),homeTeam:String(fixture.teams?.home?.name||""),awayTeam:String(fixture.teams?.away?.name||""),kickoff:fixture.fixture?.date||null,marketId,marketName:market.name,selection,odds:Number(pick.odd),bookmaker:odds.bookmaker||"API-Football",isLive:live,status:"open"};
  }));
  const combinedOdds=legs.reduce((n:any,l:any)=>n*l.odds,1),potentialReturn=Math.round(stake*combinedOdds*100)/100;
  const walletRef=db.collection("virtualWallets").doc(uid),betRef=db.collection("virtualBets").doc();
  await db.runTransaction(async tx=>{
   const wallet=await tx.get(walletRef);
   if(!wallet.exists)throw Object.assign(new Error("Open your virtual wallet first to receive your welcome coins."),{status:409});
   const balance=Number(wallet.data()?.balance||0);
   if(balance<stake)throw Object.assign(new Error("Your virtual coin balance is too low for this stake."),{status:409});
   tx.update(walletRef,{balance:balance-stake,updatedAt:FieldValue.serverTimestamp()});
   tx.set(betRef,{userId:uid,legs,legsFixtureIds:fixtureIds,stake,combinedOdds,potentialReturn,status:"open",createdAt:FieldValue.serverTimestamp()});
   tx.set(db.collection("virtualWalletTransactions").doc(),{userId:uid,kind:"stake",amount:-stake,description:(legs.length>1?"Accumulator":"Virtual bet")+": "+legs.map((l:any)=>l.homeTeam+" vs "+l.awayTeam+" — "+l.selection).join(" | "),betId:betRef.id,createdAt:FieldValue.serverTimestamp()});
  });
  return json(res,201,{betId:betRef.id,stake,combinedOdds,potentialReturn,status:"open",selections:legs.length});
 }catch(e){return json(res,(e as any)?.status||500,{error:e instanceof Error?e.message:"Could not process virtual bet."});}
}
