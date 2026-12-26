import {createHash,randomInt,randomUUID} from "node:crypto";
import {adminServices,FieldValue} from "../server/otp.js";
const clean=(v:unknown,n=120)=>typeof v==="string"?v.trim().slice(0,n):"";
const json=(res:any,s:number,d:unknown)=>res.status(s).json(d);
const ledgerId=(uid:string,key:string)=>createHash("sha256").update(uid+":"+key).digest("hex");
type Card={rank:number;suit:string;label:string};
const deck=():Card[]=>["♠","♥","♦","♣"].flatMap(suit=>Array.from({length:13},(_,i)=>{const rank=14-i;return{rank,suit,label:(rank===14?"A":rank===13?"K":rank===12?"Q":rank===11?"J":String(rank))+suit};}));
function shuffle<T>(a:T[]){const x=[...a];for(let i=x.length-1;i>0;i--){const j=randomInt(i+1);[x[i],x[j]]=[x[j],x[i]];}return x;}
async function reservePoker(tx:any,db:any,uid:string,amount:number,id:string){const wref=db.collection("wallets").doc(uid),key="poker:"+id+":entry:"+uid,lref=db.collection("walletTransactions").doc(ledgerId(uid,key)),[w,l]=await Promise.all([tx.get(wref),tx.get(lref)]);if(l.exists)throw new Error("This Poker entry has already been charged.");const balance=Number(w.data()?.ecoinBalance||0);if(!Number.isSafeInteger(balance)||balance<amount)throw new Error("Insufficient Ecoin. You need "+amount+" Ecoin including the Poker fee.");const next=balance-amount,stamp=FieldValue.serverTimestamp();if(w.exists)tx.update(wref,{ecoinBalance:next,updatedAt:stamp});else tx.create(wref,{userId:uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});tx.create(lref,{userId:uid,currency:"ecoin",amount:-amount,balanceAfter:next,feature:"poker",type:"reserve",description:"Poker invited table buy-in and game fee",referenceId:id,idempotencyKey:key,createdAt:stamp});}
async function reserve(tx:any,db:any,uid:string,stake:number,game:string,id:string){if(!stake)return;const wref=db.collection("wallets").doc(uid),key=game+":"+id+":entry",lref=db.collection("walletTransactions").doc(ledgerId(uid,key)),[w,l]=await Promise.all([tx.get(wref),tx.get(lref)]);if(l.exists)throw new Error("This invitation entry has already been charged.");const balance=Number(w.data()?.ecoinBalance||0);if(!Number.isSafeInteger(balance)||balance<stake)throw new Error("Insufficient Ecoin. You need "+stake+" Ecoin to accept this invitation.");const next=balance-stake,stamp=FieldValue.serverTimestamp();if(w.exists)tx.update(wref,{ecoinBalance:next,updatedAt:stamp});else tx.create(wref,{userId:uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});tx.create(lref,{userId:uid,currency:"ecoin",amount:-stake,balanceAfter:next,feature:game,type:"reserve",description:game+" invited match entry",referenceId:id,idempotencyKey:key,createdAt:stamp});}
export default async function handler(req:any,res:any){try{
 const {db,auth}=adminServices(),header=String(req.headers.authorization||""),token=header.startsWith("Bearer ")?header.slice(7):"";
 if(!token)return json(res,401,{error:"Sign in to manage game invitations."});
 const decoded=await auth.verifyIdToken(token),uid=decoded.uid,name=clean(req.headers["x-player-name"],80)||clean(decoded.name,80)||"VYBORA player";
 if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
 const b=req.body&&typeof req.body==="object"?req.body:{},action=clean(b.action,24),invites=db.collection("gameInvites");
 if(action==="create"){
  const game=clean(b.game,24),matchId=clean(b.matchId,100),recipientId=clean(b.recipientId,128),recipientName=clean(b.recipientName,80);
  if(!["jack-mate","tic-tac-toe","cricket","poker"].includes(game)||!matchId||!recipientId||recipientId===uid)return json(res,400,{error:"Choose a valid game and another VYBORA member."});
  const profile=await db.collection("profiles").doc(recipientId).get();if(!profile.exists)return json(res,404,{error:"That VYBORA profile could not be found."});
  const matchRef=game==="jack-mate"?db.collection("jackMateRounds").doc(matchId):game==="cricket"?db.collection("cricketMatches").doc(matchId):game==="poker"?db.collection("pokerTables").doc(matchId):db.collection("ticTacToeMatches").doc(matchId),snap=await matchRef.get();
  if(!snap.exists)return json(res,404,{error:"The game room no longer exists."});
  const m=snap.data()||{};
  if(game==="jack-mate"){const control=await db.collection("jackMateControl").doc("active").get();if(m.status!=="open"||control.data()?.roundId!==matchId||!(await matchRef.collection("players").doc(uid).get()).exists)return json(res,409,{error:"You can invite a friend only to your active Jack n Mate round."});if((await matchRef.collection("players").doc(recipientId).get()).exists)return json(res,409,{error:"That player has already joined this round."});}
  else if(game==="cricket"){if(m.status!=="waiting"||m.players?.X!==uid||m.players?.O)return json(res,409,{error:"This Cricket match is no longer waiting for an opponent."});if((m.playerIds||[]).includes(recipientId))return json(res,409,{error:"That player has already joined this Cricket match."});}
  else if(m.status!=="waiting"||m.players?.X!==uid||m.players?.O)return json(res,409,{error:"This Tic Tac Toe room is no longer waiting for an opponent."});
  const prior=await invites.where("matchId","==",matchId).get();if(prior.docs.some((d:any)=>d.data()?.recipientId===recipientId&&d.data()?.status==="pending"))return json(res,409,{error:"You already have a pending invitation for this player and match."});
  const inviteId=randomUUID(),stamp=FieldValue.serverTimestamp(),title=({ "jack-mate":"Jack n Mate","tic-tac-toe":"Tic Tac Toe",cricket:"Cricket",poker:"Poker" } as Record<string,string>)[game]+" invitation",body=name+" invited you to join a "+({ "jack-mate":"Jack n Mate round","tic-tac-toe":"Tic Tac Toe match",cricket:"Cricket match",poker:"Poker table" } as Record<string,string>)[game]+((Number(m.stake||m.buyIn||0)+Number(m.fee||0))?" with "+(Number(m.stake||m.buyIn||0)+Number(m.fee||0)).toLocaleString()+" Ecoin entry.":".");
  const messageRef=db.collection("messages").doc(),notificationRef=db.collection("notifications").doc();
  const gameInvite={id:inviteId,game,matchId,inviterId:uid,inviterName:name,recipientId,recipientName:recipientName||profile.data()?.displayName||"VYBORA member",stake:Number(m.stake||m.buyIn||0)+Number(m.fee||0),status:"pending"};
  await db.runTransaction(async(tx:any)=>{const current=await tx.get(invites.doc(inviteId));if(current.exists)throw new Error("Invitation already exists.");tx.create(invites.doc(inviteId),{...gameInvite,createdAt:stamp,updatedAt:stamp});tx.create(messageRef,{senderId:uid,senderName:name,recipientId,recipientName:gameInvite.recipientName,members:[uid,recipientId],text:body,gameInvite,createdAt:stamp,read:false});tx.create(notificationRef,{receiverId:recipientId,actorId:uid,actorName:name,type:"game_invite",title,body:"You have a game invitation. Open Inbox to accept or decline.",link:"Messages",read:false,gameInviteId:inviteId,createdAt:stamp});});
  return json(res,201,{ok:true,inviteId,message:"Invitation sent to "+gameInvite.recipientName+". It is now in their Inbox and notifications."});
 }
 if(action==="respond"){
  const inviteId=clean(b.inviteId,100),decision=clean(b.decision,12);if(!inviteId||!["accept","decline"].includes(decision))return json(res,400,{error:"Choose accept or decline for this invitation."});
  const inviteRef=invites.doc(inviteId),snap=await inviteRef.get();if(!snap.exists)return json(res,404,{error:"Invitation not found."});const inv=snap.data()||{};
  if(inv.recipientId!==uid)return json(res,403,{error:"Only the invited player can respond."});
  if(inv.status!=="pending")return json(res,409,{error:"This invitation has already been answered."});
  const matchRef=inv.game==="jack-mate"?db.collection("jackMateRounds").doc(inv.matchId):inv.game==="cricket"?db.collection("cricketMatches").doc(inv.matchId):inv.game==="poker"?db.collection("pokerTables").doc(inv.matchId):db.collection("ticTacToeMatches").doc(inv.matchId),messageQuery=await db.collection("messages").where("gameInvite.id","==",inviteId).limit(1).get(),messageRef=messageQuery.empty?null:messageQuery.docs[0].ref,notificationRef=db.collection("notifications").doc();
  if(decision==="decline"){await db.runTransaction(async(tx:any)=>{const current=await tx.get(inviteRef);if(!current.exists||current.data()?.status!=="pending"||current.data()?.recipientId!==uid)throw new Error("Invitation has already been answered.");tx.update(inviteRef,{status:"declined",respondedAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});if(messageRef)tx.update(messageRef,{ "gameInvite.status":"declined", "gameInvite.respondedAt":FieldValue.serverTimestamp()});tx.create(notificationRef,{receiverId:inv.inviterId,actorId:uid,actorName:name,type:"game_invite_declined",title:"Game invitation declined",body:name+" declined your "+inv.game+" invitation.",link:"Messages",read:false,createdAt:FieldValue.serverTimestamp()});});return json(res,200,{ok:true,message:"Invitation declined."});}
  let joinedMatch:any=null;
  await db.runTransaction(async(tx:any)=>{
   const [current,match]=await Promise.all([tx.get(inviteRef),tx.get(matchRef)]);
   if(!current.exists||current.data()?.status!=="pending"||current.data()?.recipientId!==uid)throw new Error("Invitation has already been answered.");
   if(!match.exists)throw new Error("The game room has expired.");
   const m=match.data()||{},stamp=FieldValue.serverTimestamp();
   if(inv.game==="jack-mate"){
    const controlRef=db.collection("jackMateControl").doc("active"),privateRef=db.collection("jackMatePrivate").doc(inv.matchId),entryRef=matchRef.collection("players").doc(uid),[control,priv,entry,entries]=await Promise.all([tx.get(controlRef),tx.get(privateRef),tx.get(entryRef),tx.get(matchRef.collection("players"))]);
    if(m.status!=="open"||control.data()?.roundId!==inv.matchId||Date.now()>=Number(m.endsAtMs||0))throw new Error("The Jack n Mate round has ended.");
    if(entry.exists)throw new Error("You have already joined this round.");
    if(entries.size>=200)throw new Error("This round is full.");
    const cardCount=1,stake=Number(m.stake||0),amount=stake,privData=priv.data()||{},remaining=Array.isArray(privData.deck)?[...privData.deck]:[];
    if(remaining.length<1)throw new Error("No cards remain in this round.");
    await reserve(tx,db,uid,amount,"jack-mate",inv.matchId);
    const [card]=remaining.splice(0,1),cards={...(privData.cards||{}),[uid]:[card]};
    tx.create(entryRef,{uid,name,stake:amount,cardCount,isBot:false,joinedAt:Date.now()});
    tx.update(matchRef,{pot:Number(m.pot||0)+amount,playerCount:Number(m.playerCount||0)+1});
    tx.update(privateRef,{deck:remaining,cards});
    joinedMatch={id:inv.matchId,game:"jack-mate"};
   }else if(inv.game==="cricket"){
    const stake=Number(m.stake||0);
    if(m.status!=="waiting"||m.players?.X!==inv.inviterId||m.players?.O)throw new Error("The Cricket match is no longer waiting.");
    await reserve(tx,db,uid,stake,"cricket",inv.matchId);
    tx.update(matchRef,{status:"playing",pot:Number(m.pot||0)+stake,"players.O":uid,"playerNames.O":name,playerIds:[...(m.playerIds||[m.players.X]),uid],updatedAtMs:Date.now(),updatedAt:stamp});
    joinedMatch={id:inv.matchId,game:"cricket"};
   }else if(inv.game==="poker"){
    const seats=Array.isArray(m.seats)?[...m.seats]:[];if(m.status!=="waiting"||!seats.some((seat:any)=>seat.uid===inv.inviterId)||seats.some((seat:any)=>seat.uid===uid))throw new Error("The Poker table is no longer waiting for you.");if(seats.length>=Number(m.maxPlayers||0))throw new Error("This Poker table is full.");const entry=Number(m.buyIn||0)+Number(m.fee||0);await reservePoker(tx,db,uid,entry,inv.matchId);seats.push({uid,name,stack:Number(m.buyIn||0),committed:0,totalCommitted:0,folded:false,allIn:false,acted:false});tx.update(matchRef,{seats,updatedAtMs:Date.now(),updatedAt:stamp});joinedMatch={id:inv.matchId,game:"poker"};
   }else{
    if(m.status!=="waiting"||m.players?.X!==inv.inviterId||m.players?.O)throw new Error("The Tic Tac Toe room is no longer waiting.");
    const stake=Number(m.stake||0);await reserve(tx,db,uid,stake,"tic-tac-toe",inv.matchId);
    tx.update(matchRef,{status:"playing",pot:Number(m.pot||0)+stake,"players.O":uid,playerIds:[...(m.playerIds||[m.players.X]),uid],["playerNames."+uid]:name,updatedAtMs:Date.now(),updatedAt:stamp});
    joinedMatch={id:inv.matchId,game:"tic-tac-toe"};
   }
   tx.update(inviteRef,{status:"accepted",respondedAt:stamp,updatedAt:stamp});
   if(messageRef)tx.update(messageRef,{"gameInvite.status":"accepted","gameInvite.respondedAt":stamp});
   tx.create(notificationRef,{receiverId:inv.inviterId,actorId:uid,actorName:name,type:"game_invite_accepted",title:"Your game invitation was accepted",body:name+" accepted your "+inv.game+" invitation. Your match is ready.",link:"Gaming",read:false,matchId:inv.matchId,createdAt:stamp});
  });
  return json(res,200,{ok:true,match:joinedMatch,message:"Invitation accepted. You are connected to the match."});
 }
 return json(res,400,{error:"Unknown game invitation action."});
}catch(e){return json(res,409,{error:e instanceof Error?e.message:"Unable to process game invitation."});}}
