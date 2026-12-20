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
  const normalized=p.replace(/\s/g,"").replace(/\/|or|,/g,"").replace(/home/g,"h").replace(/draw/g,"d").replace(/away/g,"a");
  return (normalized==="hd"&&["home","draw"].includes(result))||(normalized==="da"&&["draw","away"].includes(result))||(normalized==="ha"&&["home","away"].includes(result))?"win":"loss";
 }
 if(n.includes("over/under")||n.includes("total goals")||n.includes("goals over")||n.includes("goals")){
  const line=Number((p.match(/\d+(?:\.\d+)?/)||[])[0]);
  if(!Number.isFinite(line))return "void";
  if(p.startsWith("over"))return total>line?"win":total<line?"loss":"void";
  if(p.startsWith("under"))return total<line?"win":total>line?"loss":"void";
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
  const rows=await football("fixtures?id="+fixtureId,60*1000),fixture=rows[0];
  if(!fixture)return json(res,404,{error:"Match not found."});
  const status=String(fixture.fixture?.status?.short||"");
  if(!["FT","AET","PEN"].includes(status))return json(res,409,{error:"This match is not officially finished yet. Bets remain open."});
  const home=Number(fixture.goals?.home),away=Number(fixture.goals?.away);
  if(!Number.isFinite(home)||!Number.isFinite(away))return json(res,409,{error:"The final score is not available yet."});
  const snap=await db.collection("virtualBets").where("legsFixtureIds","array-contains",fixtureId).get();
  let settled=0,updated=0;
  for(const betDoc of snap.docs){
   const did=await db.runTransaction(async tx=>{
    const current=await tx.get(betDoc.ref);if(!current.exists||current.data()?.status!=="open")return false;
    const bet=current.data()!,legs=Array.isArray(bet.legs)?bet.legs:[{
     fixtureId:Number(bet.fixtureId),marketName:String(bet.marketName||""),selection:String(bet.selection||""),odds:Number(bet.odds||1),status:"open"
    }];
    let changed=false;
    const next=legs.map((leg:any)=>{
     if(Number(leg.fixtureId)!==fixtureId||leg.status!=="open")return leg;
     changed=true;return {...leg,status:outcome(String(leg.marketName||""),String(leg.selection||""),home,away),finalHome:home,finalAway:away};
    });
    if(!changed)return false;
    const hasLoss=next.some((l:any)=>l.status==="loss");
    const allResolved=next.every((l:any)=>l.status!=="open");
    let finalStatus="open",credit=0,kind="winnings";
    if(hasLoss)finalStatus="lost";
    else if(allResolved){
     const winningLegs=next.filter((l:any)=>l.status==="win");
     if(!winningLegs.length){finalStatus="void";credit=Number(bet.stake||0);kind="refund";}
     else{finalStatus="won";credit=Math.round(Number(bet.stake||0)*winningLegs.reduce((n:number,l:any)=>n*Number(l.odds||1),1)*100)/100;}
    }
    if(finalStatus==="open"){tx.update(betDoc.ref,{legs:next});return false;}
    const walletRef=db.collection("virtualWallets").doc(String(bet.userId)),wallet=await tx.get(walletRef);
    if(!wallet.exists)return false;
    const balance=Number(wallet.data()?.balance||0);
    tx.update(walletRef,{balance:balance+credit,updatedAt:FieldValue.serverTimestamp()});
    tx.update(betDoc.ref,{legs:next,status:finalStatus,payout:credit,settledAt:FieldValue.serverTimestamp(),settlementScore:{home,away}});
    if(credit>0)tx.set(db.collection("virtualWalletTransactions").doc(),{userId:bet.userId,kind,amount:credit,description:(kind==="winnings"?"Won":"Refunded")+" virtual bet",betId:betDoc.id,createdAt:FieldValue.serverTimestamp()});
    return true;
   });
   if(did)settled++;else updated++;
  }
  return json(res,200,{fixtureId,finalScore:{home,away},settled,legsUpdated:updated});
 }catch(e){return json(res,(e as any)?.status||500,{error:e instanceof Error?e.message:"Could not settle virtual bets."});}
}
