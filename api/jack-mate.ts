import {randomInt,randomUUID,createHash} from "node:crypto";
import {adminServices,FieldValue} from "../server/otp.js";

type Card={rank:number;suit:string;label:string};
type Player={uid:string;name:string;stake:number;cardCount:number;joinedAt:number};
const clean=(v:unknown,n=80)=>typeof v==="string"?v.trim().slice(0,n):"";
const ledgerId=(uid:string,key:string)=>createHash("sha256").update(uid+":"+key).digest("hex");
const deck=():Card[]=>["♠","♥","♦","♣"].flatMap(suit=>Array.from({length:13},(_,i)=>{const rank=14-i;return{rank,suit,label:(rank===14?"A":rank===13?"K":rank===12?"Q":rank===11?"J":String(rank))+suit};}));
const multiDeck=():Card[]=>Array.from({length:8},()=>deck()).flat();
const BOT_NAMES=["AceBot","LuckyBot","NovaBot","ShadowBot","PixelBot","RiverBot","BlazeBot","OrbitBot","CloverBot","RoyalBot"];
function shuffle<T>(items:T[]){const a=[...items];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
function json(res:any,status:number,data:unknown){return res.status(status).json(data);}
async function settle(db:any,roundId:string){
 const roundRef=db.collection("jackMateRounds").doc(roundId),controlRef=db.collection("jackMateControl").doc("active"),privateRef=db.collection("jackMatePrivate").doc(roundId);
 return db.runTransaction(async(tx:any)=>{
  const [roundSnap,privateSnap,controlSnap]=await Promise.all([tx.get(roundRef),tx.get(privateRef),tx.get(controlRef)]);
  if(!roundSnap.exists)return{settled:false};
  const round=roundSnap.data()||{};
  if(round.status!=="open")return{settled:true,status:round.status,result:round.result||null};
  if(Date.now()<Number(round.endsAtMs||0))return{settled:false};
  const entriesSnap=await tx.get(roundRef.collection("players"));
  const entries=entriesSnap.docs.map((d:any)=>({ref:d.ref,...d.data()}));
  const privateData=privateSnap.data()||{},cards=privateData.cards||{};
  const eligible=entries.filter((p:any)=>Array.isArray(cards[p.uid])&&cards[p.uid].length>=1);
  const total=entries.reduce((sum:number,p:any)=>sum+Number(p.stake||0),0);
  const refunds=eligible.length<2?entries:entries.filter((p:any)=>!eligible.some((e:any)=>e.uid===p.uid));
  const winners=eligible.length>=2?eligible.filter((p:any)=>Math.max(...cards[p.uid].map((c:Card)=>c.rank))===Math.max(...eligible.map((e:any)=>Math.max(...cards[e.uid].map((c:Card)=>c.rank))))):[];
  const prize=eligible.reduce((sum:number,p:any)=>sum+Number(p.stake||0),0);
  const payout:Record<string,number>={};
  if(winners.length){const base=Math.floor(prize/winners.length),remainder=prize%winners.length;winners.forEach((w:any,i:number)=>payout[w.uid]=base+(i<remainder?1:0));}
  const changes=[...refunds.map((p:any)=>({uid:p.uid,amount:Number(p.stake||0),kind:"refund",isBot:!!p.isBot})),...Object.entries(payout).map(([uid,amount])=>({uid,amount:Number(amount),kind:"payout",isBot:String(uid).startsWith("__JACK_BOT__")}))].filter(x=>x.amount>0);
  const humanChanges=changes.filter(x=>!x.isBot),botChanges=changes.filter(x=>x.isBot);
  const refs=humanChanges.map(x=>({uid:x.uid,wallet:db.collection("wallets").doc(x.uid),ledger:db.collection("walletTransactions").doc(ledgerId(x.uid,"jack-mate:"+roundId+":"+x.kind))}));
  const [snaps,houseSnap,houseLedgerSnap]=await Promise.all([
   Promise.all(refs.flatMap(x=>[tx.get(x.wallet),tx.get(x.ledger)])),
   tx.get(db.collection("jackMateHouse").doc("treasury")),
   tx.get(db.collection("jackMateHouseTransactions").doc("settlement:"+roundId))
  ]);
  const now=FieldValue.serverTimestamp();
  for(let i=0;i<humanChanges.length;i++){
   const change=humanChanges[i],walletSnap=snaps[i*2],ledgerSnap=snaps[i*2+1];if(ledgerSnap.exists)continue;
   const wallet=walletSnap.data()||{},balance=Number(wallet.ecoinBalance||0),next=balance+change.amount;
   if(!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(next)||next<0)throw new Error("Wallet balance is invalid during settlement.");
   if(walletSnap.exists)tx.update(refs[i].wallet,{ecoinBalance:next,updatedAt:now});
   else tx.create(refs[i].wallet,{userId:change.uid,ecoinBalance:next,egoldBalance:0,createdAt:now,updatedAt:now});
   tx.create(refs[i].ledger,{userId:change.uid,currency:"ecoin",amount:change.amount,balanceAfter:next,feature:"jack-mate",type:change.kind,description:change.kind==="refund"?"Jack n Mate entry refund":"Jack n Mate prize payout",referenceId:roundId,idempotencyKey:"jack-mate:"+roundId+":"+change.kind,createdAt:now});
  }
  const houseDelta=botChanges.reduce((sum:number,c:any)=>sum+c.amount,0);
  if(houseDelta&&!houseLedgerSnap.exists){
   const house=houseSnap.data()||{},balance=Number(house.ecoinBalance||0),next=balance+houseDelta;
   if(!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(next)||next<0)throw new Error("Jack n Mate bot reserve is invalid during settlement.");
   tx.set(db.collection("jackMateHouse").doc("treasury"),{ecoinBalance:next,updatedAt:now},{merge:true});
   tx.create(db.collection("jackMateHouseTransactions").doc("settlement:"+roundId),{amount:houseDelta,roundId,description:"Jack n Mate bot round settlement",createdAt:now});
  }
  const winnerDetails=winners.map((w:any)=>({uid:w.uid,name:w.name,cardCount:Number(w.cardCount||cards[w.uid].length),stake:Number(w.stake||0),payout:Number(payout[w.uid]||0),cards:cards[w.uid]}));
  const totalCardCount=eligible.reduce((sum:number,p:any)=>sum+(Array.isArray(cards[p.uid])?cards[p.uid].length:0),0);
  const totalWinningCards=winnerDetails.reduce((sum:any,w:any)=>sum+w.cardCount,0);
  const result={winnerIds:winners.map((w:any)=>w.uid),winnerNames:winners.map((w:any)=>w.name),winnerDetails,totalCardCount,totalWinningCards,winnerCount:winners.length,prizePool:prize,payouts:payout,refundedIds:refunds.map((p:any)=>p.uid),playerCount:entries.length,eligibleCount:eligible.length,winningRank:winners.length?Math.max(...winners.map((w:any)=>Math.max(...cards[w.uid].map((c:Card)=>c.rank)))):null};
  tx.update(roundRef,{status:"settled",settledAt:now,result});
  if(controlSnap.exists&&controlSnap.data()?.roundId===roundId)tx.update(controlRef,{status:"settled",settledAt:now});
  return{settled:true,status:"settled",result};
 });
}
export default async function handler(req:any,res:any){
 const {db,auth}=adminServices();
 try{
  const header=String(req.headers.authorization||""),token=header.startsWith("Bearer ")?header.slice(7):"";
  if(!token)return json(res,401,{error:"Sign in to play."});
  const decoded=await auth.verifyIdToken(token),uid=decoded.uid,isOwner=String(decoded.email||"").toLowerCase()==="ejidikepeter2@gmail.com"&&decoded.email_verified===true;
  const name=clean(req.headers["x-player-name"],80)||clean(decoded.name,80)||"VYBORA player";
  if(req.method==="GET"){
   const control=await db.collection("jackMateControl").doc("active").get();
   if(!control.exists){const house=isOwner?await db.collection("jackMateHouse").doc("treasury").get():null;return json(res,200,{active:null,houseBalance:isOwner?Number(house?.data()?.ecoinBalance||0):null});}
   const roundId=String(control.data()?.roundId||"");
   const roundRef=db.collection("jackMateRounds").doc(roundId);
   let snap=await roundRef.get();
   if(!snap.exists){const house=isOwner?await db.collection("jackMateHouse").doc("treasury").get():null;return json(res,200,{active:null,houseBalance:isOwner?Number(house?.data()?.ecoinBalance||0):null});}
   let round=snap.data()||{};
   if(round.status==="open"&&Date.now()>=Number(round.endsAtMs||0)){await settle(db,roundId);snap=await roundRef.get();round=snap.data()||{};}
   const [playersSnap,privateSnap]=await Promise.all([roundRef.collection("players").get(),db.collection("jackMatePrivate").doc(roundId).get()]);
   const players=playersSnap.docs.map((d:any)=>{const p=d.data();return{uid:p.uid,name:p.name,stake:p.stake,cardCount:p.cardCount,hasPicked:true,cards:round.status==="settled"?(privateSnap.data()?.cards?.[p.uid]||[]):p.uid===uid?(privateSnap.data()?.cards?.[uid]||[]):[]};});
   const houseSnap=isOwner?await db.collection("jackMateHouse").doc("treasury").get():null;
   return json(res,200,{active:{id:roundId,status:round.status,stake:round.stake,createdAtMs:round.createdAtMs,endsAtMs:round.endsAtMs,remainingMs:Math.max(0,Number(round.endsAtMs||0)-Date.now()),pot:Number(round.pot||0),players,result:round.result||null},houseBalance:isOwner?Number(houseSnap?.data()?.ecoinBalance||0):null});
  }
  if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
  const body=req.body&&typeof req.body==="object"?req.body:{},action=clean(body.action,24);
  if(action==="fund_bot_reserve"){
   if(!isOwner)return json(res,403,{error:"Only the verified VYBORA owner can fund the bot reserve."});
   const amount=Number(body.amount);if(!Number.isSafeInteger(amount)||amount<100||amount>1000000)return json(res,400,{error:"Enter 100–1,000,000 Ecoin to fund the bot reserve."});
   const walletRef=db.collection("wallets").doc(uid),houseRef=db.collection("jackMateHouse").doc("treasury"),ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,"jack-mate-house:"+randomUUID()));
   await db.runTransaction(async(tx:any)=>{const [walletSnap,houseSnap]=await Promise.all([tx.get(walletRef),tx.get(houseRef)]);const balance=Number(walletSnap.data()?.ecoinBalance||0),houseBalance=Number(houseSnap.data()?.ecoinBalance||0);if(!Number.isSafeInteger(balance)||balance<amount)throw new Error("Insufficient Ecoin to fund the bot reserve.");if(!Number.isSafeInteger(houseBalance)||houseBalance<0)throw new Error("Bot reserve balance is invalid.");const now=FieldValue.serverTimestamp();tx.update(walletRef,{ecoinBalance:balance-amount,updatedAt:now});tx.set(houseRef,{ecoinBalance:houseBalance+amount,updatedAt:now},{merge:true});tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount:-amount,balanceAfter:balance-amount,feature:"jack-mate-house",type:"reserve_fund",description:"Transferred Ecoin into the Jack n Mate bot reserve",createdAt:now});tx.create(db.collection("jackMateHouseTransactions").doc("fund:"+randomUUID()),{amount,fromUserId:uid,description:"Owner-funded Jack n Mate bot reserve",createdAt:now});});
   const house=await houseRef.get();return json(res,200,{ok:true,houseBalance:Number(house.data()?.ecoinBalance||0),message:amount.toLocaleString()+" Ecoin moved from your wallet into the bot reserve."});
  }
  if(action==="add_bots"){
   const roundId=clean(body.roundId,80),count=Number(body.count||1);if(!roundId||!Number.isInteger(count)||count<1||count>5)return json(res,400,{error:"Choose one to five bot opponents."});
   const roundRef=db.collection("jackMateRounds").doc(roundId),privateRef=db.collection("jackMatePrivate").doc(roundId),controlRef=db.collection("jackMateControl").doc("active"),houseRef=db.collection("jackMateHouse").doc("treasury");
   let added=0,addedStake=0;
   await db.runTransaction(async(tx:any)=>{const [roundSnap,privateSnap,controlSnap,houseSnap,entriesSnap]=await Promise.all([tx.get(roundRef),tx.get(privateRef),tx.get(controlRef),tx.get(houseRef),tx.get(roundRef.collection("players"))]);if(!roundSnap.exists||roundSnap.data()?.status!=="open"||controlSnap.data()?.roundId!==roundId||Date.now()>=Number(roundSnap.data()?.endsAtMs||0))throw new Error("This round is no longer open.");if(entriesSnap.size+count>200)throw new Error("This round cannot exceed 200 participants.");const round=roundSnap.data()||{},priv=privateSnap.data()||{},remaining=Array.isArray(priv.deck)?[...priv.deck]:[],houseBalance=Number(houseSnap.data()?.ecoinBalance||0);const cards:Record<string,Card[]>={...(priv.cards||{})},newEntries:any[]=[];let total=0;for(let i=0;i<count;i++){const cardCount=randomInt(1,3),stake=Number(round.stake||0),amount=stake*cardCount,botId="__JACK_BOT__"+randomUUID(),name=BOT_NAMES[randomInt(BOT_NAMES.length)]+" "+randomInt(10,100);if(remaining.length<cardCount)throw new Error("Not enough cards remain for the requested bots.");cards[botId]=remaining.splice(0,cardCount);newEntries.push({id:botId,uid:botId,name,stake:amount,cardCount,isBot:true,joinedAt:Date.now()});total+=amount;}if(!Number.isSafeInteger(houseBalance)||houseBalance<total)throw new Error("The bot reserve does not have enough Ecoin. Ask the verified owner to fund it.");const now=FieldValue.serverTimestamp();for(const entry of newEntries)tx.create(roundRef.collection("players").doc(entry.id),entry);tx.update(roundRef,{pot:Number(round.pot||0)+total,playerCount:Number(round.playerCount||0)+count});tx.update(privateRef,{deck:remaining,cards});tx.update(houseRef,{ecoinBalance:houseBalance-total,updatedAt:now});tx.create(db.collection("jackMateHouseTransactions").doc("bots:"+roundId+":"+randomUUID()),{amount:-total,roundId,botCount:count,description:"Bot entry stakes reserved for Jack n Mate round",createdAt:now});added=count;addedStake=total;});
   return json(res,200,{ok:true,added,addedStake,message:added+" bot opponent(s) joined, staking "+addedStake.toLocaleString()+" Ecoin from the funded reserve."});
  }
  if(action==="create"){
   const stake=Number(body.stake),cardCount=Number(body.cardCount);
   if(!Number.isSafeInteger(stake)||stake<50||stake>50000||![1,2].includes(cardCount))return json(res,400,{error:"Choose 50–50,000 Ecoin per card and one or two cards."});
   const roundId=randomUUID(),now=Date.now(),amount=stake*cardCount,roundRef=db.collection("jackMateRounds").doc(roundId),controlRef=db.collection("jackMateControl").doc("active"),walletRef=db.collection("wallets").doc(uid),key="jack-mate:"+roundId+":entry",entryRef=roundRef.collection("players").doc(uid),privateRef=db.collection("jackMatePrivate").doc(roundId),ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,key));
   await db.runTransaction(async(tx:any)=>{
    const [control,wallet,ledger]=await Promise.all([tx.get(controlRef),tx.get(walletRef),tx.get(ledgerRef)]);
    if(control.exists&&control.data()?.status==="open")throw new Error("A Jack n Mate round is already active. Join it or wait for it to finish.");
    if(ledger.exists)throw new Error("This entry has already been processed.");
    const balance=Number(wallet.data()?.ecoinBalance||0);if(balance<amount)throw new Error("Insufficient Ecoin. Your balance is "+balance+".");
    const next=balance-amount,stamp=FieldValue.serverTimestamp();
    if(wallet.exists)tx.update(walletRef,{ecoinBalance:next,updatedAt:stamp});else tx.create(walletRef,{userId:uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});
    tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount:-amount,balanceAfter:next,feature:"jack-mate",type:"reserve",description:"Jack n Mate round entry",referenceId:roundId,idempotencyKey:key,createdAt:stamp});
    const cardsDeck=shuffle(multiDeck()),myCards=cardsDeck.splice(0,cardCount);
    tx.create(roundRef,{status:"open",stake,createdAtMs:now,endsAtMs:now+120000,pot:amount,playerCount:1,createdAt:stamp});
    tx.create(entryRef,{uid,name,stake:amount,cardCount,joinedAt:now});
    tx.create(privateRef,{deck:cardsDeck,cards:{[uid]:myCards}});
    tx.set(controlRef,{roundId,status:"open",createdAt:stamp});
   });
   return json(res,201,{ok:true,roundId,message:"Round started. The shared two-minute timer is running."});
  }
  if(action==="join"){
   const roundId=clean(body.roundId,80),cardCount=Number(body.cardCount);if(!roundId||![1,2].includes(cardCount))return json(res,400,{error:"Choose one or two cards to join."});
   const roundRef=db.collection("jackMateRounds").doc(roundId),entryRef=roundRef.collection("players").doc(uid),privateRef=db.collection("jackMatePrivate").doc(roundId),controlRef=db.collection("jackMateControl").doc("active"),walletRef=db.collection("wallets").doc(uid),key="jack-mate:"+roundId+":entry",ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,key));
   await db.runTransaction(async(tx:any)=>{
    const [roundSnap,entrySnap,privateSnap,walletSnap,ledgerSnap,controlSnap]=await Promise.all([tx.get(roundRef),tx.get(entryRef),tx.get(privateRef),tx.get(walletRef),tx.get(ledgerRef),tx.get(controlRef)]);
    if(!roundSnap.exists||roundSnap.data()?.status!=="open"||!controlSnap.exists||controlSnap.data()?.status!=="open"||controlSnap.data()?.roundId!==roundId)throw new Error("This round is no longer open.");
    if(Date.now()>=Number(roundSnap.data()?.endsAtMs||0))throw new Error("The round timer has ended.");
    if(entrySnap.exists||ledgerSnap.exists)throw new Error("You have already joined this round.");
    if(Number(roundSnap.data()?.playerCount||0)>=200)throw new Error("This round has reached its safe entry limit.");
    const amount=Number(roundSnap.data()?.stake||0)*cardCount,balance=Number(walletSnap.data()?.ecoinBalance||0);
    if(balance<amount)throw new Error("Insufficient Ecoin. You need "+amount+" Ecoin.");
    const priv=privateSnap.data()||{},remaining=Array.isArray(priv.deck)?[...priv.deck]:[];
    if(remaining.length<cardCount)throw new Error("No cards remain in this round.");
    const myCards=remaining.splice(0,cardCount),next=balance-amount,stamp=FieldValue.serverTimestamp();
    if(walletSnap.exists)tx.update(walletRef,{ecoinBalance:next,updatedAt:stamp});else tx.create(walletRef,{userId:uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});
    tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount:-amount,balanceAfter:next,feature:"jack-mate",type:"reserve",description:"Jack n Mate round entry",referenceId:roundId,idempotencyKey:key,createdAt:stamp});
    tx.create(entryRef,{uid,name,stake:amount,cardCount,joinedAt:Date.now()});
    tx.update(roundRef,{pot:Number(roundSnap.data()?.pot||0)+amount,playerCount:Number(roundSnap.data()?.playerCount||0)+1});
    tx.update(privateRef,{deck:remaining,cards:{...priv.cards,[uid]:myCards}});
   });
   return json(res,200,{ok:true,message:"You joined the round."});
  }
  if(action==="add_card"){
   const roundId=clean(body.roundId,80);
   if(!roundId)return json(res,400,{error:"Round ID is required."});
   const roundRef=db.collection("jackMateRounds").doc(roundId),entryRef=roundRef.collection("players").doc(uid),privateRef=db.collection("jackMatePrivate").doc(roundId),controlRef=db.collection("jackMateControl").doc("active"),walletRef=db.collection("wallets").doc(uid),key="jack-mate:"+roundId+":add-card-2",ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,key));
   await db.runTransaction(async(tx:any)=>{
    const [roundSnap,entrySnap,privateSnap,controlSnap,walletSnap,ledgerSnap]=await Promise.all([tx.get(roundRef),tx.get(entryRef),tx.get(privateRef),tx.get(controlRef),tx.get(walletRef),tx.get(ledgerRef)]);
    if(!roundSnap.exists||roundSnap.data()?.status!=="open"||!controlSnap.exists||controlSnap.data()?.status!=="open"||controlSnap.data()?.roundId!==roundId)throw new Error("This round is no longer open.");
    if(Date.now()>=Number(roundSnap.data()?.endsAtMs||0))throw new Error("The round timer has ended.");
    if(!entrySnap.exists)throw new Error("Join the round before adding another card.");
    const entry=entrySnap.data()||{};
    if(Number(entry.cardCount||0)>=2)throw new Error("You already have the maximum of two cards.");
    if(Number(entry.cardCount||0)!==1)throw new Error("A second card can only be added after your first card.");
    if(ledgerSnap.exists)throw new Error("Your second card has already been processed.");
    const stake=Number(roundSnap.data()?.stake||0),balance=Number(walletSnap.data()?.ecoinBalance||0);
    if(!Number.isSafeInteger(stake)||stake<50||balance<stake)throw new Error("Insufficient Ecoin. You need "+stake+" Ecoin for the second card.");
    const priv=privateSnap.data()||{},remaining=Array.isArray(priv.deck)?[...priv.deck]:[],owned=Array.isArray(priv.cards?.[uid])?[...priv.cards[uid]]:[];
    if(owned.length!==1)throw new Error("Your first card could not be verified. Refresh the round.");
    if(remaining.length<1)throw new Error("No cards remain in this round.");
    const [newCard]=remaining.splice(0,1),stamp=FieldValue.serverTimestamp(),next=balance-stake;
    tx.update(walletRef,{ecoinBalance:next,updatedAt:stamp});
    tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount:-stake,balanceAfter:next,feature:"jack-mate",type:"reserve",description:"Jack n Mate second card entry",referenceId:roundId,idempotencyKey:key,createdAt:stamp});
    tx.update(entryRef,{stake:Number(entry.stake||0)+stake,cardCount:2,secondCardAt:Date.now()});
    tx.update(roundRef,{pot:Number(roundSnap.data()?.pot||0)+stake});
    tx.update(privateRef,{deck:remaining,cards:{...priv.cards,[uid]:[...owned,newCard]}});
   });
   return json(res,200,{ok:true,message:"Your second card has been added. Good luck!"});
  }
  if(action==="settle"){
   const control=await db.collection("jackMateControl").doc("active").get();if(control.exists)await settle(db,String(control.data()?.roundId||""));
   return json(res,200,{ok:true});
  }
  return json(res,400,{error:"Unknown game action."});
 }catch(error:any){
  const message=String(error?.message||"Unable to process this game action.");
  const status=/Insufficient|reserve|already active|already joined|no longer open|timer has ended|safe entry limit|200 participants|Not enough cards|No cards remain|already been processed|maximum of two cards|second card can only|first card could not|Join the round/i.test(message)?409:500;
  if(status===500)console.error("jack mate error",error);
  return json(res,status,{error:message});
 }
}
