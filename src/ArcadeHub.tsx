import {useCallback,useEffect,useState} from "react";
import type {User} from "firebase/auth";
import {getIdToken} from "firebase/auth";
import {ArrowLeft,ArrowRight,Clock3,Coins,LockKeyhole,ShieldCheck,Spade,Trophy,Users,Wallet,Gamepad2,RefreshCw,Brain} from "lucide-react";
import CurrencyCoin from "./CurrencyCoin";
import PokerTable from "./PokerTable";

type Game="home"|"jack"|"poker";
async function readApiJson(response:Response){
 const raw=await response.text();
 let data:any={};
 try{data=raw?JSON.parse(raw):{};}catch{throw new Error(raw.trim().slice(0,240)||`Server returned HTTP ${response.status}.`);}
 if(!response.ok)throw new Error(data.error||data.message||`Request failed (${response.status}).`);
 return data;
}

type Card={rank:number;suit:string;label:string};
type Player={uid:string;name:string;stake:number;cardCount:number;hasPicked:boolean;cards:Card[];isBot?:boolean};
type Round={id:string;status:"open"|"settled";stake:number;createdAtMs:number;endsAtMs:number;remainingMs:number;pot:number;players:Player[];result?:{winnerIds:string[];winnerNames:string[];winnerDetails?:{uid:string;name:string;cardCount:number;stake:number;payout:number;cards:Card[]}[];totalCardCount?:number;totalWinningCards?:number;winnerCount?:number;prizePool:number;payouts:Record<string,number>;refundedIds:string[];playerCount:number;eligibleCount:number;winningRank:number|null}|null};
type ApiState={active:Round|null;error?:string};
export default function ArcadeHub({user,onMemoryMatch,onTicTacToe}:{user:User;onMemoryMatch?:()=>void;onTicTacToe?:()=>void}){
 const [game,setGame]=useState<Game>("home"),[jackStake,setJackStake]=useState("50"),[cardCount,setCardCount]=useState<1|2>(1),[round,setRound]=useState<Round|null>(null),[balance,setBalance]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[now,setNow]=useState(Date.now());
 const username=user.displayName||user.email?.split("@")[0]||"VYBORA player";
 const callApi=useCallback(async(method:"GET"|"POST",body?:Record<string,unknown>)=>{
  const token=await getIdToken(user);
  const response=await fetch("/api/jack-mate",{method,headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json","X-Player-Name":username},...(body?{body:JSON.stringify(body)}:{})});
  const data=await readApiJson(response);
  return data as ApiState&{ok?:boolean;message?:string};
 },[user,username]);
 const refresh=useCallback(async(loadWallet=true)=>{
  try{const state=await callApi("GET");setRound(state.active||null);if(loadWallet){const token=await getIdToken(user);const wallet=await fetch("/api/wallet",{headers:{Authorization:"Bearer "+token}});if(wallet.ok){const w=await wallet.json();setBalance(Number(w.ecoinBalance||0));}}setError("");}
  catch(e){setError(e instanceof Error?e.message:"Unable to connect to the game.");}
 },[callApi,user]);
 useEffect(()=>{void refresh();const poll=window.setInterval(()=>{void refresh(false);setNow(Date.now());},2000);return()=>window.clearInterval(poll);},[refresh]);
 const act=async(body:Record<string,unknown>)=>{setBusy(true);setError("");setNotice("");try{const result=await callApi("POST",body);setNotice(result.message||"Action completed.");await refresh();}catch(e){setError(e instanceof Error?e.message:"Game action failed.");}finally{setBusy(false);}};
 const back=()=>{setGame("home");setNotice("");setError("");};
 const remaining=Math.max(0,(round?.endsAtMs||0)-now),minutes=Math.floor(remaining/60000),seconds=Math.floor((remaining%60000)/1000);
 const mine=round?.players.find(p=>p.uid===user.uid),isOpen=round?.status==="open",jackValid=Number.isSafeInteger(Number(jackStake))&&Number(jackStake)>=50&&Number(jackStake)<=50000;
 return <section className="vy-arcade">
  <header className="vy-arcade-hero"><div className="vy-arcade-hero-copy"><span className="vy-arcade-kicker"><Gamepad2 size={14}/> VYBORA ARCADE</span><span className="vy-arcade-welcome">Welcome, {username}</span><h1>{game==="home"?"Play together.":game==="jack"?"Jack n Mate":"VYBORA Poker"}</h1><p>{game==="home"?"Live multiplayer games, designed for your phone and desktop.":game==="jack"?"Join the live round, choose one or two cards and compete for the Ecoin pool.":"Create a Texas Hold’em table, invite friends or add AI opponents."}</p></div><div className="vy-arcade-hero-mark" aria-hidden="true">♠</div></header>
  <div className="vy-arcade-wallet"><div className="vy-arcade-wallet-icon"><Wallet/></div><div><small>Your game balance</small><b><>{balance===null?"Loading…":balance.toLocaleString()} <CurrencyCoin currency="ecoin" size="md"/></></b><span>Egold is not used in Arcade games.</span></div><button className="vy-arcade-refresh" onClick={()=>void refresh()} aria-label="Refresh balance"><RefreshCw size={16}/></button></div>
  {game==="home"?<>
   <div className="vy-arcade-section-head"><div><span>CHOOSE YOUR GAME</span><h2>Featured games</h2></div><span className="vy-arcade-count">04 GAMES</span></div>
   <div className="vy-arcade-game-grid">
    <button className="vy-arcade-game-card vy-arcade-jack" onClick={()=>setGame("jack")}><div className="vy-arcade-art"><div className="vy-arcade-card-fan"><span>♠<b>A</b></span><span className="red">♥<b>K</b></span><span>♣<b>Q</b></span></div><span className="vy-arcade-art-glow"/></div><div className="vy-arcade-game-copy"><span className="vy-arcade-game-tag">LIVE MULTIPLAYER</span><h3>Jack n Mate</h3><p>Join the same two-minute round. Pick one card or two and compete for the shared prize pool.</p><div className="vy-arcade-game-meta"><span><Clock3 size={15}/> 2-minute rounds</span><span><Users size={15}/> Live entry</span></div><span className="vy-arcade-play">Play now <ArrowRight size={17}/></span></div></button>
    <button className="vy-arcade-game-card vy-arcade-poker" onClick={()=>setGame("poker")}><div className="vy-arcade-art"><div className="vy-arcade-chip-stack"><i/><i/><i/></div><div className="vy-arcade-poker-cards"><span> A♠</span><span className="red">K♥</span></div><span className="vy-arcade-art-glow"/></div><div className="vy-arcade-game-copy"><span className="vy-arcade-game-tag">TEXAS HOLD'EM</span><h3>Poker</h3><p>Texas Hold’em tables with public and private rooms, up to nine players.</p><div className="vy-arcade-game-meta"><span><Users size={15}/> Up to 9 seats</span><span><LockKeyhole size={15}/> Private rooms</span></div><span className="vy-arcade-play">View details <ArrowRight size={17}/></span></div></button>
    <button className="vy-arcade-game-card vy-arcade-tictactoe" onClick={()=>onTicTacToe?.()}><div className="vy-arcade-art"><div className="vy-arcade-ttt-art"><span>X</span><span>O</span><span>X</span><span>O</span></div><span className="vy-arcade-art-glow"/></div><div className="vy-arcade-game-copy"><span className="vy-arcade-game-tag">MULTIPLAYER · AI</span><h3>Tic Tac Toe</h3><p>Challenge friends in private rooms, find public opponents or test your strategy against AI.</p><div className="vy-arcade-game-meta"><span><Users size={15}/> Friend matches</span><span><Brain size={15}/> 3 AI levels</span></div><span className="vy-arcade-play">Play now <ArrowRight size={17}/></span></div></button>
   </div>
   <button className="vy-arcade-game-card vy-arcade-memory" onClick={()=>onMemoryMatch?.()}><div className="vy-arcade-art"><div className="vy-arcade-memory-symbols"><span>🧠</span><span>🎯</span><span>✨</span></div><span className="vy-arcade-art-glow"/></div><div className="vy-arcade-game-copy"><span className="vy-arcade-game-tag">PUZZLE · SINGLE PLAYER</span><h3>Memory Match</h3><p>Find all eight matching pairs, beat your best time and climb the leaderboard.</p><div className="vy-arcade-game-meta"><span><Trophy size={15}/> Scoreboard</span></div><span className="vy-arcade-play">Play game <ArrowRight size={17}/></span></div></button>
   <div className="vy-arcade-rules-strip"><ShieldCheck/><div><b>Protected Ecoin gameplay</b><span>Entries, cards, countdowns and payouts are controlled by the server. Each entry is recorded once in the wallet ledger.</span></div></div>
  </>:<>
   <button className="vy-arcade-back" onClick={back}><ArrowLeft size={16}/> All games</button>
   {game==="jack"?<>
    <div className="vy-arcade-detail-heading"><div><span className="vy-arcade-game-tag">JACK N MATE · LIVE ROUND</span><h2>One round. Up to two cards each.</h2><p>Everyone joins the same round at the creator's stake. The server closes it after exactly two minutes.</p></div><div className="vy-arcade-large-card">A<span>♠</span></div></div>
    <div className="vy-arcade-stats-grid"><div><small>Entry range</small><b>50 – 50,000</b><span>Ecoin per card</span></div><div><small>Round length</small><b>02:00</b><span>Shared countdown</span></div><div><small>Card picks</small><b>1 or 2</b><span>Second card optional</span></div><div><small>Platform fee</small><b>0 Ecoin</b><span>No platform fee</span></div></div>
    {round&&<div className="vy-arcade-panel"><div className="vy-arcade-panel-head"><div><span>{isOpen?"LIVE ROUND":"LAST ROUND RESULT"}</span><h3>{isOpen?"Round in progress":"Round settled"}</h3></div><span className="vy-arcade-status">{isOpen?"LIVE":"FINISHED"}</span></div>
     {isOpen&&<div className="vy-arcade-countdown"><Clock3/><b>{String(minutes).padStart(2,"0")}:{String(seconds).padStart(2,"0")}</b><span>time remaining</span></div>}
     <div className="vy-arcade-round-meta"><span><Users size={15}/> {round.players.length} players</span><span><Coins size={15}/> {round.pot.toLocaleString()} Ecoin in pool</span><span>Stake: {round.stake.toLocaleString()} per card</span></div>
     <div className="vy-arcade-players">{round.players.map(p=><div className="vy-arcade-player" key={p.uid}><div><b>{p.name}{p.uid===user.uid?" (You)":p.uid.startsWith("__JACK_BOT__")?" · BOT":""}</b><small>{p.cardCount} card{p.cardCount===1?"":"s"} · {p.stake.toLocaleString()} Ecoin</small></div><div className="vy-arcade-player-cards">{p.cards.length?p.cards.map((c,i)=><i className={c.suit==="♥"||c.suit==="♦"?"red":""} key={i}>{c.label}</i>):<i>?</i>}</div></div>)}</div>
     {isOpen&&!mine&&<div className="vy-arcade-join"><label className="vy-arcade-field">Your card count<select value={cardCount} onChange={e=>setCardCount(Number(e.target.value) as 1|2)}><option value={1}>1 card · {round.stake.toLocaleString()} Ecoin</option><option value={2}>2 cards · {(round.stake*2).toLocaleString()} Ecoin</option></select></label><button className="vy-arcade-primary" disabled={busy} onClick={()=>void act({action:"join",roundId:round.id,cardCount})}>Join this round <ArrowRight size={17}/></button></div>}
     {isOpen&&<div className="vy-arcade-bot-controls"><div><b>One VYBORA bot</b><small>The bot has its own automatic virtual bankroll and matches the round stake. You never need to fund it.</small></div><button disabled={busy||round.players.some(p=>p.isBot||p.uid.startsWith("__JACK_BOT__"))} onClick={()=>void act({action:"add_bots",roundId:round.id})}>{round.players.some(p=>p.isBot||p.uid.startsWith("__JACK_BOT__"))?"Bot joined":"Add the bot"}</button></div>}
     {mine&&isOpen&&<div className="vy-arcade-callout vy-arcade-my-entry"><Spade/><span>{mine.cardCount===1?"Your first card is dealt. You can add one more card before the timer ends.":"Your two cards are locked in. They remain hidden from other players until the round closes."}</span>{mine.cardCount===1&&remaining>0&&<button className="vy-arcade-primary vy-arcade-add-card" disabled={busy||balance===null||balance<round.stake} onClick={()=>void act({action:"add_card",roundId:round.id})}>{busy?"Please wait…":`Pick a second card · ${round.stake.toLocaleString()} Ecoin`} <ArrowRight size={16}/></button>}</div>}
     {!isOpen&&round.result&&<div className="vy-arcade-result"><Trophy/><div><b>{round.result.winnerNames.length?"🏆 Jack n Mate — Round results":"Round refunded"}</b>{round.result.winnerNames.length?<><span>{round.result.totalCardCount??round.result.eligibleCount} cards were dealt across {round.result.eligibleCount} eligible players. {round.result.totalWinningCards??0} winning card(s) qualified for the top rank.</span><span>Prize pool: <strong>{round.result.prizePool.toLocaleString()} Ecoin</strong> · {round.result.winnerCount??round.result.winnerNames.length} winner(s) · winning rank {round.result.winningRank??"—"}.</span><div className="vy-arcade-winner-list">{(round.result.winnerDetails||round.result.winnerNames.map((name,i)=>({uid:round.result!.winnerIds[i],name,cardCount:0,stake:0,payout:Number(round.result!.payouts[round.result!.winnerIds[i]]||0),cards:[]}))).map(w=><div className="vy-arcade-winner-row" key={w.uid}><span><b>{w.name}</b><small>{w.cardCount} winning card(s) · {w.stake.toLocaleString()} Ecoin staked</small></span><strong>+{w.payout.toLocaleString()} Ecoin</strong></div>)}</div><span className="vy-arcade-result-foot">Payouts shown above are the final amounts credited to each winner. Tied winners share the pool; any indivisible remainder is allocated one Ecoin at a time. Your wallet balance reflects the completed settlement.</span></>:<span>Fewer than two eligible players entered. All entry stakes have been refunded to their owners.</span>}</div></div>}
     <button className="vy-arcade-secondary" onClick={()=>void refresh()}><RefreshCw size={15}/> Refresh round</button>
    </div>}
    {(!round||!isOpen)&&<div className="vy-arcade-panel"><div className="vy-arcade-panel-head"><div><span>START A NEW ROUND</span><h3>{round?"Start another round":"Choose your stake"}</h3></div><span className="vy-arcade-status">READY</span></div>
     <label className="vy-arcade-field">Stake per card (Ecoin)<input inputMode="numeric" type="number" min="50" max="50000" step="1" value={jackStake} onChange={e=>setJackStake(e.target.value)}/></label><div className="vy-arcade-range"><span>Minimum 50</span><span>Maximum 50,000</span></div>
     <label className="vy-arcade-field">Number of cards<select value={cardCount} onChange={e=>setCardCount(Number(e.target.value) as 1|2)}><option value={1}>One card</option><option value={2}>Two cards (double stake)</option></select></label>
     <div className="vy-arcade-total-stake"><span>Total entry</span><b>{((Number(jackStake)||0)*cardCount).toLocaleString()} Ecoin</b></div>
     <div className="vy-arcade-callout"><Coins/><span>Cards are dealt randomly and securely by the server. Your balance is checked before the stake is reserved.</span></div>
     <button className="vy-arcade-primary" disabled={!jackValid||busy||isOpen} onClick={()=>void act({action:"create",stake:Number(jackStake),cardCount})}>{busy?"Please wait…":"Start round"} <ArrowRight size={17}/></button>
     {!jackValid&&<small className="vy-arcade-error">Enter a whole number from 50 to 50,000 Ecoin.</small>}
    </div>}
    <div className="vy-arcade-panel"><div className="vy-arcade-panel-head"><div><span>ROUND RULES</span><h3>How Jack n Mate works</h3></div><Spade/></div><ol className="vy-arcade-steps"><li>One player starts a round and sets the Ecoin stake.</li><li>Everyone joins at the exact same stake before the two-minute timer ends.</li><li>Each player chooses one or two cards. The server deals unique cards and hides opponents' cards until settlement.</li><li>The highest rank wins. Equal highest ranks share the entire eligible prize pool. No platform fee is deducted.</li><li>If fewer than two players enter with cards, all entry stakes are refunded.</li></ol><p className="vy-arcade-note">Card ranks: A, K, Q, J, 10 down to 2. Suits do not break ties. One or two cards per player; each card costs the round stake.</p></div>
   </>:<PokerTable user={user} onBack={back}/>}
  </>}
  {notice&&<div className="vy-arcade-notice">{notice}</div>}{error&&<div className="vy-arcade-error">{error}</div>}
  <p className="vy-arcade-safety">Virtual Ecoin only. No cash deposits or withdrawals. Do not treat virtual game coins as real-money winnings.</p>
 </section>;
}
