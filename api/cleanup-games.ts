import {createHash} from "node:crypto";
import {adminServices,FieldValue} from "../server/otp.js";

const HOUR=60*60*1000;
const MAX_ROOMS_PER_GAME=25;
const hash=(uid:string,key:string)=>createHash("sha256").update(uid+":"+key).digest("hex");
const isBot=(uid:string)=>uid.startsWith("__");
type Refund={uid:string;amount:number;feature:string;description:string};

async function deleteDocs(db:any,docs:any[]){
  for(let i=0;i<docs.length;i+=400){
    const batch=db.batch();
    for(const doc of docs.slice(i,i+400))batch.delete(doc.ref||doc);
    await batch.commit();
  }
}
async function purgeRoom(db:any,collection:string,id:string,privateCollection:string|null,subcollection:string|null){
  if(subcollection){
    const entries=await db.collection(collection).doc(id).collection(subcollection).get();
    if(!entries.empty)await deleteDocs(db,entries.docs);
  }
  if(privateCollection)await db.collection(privateCollection).doc(id).delete().catch(()=>{});
  if(collection==="ticTacToeMatches"){
    const queued=await db.collection("ticTacToeQueue").where("matchId","==",id).get();
    if(!queued.empty)await deleteDocs(db,queued.docs);
  }
  await db.collection(collection).doc(id).delete();
}
function refundList(type:string,data:any,entries:any[]):Refund[]{
  if(type==="poker"){
    return (Array.isArray(data.seats)?data.seats:[])
      .filter((s:any)=>s?.uid&&!isBot(String(s.uid)))
      .map((s:any)=>({uid:String(s.uid),amount:Number(data.buyIn||0)+Number(data.fee||0),feature:"poker",description:"Refund for Poker table expired after one hour"}));
  }
  if(type==="jack-mate"){
    return entries.map((d:any)=>d.data()).filter((p:any)=>p?.uid&&!isBot(String(p.uid))&&!p.isBot)
      .map((p:any)=>({uid:String(p.uid),amount:Number(p.stake||0),feature:"jack-mate",description:"Refund for Jack n Mate round expired after one hour"}));
  }
  const ids=Array.isArray(data.playerIds)?data.playerIds:
    [data.players?.X,data.players?.O].filter(Boolean);
  const unique=[...new Set(ids.filter((v:any)=>typeof v==="string"&&!isBot(v)))] as string[];
  const stake=Number(data.stake||0);
  return unique.filter(uid=>stake>0).map(uid=>({uid,amount:stake,feature:type==="cricket"?"cricket":"tic-tac-toe",description:"Refund for "+(type==="cricket"?"Cricket match":"Tic Tac Toe match")+" expired after one hour"}));
}
async function expireOne(db:any,config:{type:string;collection:string;privateCollection:string|null;subcollection:string|null},doc:any,cutoff:number){
  const ref=doc.ref,id=doc.id;
  const outcome=await db.runTransaction(async(tx:any)=>{
    const snap=await tx.get(ref);
    if(!snap.exists)return{expired:false,entries:[]};
    const data=snap.data()||{};
    if(!["waiting","playing","open"].includes(String(data.status||"")))return{expired:false,entries:[]};
    const created=Number(data.createdAtMs||0);
    if(!created||created>cutoff)return{expired:false,entries:[]};
    let entries:any[]=[];
    if(config.subcollection){
      const entrySnap=await tx.get(ref.collection(config.subcollection));
      entries=entrySnap.docs;
    }
    const refunds=refundList(config.type,data,entries);
    const ledgerKey=(uid:string)=>"game-expiry:"+config.type+":"+id+":"+uid;
    const refs=refunds.map(r=>({refund:r,wallet:db.collection("wallets").doc(r.uid),ledger:db.collection("walletTransactions").doc(hash(r.uid,ledgerKey(r.uid)))}));
    const snapshots=await Promise.all(refs.flatMap(x=>[tx.get(x.wallet),tx.get(x.ledger)]));
    const stamp=FieldValue.serverTimestamp();
    for(let i=0;i<refs.length;i++){
      const {refund,wallet,ledger}=refs[i],walletSnap=snapshots[i*2],ledgerSnap=snapshots[i*2+1];
      if(ledgerSnap.exists)continue;
      const balance=Number(walletSnap.data()?.ecoinBalance||0);
      if(!Number.isSafeInteger(refund.amount)||refund.amount<=0||!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(balance+refund.amount))throw new Error("Invalid Ecoin balance while expiring "+config.type+" room "+id+".");
      const next=balance+refund.amount;
      if(walletSnap.exists)tx.update(wallet,{ecoinBalance:next,updatedAt:stamp});
      else tx.create(wallet,{userId:refund.uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});
      tx.create(ledger,{userId:refund.uid,currency:"ecoin",amount:refund.amount,balanceAfter:next,feature:refund.feature,type:"refund",description:refund.description,referenceId:id,idempotencyKey:ledgerKey(refund.uid),createdAt:stamp});
    }
    tx.update(ref,{status:"expired",expiredAt:stamp,expiryReason:"Unfinished game room exceeded the one-hour limit",updatedAt:stamp});
    return{expired:true,entries};
  });
  if(outcome.expired){
    await purgeRoom(db,config.collection,id,config.privateCollection,config.subcollection);
    return true;
  }
  return false;
}
async function processGame(db:any,config:{type:string;collection:string;privateCollection:string|null;subcollection:string|null},cutoff:number){
  let count=0;
  for(const status of (config.type==="jack-mate"?["open"]:["waiting","playing"])){
    const snap=await db.collection(config.collection).where("status","==",status).limit(250).get();
    const candidates=snap.docs.filter((d:any)=>Number(d.data()?.createdAtMs||0)>0&&Number(d.data()?.createdAtMs||0)<=cutoff).slice(0,MAX_ROOMS_PER_GAME-count);
    for(const doc of candidates){
      if(await expireOne(db,config,doc,cutoff))count++;
      if(count>=MAX_ROOMS_PER_GAME)break;
    }
  }
  return count;
}
export default async function handler(req:any,res:any){
  if(req.method!=="GET"&&req.method!=="POST")return res.status(405).json({error:"Method not allowed."});
  const secret=String(process.env.CRON_SECRET||"");
  const authorization=String(req.headers.authorization||"");
  if(!secret||authorization!=="Bearer "+secret)return res.status(401).json({error:"Unauthorized scheduled cleanup request."});
  try{
    const {db}=adminServices(),cutoff=Date.now()-HOUR;
    const configs=[
      {type:"poker",collection:"pokerTables",privateCollection:"pokerPrivate",subcollection:null},
      {type:"jack-mate",collection:"jackMateRounds",privateCollection:"jackMatePrivate",subcollection:"players"},
      {type:"tic-tac-toe",collection:"ticTacToeMatches",privateCollection:null,subcollection:null},
      {type:"cricket",collection:"cricketMatches",privateCollection:"cricketPrivate",subcollection:null}
    ];
    const results:Record<string,number>={};
    for(const config of configs)results[config.type]=await processGame(db,config,cutoff);
    return res.status(200).json({ok:true,cutoff,expired:results,total:Object.values(results).reduce((a,b)=>a+b,0)});
  }catch(error:any){
    console.error("Scheduled game expiry failed:",error);
    return res.status(500).json({error:"Game expiry cleanup failed. No room should be treated as deleted unless its refund transaction completed."});
  }
}
