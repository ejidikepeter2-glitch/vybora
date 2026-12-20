import {FieldValue} from "firebase-admin/firestore";
import {football,json,signedIn} from "../server/sports.js";
type Req={method?:string;headers?:Record<string,string|string[]|undefined>;body?:any};
type Res={status:(n:number)=>Res;json:(v:unknown)=>void};
const validPick=(v:string)=>["home","draw","away"].includes(v);
export default async function handler(req:Req,res:Res){
 try{
  const {uid,db}=await signedIn(req);
  if(req.method==="GET"){
   const [challenges,friendDocs]=await Promise.all([
    db.collection("sportsChallenges").where("participants","array-contains",uid).limit(60).get(),
    db.collection("friendships").where("members","array-contains",uid).get()
   ]);
   const friendIds=friendDocs.docs.map(d=>(d.data().members||[]).find((x:string)=>x!==uid)).filter(Boolean);
   const profiles=await Promise.all(friendIds.map((id:string)=>db.collection("profiles").doc(id).get()));
   const friends=profiles.filter(p=>p.exists).map(p=>({userId:p.id,displayName:p.data()?.displayName||"VYBORA member"}));
   const names=new Map(friends.map((f:any)=>[f.userId,f.displayName]));
   const list=challenges.docs.map(d=>{const x=d.data();return {id:d.id,...x,challengerName:x.challengerId===uid?"You":names.get(x.challengerId)||"Friend",opponentName:x.opponentId===uid?"You":names.get(x.opponentId)||"Friend"};}).sort((a:any,b:any)=>(b.createdAt?._seconds||0)-(a.createdAt?._seconds||0));
   return json(res,200,{challenges:list,friends});
  }
  if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
  const action=String(req.body?.action||"");
  if(action==="create"){
   const opponentId=String(req.body?.opponentId||""),fixtureId=Number(req.body?.fixtureId),selection=String(req.body?.selection||""),stake=Number(req.body?.stake);
   if(!opponentId||opponentId===uid||!Number.isInteger(fixtureId)||!validPick(selection)||!Number.isSafeInteger(stake)||stake<10||stake>5000)
    return json(res,400,{error:"Choose a friend, match, prediction and stake between 10 and 5,000 coins."});
   const friendshipId=[uid,opponentId].sort().join("_"),friendship=await db.collection("friendships").doc(friendshipId).get();
   if(!friendship.exists||!(friendship.data()?.members||[]).includes(uid)||!(friendship.data()?.members||[]).includes(opponentId))
    return json(res,403,{error:"You can only challenge an accepted VYBORA friend."});
   const rows=await football("fixtures?id="+fixtureId,60*1000),fixture=rows[0];
   if(!fixture||new Date(fixture.fixture?.date||0).getTime()<=Date.now()||!["NS","TBD"].includes(String(fixture.fixture?.status?.short||"NS")))
    return json(res,409,{error:"Challenges can only be created before kick-off."});
   const walletRef=db.collection("virtualWallets").doc(uid),challengeRef=db.collection("sportsChallenges").doc();
   await db.runTransaction(async tx=>{
    const wallet=await tx.get(walletRef);
    if(!wallet.exists||Number(wallet.data()?.balance||0)<stake)throw Object.assign(new Error("Your virtual coin balance is too low."),{status:409});
    tx.update(walletRef,{balance:Number(wallet.data()?.balance||0)-stake,updatedAt:FieldValue.serverTimestamp()});
    tx.set(challengeRef,{challengerId:uid,opponentId,participants:[uid,opponentId],fixtureId,leagueName:String(fixture.league?.name||""),homeTeam:String(fixture.teams?.home?.name||""),awayTeam:String(fixture.teams?.away?.name||""),kickoff:fixture.fixture?.date||null,challengerPick:selection,stake,status:"pending",createdAt:FieldValue.serverTimestamp()});
    tx.set(db.collection("virtualWalletTransactions").doc(),{userId:uid,kind:"challenge_stake",amount:-stake,description:"Friend prediction challenge escrow",challengeId:challengeRef.id,createdAt:FieldValue.serverTimestamp()});
    tx.set(db.collection("notifications").doc(),{receiverId:opponentId,actorId:uid,actorName:"A VYBORA friend",type:"sports_challenge",title:"New football prediction challenge",body:"A friend challenged you to predict "+fixture.teams.home.name+" vs "+fixture.teams.away.name+".",link:"Sportsbook",read:false,createdAt:FieldValue.serverTimestamp()});
   });
   return json(res,201,{challengeId:challengeRef.id,status:"pending"});
  }
  if(action==="join"){
   const challengeId=String(req.body?.challengeId||""),selection=String(req.body?.selection||"");
   if(!challengeId||!validPick(selection))return json(res,400,{error:"Choose a valid prediction."});
   const challengeRef=db.collection("sportsChallenges").doc(challengeId),walletRef=db.collection("virtualWallets").doc(uid);
   await db.runTransaction(async tx=>{
    const [challenge,wallet]=await Promise.all([tx.get(challengeRef),tx.get(walletRef)]);
    if(!challenge.exists)throw Object.assign(new Error("Challenge not found."),{status:404});
    const data=challenge.data()!;
    if(data.opponentId!==uid||data.status!=="pending")throw Object.assign(new Error("This challenge is not available to you."),{status:409});
    if(!wallet.exists||Number(wallet.data()?.balance||0)<Number(data.stake))throw Object.assign(new Error("Your virtual coin balance is too low."),{status:409});
    tx.update(walletRef,{balance:Number(wallet.data()?.balance||0)-Number(data.stake),updatedAt:FieldValue.serverTimestamp()});
    tx.update(challengeRef,{opponentPick:selection,status:"active",joinedAt:FieldValue.serverTimestamp()});
    tx.set(db.collection("virtualWalletTransactions").doc(),{userId:uid,kind:"challenge_stake",amount:-Number(data.stake),description:"Friend prediction challenge escrow",challengeId,createdAt:FieldValue.serverTimestamp()});
    tx.set(db.collection("notifications").doc(),{receiverId:data.challengerId,actorId:uid,actorName:"A VYBORA friend",type:"sports_challenge",title:"Your prediction challenge was accepted",body:"Your friend joined your football prediction challenge.",link:"Sportsbook",read:false,createdAt:FieldValue.serverTimestamp()});
   });
   return json(res,200,{status:"active"});
  }
  if(action==="cancel"){
   const challengeId=String(req.body?.challengeId||""),challengeRef=db.collection("sportsChallenges").doc(challengeId),walletRef=db.collection("virtualWallets").doc(uid);
   await db.runTransaction(async tx=>{
    const [challenge,wallet]=await Promise.all([tx.get(challengeRef),tx.get(walletRef)]);
    if(!challenge.exists)throw Object.assign(new Error("Challenge not found."),{status:404});
    const data=challenge.data()!;
    if(data.challengerId!==uid||data.status!=="pending")throw Object.assign(new Error("Only your unaccepted challenge can be cancelled."),{status:409});
    if(!wallet.exists)throw new Error("Your virtual wallet is unavailable.");
    const stake=Number(data.stake||0);
    tx.update(walletRef,{balance:Number(wallet.data()?.balance||0)+stake,updatedAt:FieldValue.serverTimestamp()});
    tx.update(challengeRef,{status:"cancelled",cancelledAt:FieldValue.serverTimestamp()});
    tx.set(db.collection("virtualWalletTransactions").doc(),{userId:uid,kind:"challenge_refund",amount:stake,description:"Cancelled unaccepted friend challenge — stake refunded",challengeId,createdAt:FieldValue.serverTimestamp()});
   });
   return json(res,200,{status:"cancelled"});
  }
  if(action==="settle"){
   const challengeId=String(req.body?.challengeId||"");
   const challengeRef=db.collection("sportsChallenges").doc(challengeId),challenge=await challengeRef.get();
   if(!challenge.exists)return json(res,404,{error:"Challenge not found."});
   const data=challenge.data()!;
   if(!data.participants?.includes(uid))return json(res,403,{error:"Only challenge participants can settle this result."});
   if(data.status!=="active")return json(res,409,{error:"This challenge is not awaiting settlement."});
   const rows=await football("fixtures?id="+Number(data.fixtureId),60*1000),fixture=rows[0];
   if(!fixture||!["FT","AET","PEN"].includes(String(fixture.fixture?.status?.short||"")))return json(res,409,{error:"The match has not officially finished."});
   const home=Number(fixture.goals?.home),away=Number(fixture.goals?.away);
   if(!Number.isFinite(home)||!Number.isFinite(away))return json(res,409,{error:"The final score is unavailable."});
   const result=home>away?"home":home<away?"away":"draw";
   const a=String(data.challengerPick),b=String(data.opponentPick),stake=Number(data.stake);
   const winner=a===b?null:a===result?String(data.challengerId):b===result?String(data.opponentId):null;
   const walletA=db.collection("virtualWallets").doc(String(data.challengerId)),walletB=db.collection("virtualWallets").doc(String(data.opponentId));
   await db.runTransaction(async tx=>{
    const current=await tx.get(challengeRef);if(current.data()?.status!=="active")return;
    const [wa,wb]=await Promise.all([tx.get(walletA),tx.get(walletB)]);
    if(!wa.exists||!wb.exists)throw new Error("A challenge wallet is missing.");
    const payout=winner?stake*2:stake;
    if(winner)tx.update(winner===String(data.challengerId)?walletA:walletB,{balance:Number((winner===String(data.challengerId)?wa:wb).data()?.balance||0)+payout,updatedAt:FieldValue.serverTimestamp()});
    else{
     tx.update(walletA,{balance:Number(wa.data()?.balance||0)+stake,updatedAt:FieldValue.serverTimestamp()});
     tx.update(walletB,{balance:Number(wb.data()?.balance||0)+stake,updatedAt:FieldValue.serverTimestamp()});
    }
    tx.update(challengeRef,{status:winner?"settled":"draw",winnerId:winner,finalHome:home,finalAway:away,settledAt:FieldValue.serverTimestamp()});
    for(const receiverId of [String(data.challengerId),String(data.opponentId)])tx.set(db.collection("notifications").doc(),{receiverId,actorId:uid,actorName:"VYBORA Sports",type:"sports_challenge",title:"Prediction challenge settled",body:winner?(winner===receiverId?"You won the virtual coin challenge.":"Your friend won the virtual coin challenge."):"The challenge tied and both stakes were refunded.",link:"Sportsbook",read:false,createdAt:FieldValue.serverTimestamp()});
    if(winner)tx.set(db.collection("virtualWalletTransactions").doc(),{userId:winner,kind:"challenge_prize",amount:payout,description:"Won friend prediction challenge",challengeId,createdAt:FieldValue.serverTimestamp()});
    else for(const id of [String(data.challengerId),String(data.opponentId)])tx.set(db.collection("virtualWalletTransactions").doc(),{userId:id,kind:"challenge_refund",amount:stake,description:"Prediction challenge tied — stake refunded",challengeId,createdAt:FieldValue.serverTimestamp()});
   });
   return json(res,200,{status:winner?"settled":"draw",winnerId:winner,score:{home,away}});
  }
  return json(res,400,{error:"Unknown challenge action."});
 }catch(e){return json(res,(e as any)?.status||500,{error:e instanceof Error?e.message:"Could not process prediction challenge."});}
}
