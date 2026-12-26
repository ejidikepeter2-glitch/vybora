import {createHash,randomInt,randomUUID} from "node:crypto";
import {adminServices,FieldValue} from "../server/otp.js";
import {applyPokerAction,resolvePokerShowdown,type PokerCard,type PokerAction,type PokerBettingState} from "../server/game-engines.js";

type Seat={uid:string;name:string;entryKey?:string;stack:number;committed:number;totalCommitted:number;folded:boolean;allIn:boolean;acted:boolean};
type Table={ownerId:string;name:string;visibility:"public"|"private";status:"waiting"|"playing"|"finished"|"cancelled";buyIn:number;fee:number;maxPlayers:number;seats:Seat[];pot:number;street:"preflop"|"flop"|"turn"|"river"|"showdown";turn:number;currentBet:number;minRaise:number;communityCards:PokerCard[];dealerIndex:number;createdAtMs:number;updatedAtMs:number;turnStartedAtMs:number;result?:any};
type PrivateState={deck:PokerCard[];holeCards:Record<string,PokerCard[]>};
const FEE=50,SMALL_BLIND=10,BIG_BLIND=20;
const clean=(v:unknown,n=100)=>typeof v==="string"?v.trim().slice(0,n):"";
const ledgerId=(uid:string,key:string)=>createHash("sha256").update(uid+":"+key).digest("hex");
const json=(res:any,status:number,data:unknown)=>res.status(status).json(data);
function makeDeck():PokerCard[]{return ["S","H","D","C"].flatMap(suit=>Array.from({length:13},(_,i)=>({rank:i+2,suit:suit as PokerCard["suit"]})));}
function shuffle<T>(items:T[]):T[]{const a=[...items];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
function nextSeat(seats:Seat[],from:number,canAct=true):number{
 for(let step=1;step<=seats.length;step++){const i=(from+step)%seats.length,s=seats[i];if(!s.folded&&(!canAct||(!s.allIn&&s.stack>0)))return i;}
 return -1;
}
function publicTable(id:string,t:Table,p:PrivateState,uid:string){
 const finished=t.status==="finished";
 return {id,name:t.name,visibility:t.visibility,status:t.status,buyIn:t.buyIn,fee:t.fee,maxPlayers:t.maxPlayers,pot:t.pot,street:t.street,turn:t.turn,currentBet:t.currentBet,minRaise:t.minRaise,communityCards:t.communityCards,dealerIndex:t.dealerIndex,createdAtMs:t.createdAtMs,updatedAtMs:t.updatedAtMs,turnStartedAtMs:t.turnStartedAtMs,turnDeadlineMs:t.turnStartedAtMs+30000,seats:t.seats.map((s,i)=>({uid:s.uid,name:s.name,isBot:s.uid.startsWith("__POKER_BOT__"),stack:s.stack,committed:s.committed,totalCommitted:s.totalCommitted,folded:s.folded,allIn:s.allIn,isDealer:i===t.dealerIndex,holeCards:finished?(p.holeCards[s.uid]||[]):s.uid===uid?(p.holeCards[s.uid]||[]):[]})),isMyTurn:t.status==="playing"&&t.seats[t.turn]?.uid===uid,result:t.result||null};
}
async function debitEntry(tx:any,db:any,uid:string,amount:number,tableId:string,key:string,description:string){
 const walletRef=db.collection("wallets").doc(uid),ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,key));
 const [walletSnap,ledgerSnap]=await Promise.all([tx.get(walletRef),tx.get(ledgerRef)]);
 if(ledgerSnap.exists)throw new Error("This Poker entry has already been processed.");
 const wallet=walletSnap.data()||{},balance=Number(wallet.ecoinBalance||0);
 if(!Number.isSafeInteger(balance)||balance<amount)throw new Error("Insufficient Ecoin. You need "+amount+" Ecoin including the 50 Ecoin game fee.");
 const next=balance-amount,stamp=FieldValue.serverTimestamp();
 if(walletSnap.exists)tx.update(walletRef,{ecoinBalance:next,updatedAt:stamp});else tx.create(walletRef,{userId:uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});
 tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount:-amount,balanceAfter:next,feature:"poker",type:"reserve",description,referenceId:tableId,idempotencyKey:key,createdAt:stamp});
}
async function creditPlayers(tx:any,db:any,tableId:string,t:Table,privateState:PrivateState,payouts:Record<string,number>,result:any){
 const credits=t.seats.map(s=>({uid:s.uid,amount:s.stack+Number(payouts[s.uid]||0),isBot:s.uid.startsWith("__POKER_BOT__")})).filter(x=>x.amount>0);
 const humans=credits.filter(x=>!x.isBot),botTotal=credits.filter(x=>x.isBot).reduce((sum,x)=>sum+x.amount,0);
 const refs=humans.map(x=>({wallet:db.collection("wallets").doc(x.uid),ledger:db.collection("walletTransactions").doc(ledgerId(x.uid,"poker:"+tableId+":settlement"))}));
 const [snaps,houseSnap,houseLedgerSnap]=await Promise.all([
  Promise.all(refs.flatMap(x=>[tx.get(x.wallet),tx.get(x.ledger)])),
  tx.get(db.collection("jackMateHouse").doc("treasury")),
  tx.get(db.collection("pokerHouseTransactions").doc("settlement:"+tableId))
 ]);
 const stamp=FieldValue.serverTimestamp();
 for(let i=0;i<humans.length;i++){
  const c=humans[i],walletSnap=snaps[i*2],ledgerSnap=snaps[i*2+1];if(ledgerSnap.exists)continue;
  const balance=Number(walletSnap.data()?.ecoinBalance||0),next=balance+c.amount;
  if(!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(next)||next<0)throw new Error("A Poker wallet balance is invalid.");
  if(walletSnap.exists)tx.update(refs[i].wallet,{ecoinBalance:next,updatedAt:stamp});else tx.create(refs[i].wallet,{userId:c.uid,ecoinBalance:next,egoldBalance:0,createdAt:stamp,updatedAt:stamp});
  tx.create(refs[i].ledger,{userId:c.uid,currency:"ecoin",amount:c.amount,balanceAfter:next,feature:"poker",type:"settlement",description:"Poker table settlement",referenceId:tableId,idempotencyKey:"poker:"+tableId+":settlement",createdAt:stamp});
 }
 if(botTotal&&!houseLedgerSnap.exists){
  const houseBalance=Number(houseSnap.data()?.ecoinBalance||0),next=houseBalance+botTotal;
  if(!Number.isSafeInteger(houseBalance)||houseBalance<0||!Number.isSafeInteger(next)||next<0)throw new Error("Arcade bot reserve is invalid during Poker settlement.");
  tx.set(db.collection("jackMateHouse").doc("treasury"),{ecoinBalance:next,updatedAt:stamp},{merge:true});
  tx.create(db.collection("pokerHouseTransactions").doc("settlement:"+tableId),{amount:botTotal,tableId,description:"Poker bot stacks and payouts returned to the Arcade reserve",createdAt:stamp});
 }
 t.status="finished";t.street="showdown";t.result={...result,payouts,finishedAtMs:Date.now()};
 tx.update(db.collection("pokerTables").doc(tableId),{status:"finished",street:"showdown",seats:t.seats,pot:t.pot,result:t.result,updatedAtMs:Date.now(),updatedAt:stamp});
 tx.set(db.collection("pokerPrivate").doc(tableId),{...privateState,revealed:true,updatedAt:stamp},{merge:true});
}
function revealNext(t:Table,p:PrivateState):boolean{
 const burn=()=>{p.deck.shift();};
 const deal=()=>p.deck.shift();
 if(t.street==="preflop"){burn();const a=deal(),b=deal(),c=deal();if(!a||!b||!c)throw new Error("The deck ran out.");t.communityCards.push(a,b,c);t.street="flop";}
 else if(t.street==="flop"){burn();const c=deal();if(!c)throw new Error("The deck ran out.");t.communityCards.push(c);t.street="turn";}
 else if(t.street==="turn"){burn();const c=deal();if(!c)throw new Error("The deck ran out.");t.communityCards.push(c);t.street="river";}
 else return false;
 t.seats=t.seats.map(s=>({...s,committed:0,acted:s.folded||s.allIn}));
 t.currentBet=0;t.minRaise=BIG_BLIND;
 return true;
}
function runOut(t:Table,p:PrivateState){
 while(t.communityCards.length<5){const burn=p.deck.shift(),card=p.deck.shift();if(!burn||!card)throw new Error("The deck ran out.");t.communityCards.push(card);}
 t.street="showdown";
}
function buildBettingState(t:Table):PokerBettingState{return{seats:t.seats,turn:t.turn,currentBet:t.currentBet,minRaise:t.minRaise,pot:t.pot,street:t.street};}
async function advanceAction(tx:any,db:any,id:string,t:Table,p:PrivateState,uid:string,action:PokerAction,amount=0){
 const applied=applyPokerAction(buildBettingState(t),uid,action,amount);
 t.seats=applied.state.seats as Seat[];t.pot=applied.state.pot;t.currentBet=applied.state.currentBet;t.minRaise=applied.state.minRaise;t.turn=applied.state.turn;t.street=applied.state.street;
 const live=t.seats.filter(s=>!s.folded);
 if(live.length===1){const payouts:Record<string,number>={[live[0].uid]:t.pot};await creditPlayers(tx,db,id,t,p,payouts,{winner:live[0].uid,winningHand:null,pots:[{amount:t.pot,winners:[live[0].uid]}]});return;}
 if(applied.roundComplete){
  if(t.street==="river"){t.street="showdown";const showdown=resolvePokerShowdown(t.seats.map(s=>({...s,holeCards:p.holeCards[s.uid]||[]})),t.communityCards);await creditPlayers(tx,db,id,t,p,showdown.payouts,{winnerIds:Object.keys(showdown.payouts),pots:showdown.pots,hands:showdown.hands});return;}
  revealNext(t,p);
  const actionable=t.seats.some(s=>!s.folded&&!s.allIn&&s.stack>0);
  if(!actionable){runOut(t,p);const showdown=resolvePokerShowdown(t.seats.map(s=>({...s,holeCards:p.holeCards[s.uid]||[]})),t.communityCards);await creditPlayers(tx,db,id,t,p,showdown.payouts,{winnerIds:Object.keys(showdown.payouts),pots:showdown.pots,hands:showdown.hands});return;}
  t.turn=nextSeat(t.seats,t.dealerIndex);if(t.turn<0)throw new Error("No active player can act.");
 }
 t.turnStartedAtMs=Date.now();
}
function botAction(t:Table,p:PrivateState,seat:Seat):{action:PokerAction;amount?:number}{
 const owed=Math.max(0,t.currentBet-seat.committed),hole=p.holeCards[seat.uid]||[],board=t.communityCards||[];
 if(hole.length!==2)return owed?{action:"fold"}:{action:"check"};
 const [a,b]=hole,high=Math.max(a.rank,b.rank),low=Math.min(a.rank,b.rank),pocket=a.rank===b.rank,suited=a.suit===b.suit,connected=high-low<=2;
 const boardRanks=board.map(c=>c.rank),topBoard=boardRanks.length?Math.max(...boardRanks):0,pairedBoard=boardRanks.includes(a.rank)||boardRanks.includes(b.rank);
 const boardFlushDraw=suited&&board.filter(c=>c.suit===a.suit).length>=2,boardStraightDraw=connected&&boardRanks.some(r=>Math.abs(r-high)<=2||Math.abs(r-low)<=2);
 let strength=high/2;
 if(pocket)strength=8+high/4;
 if(pairedBoard)strength=Math.max(strength,6.5+high/5);
 if(high>=topBoard&&high>=12)strength+=1.5;
 if(suited)strength+=.8;if(connected)strength+=.6;
 if(boardFlushDraw)strength+=1.2;if(boardStraightDraw)strength+=.8;
 if(t.street==="preflop"&&pocket)strength+=1.5;
 const potOdds=owed/Math.max(1,t.pot+owed),affordable=owed<=seat.stack;
 const confidence=Math.min(.92,Math.max(.04,(strength-3)/12));
 if(!owed){
  if(strength>=9&&seat.stack>=BIG_BLIND*2&&randomInt(100)<28)return{action:"bet",amount:Math.min(seat.stack,Math.max(BIG_BLIND,Math.floor(Math.max(t.pot,BIG_BLIND)*.35)))};
  return{action:"check"};
 }
 const bluffChance=potOdds<.12?randomInt(100)<9:false;
 return affordable&&(confidence>potOdds+.08||bluffChance)?{action:"call"}:{action:"fold"};
}
export default async function handler(req:any,res:any){
 try{
  const header=String(req.headers.authorization||""),token=header.startsWith("Bearer ")?header.slice(7):"";
  if(!token)return json(res,401,{error:"Sign in to play Poker."});
  const {auth,db}=adminServices(),decoded=await auth.verifyIdToken(token),uid=decoded.uid,name=clean(req.headers["x-player-name"],80)||clean(decoded.name,80)||"VYBORA player";
  const tables=db.collection("pokerTables"),privateTables=db.collection("pokerPrivate");
  if(req.method==="GET"){
   const id=clean(req.query?.tableId,100);
   if(!id){const list=await tables.where("status","==","waiting").limit(40).get();return json(res,200,{tables:list.docs.map((d:any)=>{const t=d.data() as Table;return{id:d.id,name:t.name,visibility:t.visibility,buyIn:t.buyIn,fee:t.fee,seats:t.seats.length,maxPlayers:t.maxPlayers,createdAtMs:t.createdAtMs};}).filter((t:any)=>t.visibility==="public")});}
   const ref=tables.doc(id),privateRef=privateTables.doc(id);
   const allowed=await db.runTransaction(async(tx:any)=>{const [snap,pSnap]=await Promise.all([tx.get(ref),tx.get(privateRef)]);if(!snap.exists)return{missing:true};const t=snap.data() as Table,p=(pSnap.data()||{deck:[],holeCards:{}}) as PrivateState;if(!t.seats.some(s=>s.uid===uid))return{forbidden:true};let changed=false;
    for(let step=0;step<18&&t.status==="playing";step++){const actor=t.seats[t.turn];if(!actor)break;const isBot=actor.uid.startsWith("__POKER_BOT__"),expired=Date.now()-Number(t.turnStartedAtMs||0)>=30000;if(!isBot&&!expired)break;const choice=isBot?botAction(t,p,actor):(t.currentBet>actor.committed?{action:"fold" as PokerAction}:{action:"check" as PokerAction});await advanceAction(tx,db,id,t,p,actor.uid,choice.action,choice.amount||0);changed=true;if(String(t.status)==="finished")break;}
    if(changed&&t.status==="playing"){t.updatedAtMs=Date.now();tx.update(ref,{seats:t.seats,pot:t.pot,street:t.street,turn:t.turn,currentBet:t.currentBet,minRaise:t.minRaise,communityCards:t.communityCards,turnStartedAtMs:t.turnStartedAtMs,status:t.status,updatedAtMs:t.updatedAtMs,updatedAt:FieldValue.serverTimestamp()});tx.set(privateRef,p,{merge:true});}
    return{table:t,privateState:p};
   });
   if((allowed as any).missing)return json(res,404,{error:"Poker table not found."});if((allowed as any).forbidden)return json(res,403,{error:"You are not seated at this table."});
   return json(res,200,{table:publicTable(id,(allowed as any).table,(allowed as any).privateState,uid)});
  }
  if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
  const body=req.body&&typeof req.body==="object"?req.body:{},action=clean(body.action,24),now=Date.now();
  if(action==="create"){
   const buyIn=Number(body.buyIn),maxPlayers=Number(body.maxPlayers||6),visibility=body.visibility==="private"?"private":"public";
   if(!Number.isSafeInteger(buyIn)||buyIn<1000||buyIn>1000000||!Number.isInteger(maxPlayers)||maxPlayers<2||maxPlayers>9)return json(res,400,{error:"Choose a buy-in from 1,000 to 1,000,000 Ecoin and 2–9 seats."});
   const id=randomUUID(),ref=tables.doc(id),entryKey=randomUUID(),key="poker:"+id+":entry:"+uid+":"+entryKey,table:Table={ownerId:uid,name:clean(body.name,40)||name+"'s table",visibility,status:"waiting",buyIn,fee:FEE,maxPlayers,seats:[{uid,name,entryKey,stack:buyIn,committed:0,totalCommitted:0,folded:false,allIn:false,acted:false}],pot:0,street:"preflop",turn:0,currentBet:0,minRaise:BIG_BLIND,communityCards:[],dealerIndex:0,createdAtMs:now,updatedAtMs:now,turnStartedAtMs:now};
   await db.runTransaction(async(tx:any)=>{await debitEntry(tx,db,uid,buyIn+FEE,id,key,"Poker buy-in and 50 Ecoin game fee");tx.create(ref,{...table,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});tx.create(privateTables.doc(id),{deck:[],holeCards:{},revealed:false,createdAt:FieldValue.serverTimestamp()});});
   return json(res,201,{table:publicTable(id,table,{deck:[],holeCards:{}},uid),message:"Poker table created. Invite friends or wait for players to join."});
  }
  const id=clean(body.tableId,100);if(!id)return json(res,400,{error:"A Poker table ID is required."});
  const ref=tables.doc(id),privateRef=privateTables.doc(id);
  if(action==="join"){
   let result:Table|null=null;
   await db.runTransaction(async(tx:any)=>{const snap=await tx.get(ref);if(!snap.exists)throw new Error("Poker table not found.");const t=snap.data() as Table;
    if(t.status!=="waiting")throw new Error("This table has already started.");if(t.seats.some(s=>s.uid===uid))throw new Error("You are already seated.");if(t.seats.length>=t.maxPlayers)throw new Error("This table is full.");
    const entryKey=randomUUID(),key="poker:"+id+":entry:"+uid+":"+entryKey;await debitEntry(tx,db,uid,t.buyIn+FEE,id,key,"Poker buy-in and 50 Ecoin game fee");
    t.seats=[...t.seats,{uid,name,entryKey,stack:t.buyIn,committed:0,totalCommitted:0,folded:false,allIn:false,acted:false}];t.updatedAtMs=Date.now();tx.update(ref,{seats:t.seats,updatedAtMs:t.updatedAtMs,updatedAt:FieldValue.serverTimestamp()});result=t;
   });
   return json(res,200,{table:publicTable(id,result!,{deck:[],holeCards:{}},uid),message:"You joined the Poker table."});
  }
  if(action==="add_bots"){
   const count=Number(body.count||1);if(count!==1)return json(res,400,{error:"Only one Poker bot can be added to a table."});
   let updated:Table|null=null;
   await db.runTransaction(async(tx:any)=>{const snap=await tx.get(ref);if(!snap.exists)throw new Error("Poker table not found.");const t=snap.data() as Table;if(t.ownerId!==uid)throw new Error("Only the table host can add the House Bot.");if(t.status!=="waiting")throw new Error("Bots can only be added before the hand starts.");if(t.seats.some(s=>s.uid.startsWith("__POKER_BOT__")))throw new Error("This table already has its one allowed House Bot.");if(t.seats.length>=t.maxPlayers)throw new Error("There is no free seat for the House Bot.");const botId="__POKER_BOT__"+randomUUID();t.seats=[...t.seats,{uid:botId,name:"AceBot "+randomInt(10,100),stack:t.buyIn,committed:0,totalCommitted:0,folded:false,allIn:false,acted:false}];t.updatedAtMs=Date.now();tx.update(ref,{seats:t.seats,updatedAtMs:t.updatedAtMs,updatedAt:FieldValue.serverTimestamp()});updated=t;});
   return json(res,200,{table:publicTable(id,updated!,{deck:[],holeCards:{}},uid),message:"One House Bot joined the table. Its virtual bankroll is unlimited; no player wallet is charged."});
  }
  if(action==="start"){
   let result:Table|null=null;
   await db.runTransaction(async(tx:any)=>{const snap=await tx.get(ref);if(!snap.exists)throw new Error("Poker table not found.");const t=snap.data() as Table;if(t.ownerId!==uid)throw new Error("Only the table host can start the game.");if(t.status!=="waiting")throw new Error("This table has already started.");if(t.seats.length<2)throw new Error("At least two players are required.");
    const deck=shuffle(makeDeck()),holeCards:Record<string,PokerCard[]>={};
    for(let card=0;card<2;card++)for(const seat of t.seats)(holeCards[seat.uid]??=[]).push(deck.shift()!);
    const n=t.seats.length,small=t.seats.length===2?t.dealerIndex:(t.dealerIndex+1)%n,big=(small+1)%n;
    t.seats=t.seats.map((s,i)=>({...s,committed:i===small?SMALL_BLIND:i===big?BIG_BLIND:0,totalCommitted:i===small?SMALL_BLIND:i===big?BIG_BLIND:0,stack:s.stack-(i===small?SMALL_BLIND:i===big?BIG_BLIND:0),allIn:false,acted:false}));
    t.pot=SMALL_BLIND+BIG_BLIND;t.currentBet=BIG_BLIND;t.street="preflop";t.status="playing";t.turn=nextSeat(t.seats,big,false);t.updatedAtMs=Date.now();t.turnStartedAtMs=t.updatedAtMs;
    tx.update(ref,{...t,updatedAt:FieldValue.serverTimestamp()});tx.set(privateRef,{deck,holeCards,revealed:false,updatedAt:FieldValue.serverTimestamp()},{merge:true});result=t;
   });
   const p=(await privateRef.get()).data() as PrivateState;return json(res,200,{table:publicTable(id,result!,p,uid),message:"Cards are dealt. The Texas Hold'em hand has started."});
  }
  if(action==="leave"){
   await db.runTransaction(async(tx:any)=>{const snap=await tx.get(ref);if(!snap.exists)throw new Error("Poker table not found.");const t=snap.data() as Table;if(t.status!=="waiting")throw new Error("You cannot leave a table after the hand has started.");const seat=t.seats.find(s=>s.uid===uid);if(!seat)throw new Error("You are not seated at this table.");
    const walletRef=db.collection("wallets").doc(uid),entryKey=clean((seat as any).entryKey,100)||"legacy",key="poker:"+id+":leave:"+uid+":"+entryKey,ledgerRef=db.collection("walletTransactions").doc(ledgerId(uid,key));
    const remaining=t.seats.filter(s=>s.uid!==uid),remainingHumans=remaining.filter(s=>!s.uid.startsWith("__POKER_BOT__")),orphanedBots=remainingHumans.length?[]:remaining.filter(s=>s.uid.startsWith("__POKER_BOT__")),houseRef=db.collection("jackMateHouse").doc("treasury");
    const [walletSnap,ledgerSnap,houseSnap]=await Promise.all([tx.get(walletRef),tx.get(ledgerRef),orphanedBots.length?tx.get(houseRef):Promise.resolve(null)]);
    const stamp=FieldValue.serverTimestamp();
    if(!ledgerSnap.exists){const balance=Number(walletSnap.data()?.ecoinBalance||0),amount=t.buyIn+FEE;if(!Number.isSafeInteger(balance)||balance<0)throw new Error("A Poker wallet balance is invalid.");if(walletSnap.exists)tx.update(walletRef,{ecoinBalance:balance+amount,updatedAt:stamp});else tx.create(walletRef,{userId:uid,ecoinBalance:amount,egoldBalance:0,createdAt:stamp,updatedAt:stamp});tx.create(ledgerRef,{userId:uid,currency:"ecoin",amount,balanceAfter:balance+amount,feature:"poker",type:"refund",description:"Poker waiting-table cancellation refund",referenceId:id,idempotencyKey:key,createdAt:stamp});}
    if(orphanedBots.length){const houseBalance=Number(houseSnap?.data()?.ecoinBalance||0),refund=orphanedBots.length*(t.buyIn+FEE);if(!Number.isSafeInteger(houseBalance)||houseBalance<0||!Number.isSafeInteger(houseBalance+refund))throw new Error("Arcade bot reserve is invalid during table cancellation.");tx.set(houseRef,{ecoinBalance:houseBalance+refund,updatedAt:stamp},{merge:true});tx.create(db.collection("pokerHouseTransactions").doc("cancel:"+id+":"+randomUUID()),{amount:refund,tableId:id,description:"Refunded Poker bot buy-ins and fees after all human players left",createdAt:stamp});}
    t.seats=orphanedBots.length?[]:remaining;if(t.ownerId===uid&&remainingHumans.length)t.ownerId=remainingHumans[0].uid;t.updatedAtMs=Date.now();if(!t.seats.length)t.status="cancelled";tx.update(ref,{seats:t.seats,ownerId:t.ownerId,status:t.status,updatedAtMs:t.updatedAtMs,updatedAt:stamp});});

   return json(res,200,{ok:true,message:"You left the waiting table and your buy-in and fee were refunded."});
  }
  if(action==="act"){
   const pokerAction=clean(body.pokerAction,16) as PokerAction,amount=Number(body.amount||0);let result:Table|null=null,privateResult:PrivateState={deck:[],holeCards:{}};
   await db.runTransaction(async(tx:any)=>{
    const [snap,pSnap]=await Promise.all([tx.get(ref),tx.get(privateRef)]);if(!snap.exists)throw new Error("Poker table not found.");const t=snap.data() as Table,p=(pSnap.data()||{deck:[],holeCards:{}}) as PrivateState;
    if(t.status!=="playing")throw new Error("This hand is not active.");if(!t.seats.some(s=>s.uid===uid))throw new Error("You are not seated at this table.");
    await advanceAction(tx,db,id,t,p,uid,pokerAction,amount);
    for(let step=0;step<18&&t.status==="playing";step++){const actor=t.seats[t.turn];if(!actor||!actor.uid.startsWith("__POKER_BOT__"))break;const choice=botAction(t,p,actor);await advanceAction(tx,db,id,t,p,actor.uid,choice.action,choice.amount||0);}
    if(t.status==="playing"){t.updatedAtMs=Date.now();tx.update(ref,{seats:t.seats,pot:t.pot,street:t.street,turn:t.turn,currentBet:t.currentBet,minRaise:t.minRaise,communityCards:t.communityCards,turnStartedAtMs:t.turnStartedAtMs,status:t.status,updatedAtMs:t.updatedAtMs,updatedAt:FieldValue.serverTimestamp()});tx.set(privateRef,p,{merge:true});}
    result=t;privateResult=p;
   });
   return json(res,200,{table:publicTable(id,result!,privateResult,uid),message:result!.status==="finished"?"The Poker hand is settled and Ecoin payouts have been credited.":"Action accepted."});
  }
  return json(res,400,{error:"Unknown Poker action."});
 }catch(error:any){
  const message=String(error?.message||"Unable to process this Poker action.");
  const status=/not found/i.test(message)?404:/Insufficient|already seated|already started|table is full|at least two|Only the table host|cannot leave|not seated|not active|not your turn|no bet|minimum raise|exceeds|Duplicate|requires|not allowed|Invalid|cannot check/i.test(message)?409:500;
  if(status===500)console.error("poker error",error);
  return json(res,status,{error:message});
 }
}
