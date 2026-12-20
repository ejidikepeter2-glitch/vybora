import {FieldValue} from "firebase-admin/firestore";
import {football,json,signedIn} from "../server/sports.js";
type Req={method?:string;headers?:Record<string,string|string[]|undefined>;body?:any};
type Res={status:(n:number)=>Res;json:(v:unknown)=>void};
function outcome(market:string,pick:string,home:number,away:number):"win"|"loss"|"void"{
 const n=market.toLowerCase(),p=pick.toLowerCase(),total=home+away;
 if(n.includes("both teams")||n.includes("both team to score")||n==="btts"){
  const yes=home>0&&away>0;return (p==="yes"&&yes)||(p==="no"&&!yes)?"win":"loss";
 }
 if(n.includes("double chance")){
  const result=home>away?"home":home<away?"away":"draw";
  const includes=p.replace(/\s/g,"").replace(/\/|or|,/g,"").replace(/home/g,"h").replace(/draw/g,"d").replace(/away/g,"a");
  return (includes==="hd"&&["home","draw"].includes(result))||(includes==="da"&&["draw","away"].includes(result))||(includes==="ha"&&["home","away"].includes(result))?"win":"loss";
 }
 if(n.includes("over/under")||n.includes("total goals")||n.includes("goals over")||n.includes("goals")){
  const line=Number((p.match(/\d+(?:\.\d+)?/)||[])[0]);
  if(!Number.isFinite(line))return "void";
  if(p.startsWith("over"))return total>line?"win":"loss";
  if(p.startsWith("under"))return total<line?"win":"loss";
 }
 if(n.includes("winner")||n.includes("1x2")||n.includes("full time result")||n.includes("match result")){
  const result=home>away?"home":home<away?"away":"draw";
  if(p==="home"||p==="1")return result==="home"?"win":"loss";
  if(p==="away"||p==="2")return result==="away"?"win":"loss";
  if(p==="draw"||p==="x")return result==="draw"?"win":"loss";
 }
 if(n.includes("draw no bet")){
  if(home===away)return "void";
  return (p==="home"&&home>away)||(p==="away"&&away>home)?"win":"loss";
 }
 return "void";
}
export default async function handler(req:Req,res:Res){
 if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
 try{
  const {uid,db}=await signedIn(req),fixtureId=Number(req.body?.fixtureId);
  if(!Number.isInteger(fixtureId)||fixtureId<=0)return json(res,400,{error:"A valid fixture ID is required."});
  const rows=await football("fixtures?id="+fixtureId,15000),fixture=rows[0];
  if(!fixture)return json(res,404,{error:"Match not found."});
  const status=String(fixture.fixture?.status?.short||"");
  if(!["FT","AET","PEN"].includes(status))return json(res,409,{error:"This match is not officially finished yet. Bets remain open."});
  const home=Number(fixture.goals?.home),away=Number(fixture.goals?.away);
  if(!Number.isFinite(home)||!Number.isFinite(away))return json(res,409,{error:"The final score is not available yet."});
  const snap=await db.collection("virtualBets").where("fixtureId","==",fixtureId).where("status","==","open").get();
  let settled=0;
  for(const betDoc of snap.docs){
   const betRef=betDoc.ref;
   await db.runTransaction(async tx=>{
    const current=await tx.get(betRef);if(!current.exists||current.data()?.status!=="open")return;
    const bet=current.data()!,result=outcome(String(bet.marketName||""),String(bet.selection||""),home,away);
    const walletRef=db.collection("virtualWallets").doc(String(bet.userId)),wallet=await tx.get(walletRef);
    if(!wallet.exists)return;
    const balance=Number(wallet.data()?.balance||0),credit=result==="win"?Number(bet.potentialReturn||0):result==="void"?Number(bet.stake||0):0;
    tx.update(walletRef,{balance:balance+credit,updatedAt:FieldValue.serverTimestamp()});
    tx.update(betRef,{status:result==="win"?"won":result==="loss"?"lost":"void",finalHome:home,finalAway:away,settledAt:FieldValue.serverTimestamp(),payout:credit});
    if(credit>0)tx.set(db.collection("virtualWalletTransactions").doc(),{userId:bet.userId,kind:result==="win"?"winnings":"refund",amount:credit,description:(result==="win"?"Won":"Refunded")+" virtual bet: "+bet.homeTeam+" vs "+bet.awayTeam,betId:betRef.id,createdAt:FieldValue.serverTimestamp()});
    settled++;
   });
  }
  return json(res,200,{fixtureId,finalScore:{home,away},settled,alreadySettled:snap.size-settled});
 }catch(e){return json(res,(e as any)?.status||500,{error:e instanceof Error?e.message:"Could not settle virtual bets."});}
}
