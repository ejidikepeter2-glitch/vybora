import {createHash,randomUUID} from "node:crypto";
import {adminServices,FieldValue} from "../server/otp.js";
import {applyTicMove,chooseTicAiMove,ticOutcome,type TicBoard,type TicMark,type TicDifficulty} from "../server/game-engines.ts";

const clean=(value:unknown,max=120)=>typeof value==="string"?value.trim().slice(0,max):"";
const ledgerId=(uid:string,key:string)=>createHash("sha256").update(uid+":"+key).digest("hex");
async function reserveStake(tx:any,db:any,uid:string,stake:number,matchId:string){
 if(stake===0)return;
 const walletRef=db.collection("wallets").doc(uid),key="tic-tac-toe:"+matchId+":entry",ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,key));
 const [walletSnap,ledgerSnap]=await Promise.all([tx.get(walletRef),tx.get(ledgerRef)]);
 if(ledgerSnap.exists)throw new Error("This Tic Tac Toe entry has already been processed.");
 const wallet=walletSnap.data()||{},balance=Number(wallet.ecoinBalance||0);
 if(!Number.isSafeInteger(balance)||balance<stake)throw new Error("Insufficient Ecoin for this Tic Tac Toe stake.");
 const next=balance-stake,stamp=FieldValue.serverTimestamp();
 if(walletSnap.exists)tx.update(walletRef,{ecoinBalance:next,updatedAt:stamp});
 else tx.create(walletRef,{userId:uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});
 tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount:-stake,balanceAfter:next,feature:"tic-tac-toe",type:"reserve",description:"Tic Tac Toe match stake",referenceId:matchId,idempotencyKey:key,createdAt:stamp});
}
async function settleStake(tx:any,db:any,matchId:string,game:any,winningUid:string|null,draw:boolean){
 const stake=Number(game.stake||0);if(!stake)return{pot:0,payouts:{}};
 const players=[game.players.X,game.players.O].filter((id:string|null)=>!!id&&id!=="__VYBORA_AI__");
 if(players.length!==2)throw new Error("A staked match requires two human players.");
 const pot=stake*2,payouts:Record<string,number>={};
 if(draw){for(const id of players)payouts[id]=stake;}
 else if(winningUid)payouts[winningUid]=pot;
 const changes=Object.entries(payouts).filter(([,amount])=>Number(amount)>0).map(([uid,amount])=>({uid,amount:Number(amount)}));
 const refs=changes.map(c=>({wallet:db.collection("wallets").doc(c.uid),ledger:db.collection("walletTransactions").doc(ledgerId(c.uid,"tic-tac-toe:"+matchId+":settlement"))}));
 const snaps=await Promise.all(refs.flatMap(r=>[tx.get(r.wallet),tx.get(r.ledger)]));
 const stamp=FieldValue.serverTimestamp();
 for(let i=0;i<changes.length;i++){
  const c=changes[i],walletSnap=snaps[i*2],ledgerSnap=snaps[i*2+1];if(ledgerSnap.exists)continue;
  const wallet=walletSnap.data()||{},balance=Number(wallet.ecoinBalance||0),next=balance+c.amount;
  if(!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(next))throw new Error("Wallet balance is invalid during Tic Tac Toe settlement.");
  if(walletSnap.exists)tx.update(refs[i].wallet,{ecoinBalance:next,updatedAt:stamp});
  else tx.create(refs[i].wallet,{userId:c.uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});
  tx.create(refs[i].ledger,{userId:c.uid,currency:"ecoin",amount:c.amount,balanceAfter:next,feature:"tic-tac-toe",type:draw?"refund":"payout",description:draw?"Tic Tac Toe draw refund":"Tic Tac Toe winner payout",referenceId:matchId,idempotencyKey:"tic-tac-toe:"+matchId+":settlement",createdAt:stamp});
 }
 return{pot,payouts};
}
const json=(res:any,status:number,data:unknown)=>res.status(status).json(data);
const validBoard=(value:any):value is TicBoard=>Array.isArray(value)&&value.length===9&&value.every(v=>v===null||v==="X"||v==="O");
function publicMatch(id:string,data:any,uid:string){
 return {id,visibility:data.visibility,status:data.status,board:data.board,turn:data.turn,players:data.players,playerNames:data.playerNames||{},stake:Number(data.stake||0),pot:Number(data.pot||0),payouts:data.payouts||{},createdAtMs:data.createdAtMs,updatedAtMs:data.updatedAtMs,winner:data.winner||null,result:data.result||null,difficulty:data.difficulty||null,inviteCode:data.inviteCode||null,myMark:data.players?.X===uid?"X":data.players?.O===uid?"O":null,isMyTurn:data.status==="playing"&&(data.turn==="X"?data.players?.X===uid:data.players?.O===uid),isAi:data.players?.O==="__VYBORA_AI__"};
}
export default async function handler(req:any,res:any){
 try{
  const header=String(req.headers.authorization||""),token=header.startsWith("Bearer ")?header.slice(7):"";
  if(!token)return json(res,401,{error:"Sign in to play Tic Tac Toe."});
  const {auth,db}=adminServices(),decoded=await auth.verifyIdToken(token),uid=decoded.uid;
  const name=clean(req.headers["x-player-name"],80)||clean(decoded.name,80)||"VYBORA player";
  const matches=db.collection("ticTacToeMatches"),queue=db.collection("ticTacToeQueue");
  if(req.method==="GET"){
   const id=clean(req.query?.matchId,80);
   if(id){const snap=await matches.doc(id).get();if(!snap.exists)return json(res,404,{error:"Match not found."});const data=snap.data()||{};if(![data.players?.X,data.players?.O].includes(uid))return json(res,403,{error:"This match is private to its players."});return json(res,200,{match:publicMatch(id,data,uid)});}
   const snap=await matches.where("playerIds","array-contains",uid).get();
   const latest=snap.docs.sort((a:any,b:any)=>Number(b.data()?.updatedAtMs||0)-Number(a.data()?.updatedAtMs||0))[0];
   return json(res,200,{match:latest?publicMatch(latest.id,latest.data(),uid):null});
  }
  if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
  const body=req.body&&typeof req.body==="object"?req.body:{},action=clean(body.action,24),now=Date.now();
  if(action==="create"||action==="ai_create"){
   const visibility=action==="ai_create"?"ai":body.visibility==="public"?"public":"private";
   const difficulty=(["easy","medium","hard"].includes(body.difficulty)?body.difficulty:"medium") as TicDifficulty;
   const stake=visibility==="ai"?0:Number(body.stake),id=randomUUID(),ref=matches.doc(id),inviteCode=visibility==="private"?id.slice(0,8).toUpperCase():null;
   if(!Number.isSafeInteger(stake)||stake<0||stake>50000||(visibility!=="ai"&&stake<50))return json(res,400,{error:"Choose a stake from 50 to 50,000 Ecoin per player."});
   const data={visibility,status:visibility==="ai"?"playing":"waiting",board:Array(9).fill(null),turn:"X",players:{X:uid,O:visibility==="ai"?"__VYBORA_AI__":null},playerIds:visibility==="ai"?[uid]:[uid],playerNames:{[uid]:name},difficulty:visibility==="ai"?difficulty:null,inviteCode,stake,pot:visibility==="ai"?0:stake,createdAtMs:now,updatedAtMs:now,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()};
   await db.runTransaction(async(tx:any)=>{await reserveStake(tx,db,uid,stake,id);tx.create(ref,data);});
   return json(res,201,{match:publicMatch(id,data,uid),message:visibility==="ai"?"AI match created. You play first.":visibility==="private"?"Private match created. Share the invite code with your friend.":"Public match created. Waiting for another player."});
  }
  if(action==="matchmake"){
   const stake=Number(body.stake),queueRef=queue.doc(uid),newId=randomUUID(),newRef=matches.doc(newId);
   if(!Number.isSafeInteger(stake)||stake<50||stake>50000)return json(res,400,{error:"Choose a stake from 50 to 50,000 Ecoin per player."});
   const result=await db.runTransaction(async(tx:any)=>{
    const [queueSnap,waiting]=await Promise.all([tx.get(queueRef),tx.get(matches.where("status","==","waiting").limit(50))]);
    if(queueSnap.exists){const queuedId=String(queueSnap.data()?.matchId||"");const queued=queuedId?await tx.get(matches.doc(queuedId)):null;if(queued?.exists&&queued.data()?.status==="waiting"&&queued.data()?.players?.X===uid){if(Number(queued.data()?.stake||0)===stake)return{id:queuedId,data:queued.data(),created:false};const oldStake=Number(queued.data()?.stake||0);if(oldStake>0){const walletRef=db.collection("wallets").doc(uid),key="tic-tac-toe:"+queuedId+":queue-change-refund",ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,key)),[walletSnap,ledgerSnap]=await Promise.all([tx.get(walletRef),tx.get(ledgerRef)]);if(!ledgerSnap.exists){const balance=Number(walletSnap.data()?.ecoinBalance||0),next=balance+oldStake,stamp=FieldValue.serverTimestamp();if(!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(next))throw new Error("Wallet balance is invalid during queue refund.");if(walletSnap.exists)tx.update(walletRef,{ecoinBalance:next,updatedAt:stamp});else tx.create(walletRef,{userId:uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount:oldStake,balanceAfter:next,feature:"tic-tac-toe",type:"refund",description:"Tic Tac Toe matchmaking stake change refund",referenceId:queuedId,idempotencyKey:key,createdAt:stamp});}}tx.update(matches.doc(queuedId),{status:"abandoned",updatedAtMs:now,updatedAt:FieldValue.serverTimestamp()});tx.delete(queueRef);}}
    const opponent=waiting.docs.find((d:any)=>d.data()?.visibility==="public"&&d.data()?.players?.X!==uid&&Number(d.data()?.stake||0)===stake);
    if(opponent){const data=opponent.data();await reserveStake(tx,db,uid,stake,opponent.id);const updated={...data,status:"playing",players:{...data.players,O:uid},playerIds:[...(data.playerIds||[data.players.X]),uid],playerNames:{...(data.playerNames||{}),[uid]:name},pot:stake*2,updatedAtMs:now};tx.update(opponent.ref,{status:"playing","players.O":uid,playerIds:updated.playerIds,["playerNames."+uid]:name,updatedAtMs:now,updatedAt:FieldValue.serverTimestamp()});tx.delete(queueRef);return{id:opponent.id,data:updated,created:false};}
    await reserveStake(tx,db,uid,stake,newId);
    const data={visibility:"public",status:"waiting",board:Array(9).fill(null),turn:"X",players:{X:uid,O:null},playerIds:[uid],playerNames:{[uid]:name},difficulty:null,inviteCode:null,stake,pot:stake,createdAtMs:now,updatedAtMs:now,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()};
    tx.create(newRef,data);tx.set(queueRef,{matchId:newId,createdAt:FieldValue.serverTimestamp()});return{id:newId,data,created:true};
   });
   return json(res,200,{match:publicMatch(result.id,result.data,uid),message:result.created?"Searching for an opponent…":"Opponent found. Your match is ready."});
  }
  if(action==="join"){
   const id=clean(body.matchId,80);if(!id)return json(res,400,{error:"Enter a match invite code."});
   let ref=matches.doc(id),snap=await ref.get();if(!snap.exists){const found=await matches.where("inviteCode","==",id.toUpperCase()).limit(1).get();if(found.empty)return json(res,404,{error:"Match not found. Check the invite code."});ref=found.docs[0].ref;}
   await db.runTransaction(async(tx:any)=>{const current=await tx.get(ref);if(!current.exists)throw new Error("Match not found.");const data=current.data()||{};if(data.status!=="waiting")throw new Error("This match is no longer waiting for a player.");if(data.players?.X===uid)throw new Error("You created this match. Invite another player.");await reserveStake(tx,db,uid,Number(data.stake||0),ref.id);tx.update(ref,{status:"playing",pot:Number(data.stake||0)*2,"players.O":uid,playerIds:[...(data.playerIds||[data.players.X]),uid],["playerNames."+uid]:name,updatedAtMs:Date.now(),updatedAt:FieldValue.serverTimestamp()});});
   const latest=await ref.get();return json(res,200,{match:publicMatch(ref.id,latest.data(),uid),message:"You joined the match."});
  }
  if(action==="move"){
   const id=clean(body.matchId,80),index=Number(body.index);if(!id||!Number.isInteger(index)||index<0||index>8)return json(res,400,{error:"Choose a valid square."});
   const ref=matches.doc(id);
   const data=await db.runTransaction(async(tx:any)=>{
    const snap=await tx.get(ref);if(!snap.exists)throw new Error("Match not found.");const game=snap.data()||{};
    if(game.status!=="playing")throw new Error("This match is not active.");
    const mark=game.turn as TicMark;if(game.players?.[mark]!==uid)throw new Error("It is not your turn.");
    if(!validBoard(game.board))throw new Error("The match board is invalid.");
    let board=applyTicMove(game.board,mark,index),winner=ticOutcome(board),turn: TicMark=mark==="X"?"O":"X";
    if(!winner&&game.players?.[turn]==="__VYBORA_AI__"){
      const aiIndex=chooseTicAiMove(board,turn,game.difficulty||"medium");board=applyTicMove(board,turn,aiIndex);winner=ticOutcome(board);turn=turn==="X"?"O":"X";
    }
    const status=winner?"finished":"playing",result=winner?{winner:winner==="draw"?null:game.players?.[winner],winningMark:winner,draw:winner==="draw"}:null;
    let payouts:Record<string,number>={},pot=Number(game.pot||0);
    if(winner){const settled=await settleStake(tx,db,id,game,result?.winner||null,winner==="draw");payouts=settled.payouts;pot=settled.pot;}
    const updated={...game,board,turn,status,winner:result?.winner||null,result,payouts,pot,updatedAtMs:Date.now()};
    tx.update(ref,{board,turn,status,winner:updated.winner,result,payouts,pot,updatedAtMs:updated.updatedAtMs,updatedAt:FieldValue.serverTimestamp()});return updated;
   });
   return json(res,200,{match:publicMatch(id,data,uid),message:data.status==="finished"?(data.result?.draw?"The match ended in a draw.":data.winner===uid?"You won the match!":"The match has ended."):"Move recorded."});
  }
  if(action==="leave"){
   const id=clean(body.matchId,80),ref=matches.doc(id);if(!id)return json(res,400,{error:"Match ID is required."});
   await db.runTransaction(async(tx:any)=>{
    const snap=await tx.get(ref);if(!snap.exists)return;const data=snap.data()||{};
    if(![data.players?.X,data.players?.O].includes(uid))throw new Error("You are not part of this match.");
    if(data.status==="finished"||data.status==="abandoned")return;
    const opponent=data.players?.X===uid?data.players?.O:data.players?.X,stake=Number(data.stake||0);
    let payouts:Record<string,number>={};
    if(stake>0&&data.status==="waiting"){
     const walletRef=db.collection("wallets").doc(uid),key="tic-tac-toe:"+id+":cancel-refund:"+uid,ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,key));
     const [walletSnap,ledgerSnap]=await Promise.all([tx.get(walletRef),tx.get(ledgerRef)]);
     if(!ledgerSnap.exists){const balance=Number(walletSnap.data()?.ecoinBalance||0),next=balance+stake,stamp=FieldValue.serverTimestamp();if(!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(next))throw new Error("Wallet balance is invalid during match refund.");if(walletSnap.exists)tx.update(walletRef,{ecoinBalance:next,updatedAt:stamp});else tx.create(walletRef,{userId:uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount:stake,balanceAfter:next,feature:"tic-tac-toe",type:"refund",description:"Tic Tac Toe waiting match cancellation refund",referenceId:id,idempotencyKey:key,createdAt:stamp});payouts[uid]=stake;}
    }else if(stake>0&&data.status==="playing"&&opponent&&opponent!=="__VYBORA_AI__"){
     const settled=await settleStake(tx,db,id,data,opponent,false);payouts=settled.payouts;
    }
    tx.update(ref,{status:"abandoned",winner:opponent&&opponent!=="__VYBORA_AI__"?opponent:null,payouts,updatedAtMs:Date.now(),updatedAt:FieldValue.serverTimestamp()});
   });
   await queue.doc(uid).delete().catch(()=>{});return json(res,200,{ok:true,message:"You left the match. Any applicable Ecoin refund or opponent payout has been processed."});
  }
  if(action==="rematch"){
   const id=clean(body.matchId,80),snap=await matches.doc(id).get();if(!snap.exists)return json(res,404,{error:"Previous match not found."});const old=snap.data()||{};
   if(old.status!=="finished"||![old.players?.X,old.players?.O].includes(uid))return json(res,409,{error:"Only players in a finished match can request a rematch."});
   if(Number(old.stake||0)>0)return json(res,409,{error:"Staked matches cannot be rematched automatically. Both players must create and accept a new staked match."});
   const opponent=old.players?.X===uid?old.players?.O:old.players?.X;if(!opponent||opponent==="__VYBORA_AI__")return json(res,409,{error:"Start a new AI match to play again."});
   const newId=randomUUID(),players={X:old.players?.X,O:old.players?.O},data={visibility:old.visibility,status:"playing",board:Array(9).fill(null),turn:"X",players,playerIds:[players.X,players.O],playerNames:old.playerNames||{},difficulty:null,inviteCode:null,createdAtMs:now,updatedAtMs:now,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()};
   await matches.doc(newId).create(data);return json(res,201,{match:publicMatch(newId,data,uid),message:"Rematch started."});
  }
  return json(res,400,{error:"Unknown Tic Tac Toe action."});
 }catch(error:any){
  const message=String(error?.message||"Unable to process this match.");
  const status=/not found/i.test(message)?404:/not your turn|not active|no longer waiting|created this match|not part|finished match|request a rematch/i.test(message)?409:500;
  if(status===500)console.error("tic tac toe error",error);
  return json(res,status,{error:message});
 }
}
