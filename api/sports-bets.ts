import {FieldValue} from "firebase-admin/firestore";
import {football,json,signedIn,normalizeOdds} from "../server/sports.js";
type Req={method?:string;headers?:Record<string,string|string[]|undefined>;body?:any};
type Res={status:(n:number)=>Res;json:(v:unknown)=>void};
export default async function handler(req:Req,res:Res){
 if(req.method==="GET"){
  try{
   const {uid,db}=await signedIn(req);
   const snap=await db.collection("virtualBets").where("userId","==",uid).orderBy("createdAt","desc").limit(100).get();
   return json(res,200,{bets:snap.docs.map(d=>({id:d.id,...d.data()}))});
  }catch(e){return json(res,(e as any)?.status||500,{error:e instanceof Error?e.message:"Could not load bet history."});}
 }
 if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
 try{
  const {uid,db}=await signedIn(req);
  const fixtureId=Number(req.body?.fixtureId),marketId=String(req.body?.marketId||""),selection=String(req.body?.selection||"").trim(),stake=Number(req.body?.stake);
  if(!Number.isInteger(fixtureId)||fixtureId<=0||!marketId||!selection||!Number.isSafeInteger(stake)||stake<10||stake>5000)
   return json(res,400,{error:"Enter a valid match selection and a stake between 10 and 5,000 coins."});
  const fixtures=await football("fixtures?id="+fixtureId,15000);
  if(!fixtures.length)return json(res,404,{error:"Match not found."});
  const fixture=fixtures[0],status=String(fixture.fixture?.status?.short||"");
  const live=["1H","HT","2H","ET","BT","P","LIVE"].includes(status);
  if(!live&&new Date(fixture.fixture?.date||0).getTime()<=Date.now())return json(res,409,{error:"This market is closed. Refresh the match before placing a bet."});
  const oddsRows=await football((live?"odds/live?fixture=":"odds?fixture=")+fixtureId,10000);
  const odds=normalizeOdds(oddsRows);
  const market=odds.markets.find((m:any)=>String(m.id)===marketId);
  const pick=market?.values?.find((v:any)=>v.value===selection);
  if(!pick||pick.suspended||!Number.isFinite(pick.odd)||pick.odd<=1)return json(res,409,{error:"That selection is unavailable or suspended. Refresh the odds and try again."});
  const walletRef=db.collection("virtualWallets").doc(uid),betRef=db.collection("virtualBets").doc();
  const payout=Math.round(stake*Number(pick.odd)*100)/100;
  await db.runTransaction(async tx=>{
   const wallet=await tx.get(walletRef);
   if(!wallet.exists)throw Object.assign(new Error("Open your virtual wallet first to receive your welcome coins."),{status:409});
   const balance=Number(wallet.data()?.balance||0);
   if(balance<stake)throw Object.assign(new Error("Your virtual coin balance is too low for this stake."),{status:409});
   tx.update(walletRef,{balance:balance-stake,updatedAt:FieldValue.serverTimestamp()});
   tx.set(betRef,{userId:uid,fixtureId,leagueId:Number(fixture.league?.id),leagueName:String(fixture.league?.name||""),homeTeam:String(fixture.teams?.home?.name||""),awayTeam:String(fixture.teams?.away?.name||""),kickoff:fixture.fixture?.date||null,marketId,marketName:market.name,selection,odds:Number(pick.odd),bookmaker:odds.bookmaker||"API-Football",stake,potentialReturn:payout,status:"open",isLive:live,createdAt:FieldValue.serverTimestamp()});
   tx.set(db.collection("virtualWalletTransactions").doc(),{userId:uid,kind:"stake",amount:-stake,description:"Virtual bet: "+fixture.teams?.home?.name+" vs "+fixture.teams?.away?.name+" — "+market.name+": "+selection,betId:betRef.id,createdAt:FieldValue.serverTimestamp()});
  });
  return json(res,201,{betId:betRef.id,stake,odds:Number(pick.odd),potentialReturn:payout,status:"open"});
 }catch(e){return json(res,(e as any)?.status||500,{error:e instanceof Error?e.message:"Could not place virtual bet."});}
}
