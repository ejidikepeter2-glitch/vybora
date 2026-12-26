import {randomUUID} from "node:crypto";
import {adminServices,FieldValue} from "../server/otp.js";
import {applyTicMove,chooseTicAiMove,ticOutcome,type TicBoard,type TicMark,type TicDifficulty} from "../server/game-engines.ts";

const clean=(value:unknown,max=120)=>typeof value==="string"?value.trim().slice(0,max):"";
const json=(res:any,status:number,data:unknown)=>res.status(status).json(data);
const validBoard=(value:any):value is TicBoard=>Array.isArray(value)&&value.length===9&&value.every(v=>v===null||v==="X"||v==="O");
function publicMatch(id:string,data:any,uid:string){
 return {id,visibility:data.visibility,status:data.status,board:data.board,turn:data.turn,players:data.players,playerNames:data.playerNames||{},createdAtMs:data.createdAtMs,updatedAtMs:data.updatedAtMs,winner:data.winner||null,result:data.result||null,difficulty:data.difficulty||null,inviteCode:data.inviteCode||null,myMark:data.players?.X===uid?"X":data.players?.O===uid?"O":null,isMyTurn:data.status==="playing"&&(data.turn==="X"?data.players?.X===uid:data.players?.O===uid),isAi:data.players?.O==="__VYBORA_AI__"};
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
   const id=randomUUID(),ref=matches.doc(id),inviteCode=visibility==="private"?id.slice(0,8).toUpperCase():null;
   const data={visibility,status:visibility==="ai"?"playing":"waiting",board:Array(9).fill(null),turn:"X",players:{X:uid,O:visibility==="ai"?"__VYBORA_AI__":null},playerIds:visibility==="ai"?[uid]:[uid],playerNames:{[uid]:name},difficulty:visibility==="ai"?difficulty:null,inviteCode,createdAtMs:now,updatedAtMs:now,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()};
   await ref.create(data);
   return json(res,201,{match:publicMatch(id,data,uid),message:visibility==="ai"?"AI match created. You play first.":visibility==="private"?"Private match created. Share the invite code with your friend.":"Public match created. Waiting for another player."});
  }
  if(action==="matchmake"){
   const queueRef=queue.doc(uid),newId=randomUUID(),newRef=matches.doc(newId);
   const result=await db.runTransaction(async(tx:any)=>{
    const [queueSnap,waiting]=await Promise.all([tx.get(queueRef),tx.get(matches.where("visibility","==","public").where("status","==","waiting").limit(20))]);
    if(queueSnap.exists){const queuedId=String(queueSnap.data()?.matchId||"");const queued=queuedId?await tx.get(matches.doc(queuedId)):null;if(queued?.exists&&queued.data()?.status==="waiting"&&queued.data()?.players?.X===uid)return{id:queuedId,data:queued.data(),created:false};}
    const opponent=waiting.docs.find((d:any)=>d.data()?.players?.X!==uid);
    if(opponent){const data=opponent.data();const updated={...data,status:"playing",players:{...data.players,O:uid},playerIds:[...(data.playerIds||[data.players.X]),uid],playerNames:{...(data.playerNames||{}),[uid]:name},updatedAtMs:now};tx.update(opponent.ref,{status:"playing","players.O":uid,playerIds:updated.playerIds,["playerNames."+uid]:name,updatedAtMs:now,updatedAt:FieldValue.serverTimestamp()});tx.delete(queueRef);return{id:opponent.id,data:updated,created:false};}
    const data={visibility:"public",status:"waiting",board:Array(9).fill(null),turn:"X",players:{X:uid,O:null},playerIds:[uid],playerNames:{[uid]:name},difficulty:null,inviteCode:null,createdAtMs:now,updatedAtMs:now,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()};
    tx.create(newRef,data);tx.set(queueRef,{matchId:newId,createdAt:FieldValue.serverTimestamp()});return{id:newId,data,created:true};
   });
   return json(res,200,{match:publicMatch(result.id,result.data,uid),message:result.created?"Searching for an opponent…":"Opponent found. Your match is ready."});
  }
  if(action==="join"){
   const id=clean(body.matchId,80);if(!id)return json(res,400,{error:"Enter a match invite code."});
   let ref=matches.doc(id),snap=await ref.get();if(!snap.exists){const found=await matches.where("inviteCode","==",id.toUpperCase()).limit(1).get();if(found.empty)return json(res,404,{error:"Match not found. Check the invite code."});ref=found.docs[0].ref;}
   await db.runTransaction(async(tx:any)=>{const current=await tx.get(ref);if(!current.exists)throw new Error("Match not found.");const data=current.data()||{};if(data.status!=="waiting")throw new Error("This match is no longer waiting for a player.");if(data.players?.X===uid)throw new Error("You created this match. Invite another player.");tx.update(ref,{status:"playing","players.O":uid,playerIds:[...(data.playerIds||[data.players.X]),uid],["playerNames."+uid]:name,updatedAtMs:Date.now(),updatedAt:FieldValue.serverTimestamp()});});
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
    const updated={...game,board,turn,status,winner:result?.winner||null,result,updatedAtMs:Date.now()};
    tx.update(ref,{board,turn,status,winner:updated.winner,result,updatedAtMs:updated.updatedAtMs,updatedAt:FieldValue.serverTimestamp()});return updated;
   });
   return json(res,200,{match:publicMatch(id,data,uid),message:data.status==="finished"?(data.result?.draw?"The match ended in a draw.":data.winner===uid?"You won the match!":"The match has ended."):"Move recorded."});
  }
  if(action==="leave"){
   const id=clean(body.matchId,80),ref=matches.doc(id);if(!id)return json(res,400,{error:"Match ID is required."});
   await db.runTransaction(async(tx:any)=>{const snap=await tx.get(ref);if(!snap.exists)return;const data=snap.data()||{};if(![data.players?.X,data.players?.O].includes(uid))throw new Error("You are not part of this match.");const opponent=data.players?.X===uid?data.players?.O:data.players?.X;tx.update(ref,{status:"abandoned",winner:opponent&&opponent!=="__VYBORA_AI__"?opponent:null,updatedAtMs:Date.now(),updatedAt:FieldValue.serverTimestamp()});});
   await queue.doc(uid).delete().catch(()=>{});return json(res,200,{ok:true,message:"You left the match."});
  }
  if(action==="rematch"){
   const id=clean(body.matchId,80),snap=await matches.doc(id).get();if(!snap.exists)return json(res,404,{error:"Previous match not found."});const old=snap.data()||{};
   if(old.status!=="finished"||![old.players?.X,old.players?.O].includes(uid))return json(res,409,{error:"Only players in a finished match can request a rematch."});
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
