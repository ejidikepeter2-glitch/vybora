import {useMemo,useState} from "react";
import type {User} from "firebase/auth";
import {ArrowLeft,ArrowRight,ArrowUpRight,CreditCard,CheckCircle2,Clock3,Coins,LockKeyhole,Plus,ShieldCheck,Spade,Star,Trophy,Users,Wallet,Gamepad2} from "lucide-react";

type Game="home"|"jack"|"poker";
export default function ArcadeHub({user,onMemoryMatch}:{user:User;onMemoryMatch?:()=>void}){
 const [game,setGame]=useState<Game>("home");
 const [jackStake,setJackStake]=useState("500");
 const [jackSecondCard,setJackSecondCard]=useState(false);
 const [pokerBuyIn,setPokerBuyIn]=useState("1000");
 const [tableType,setTableType]=useState<"public"|"private">("public");
 const [privateName,setPrivateName]=useState("");
 const [notice,setNotice]=useState("");
 const username=user.displayName||user.email?.split("@")[0]||"VYBORA player";
 const jackValid=Number(jackStake)>=50&&Number(jackStake)<=50000&&Number.isInteger(Number(jackStake));
 const pokerValid=Number(pokerBuyIn)>=1000&&Number.isInteger(Number(pokerBuyIn));
 const cards=useMemo(()=>["A","K","Q","J"],[]);
 const back=()=>{setGame("home");setNotice("");};
 return <section className="vy-arcade">
  <header className="vy-arcade-hero">
   <div className="vy-arcade-hero-copy"><span className="vy-arcade-kicker"><Gamepad2 size={14}/> VYBORA ARCADE</span><span className="vy-arcade-welcome">Welcome, {username}</span><h1>{game==="home"?"Play together.":game==="jack"?"Jack n Mate":"VYBORA Poker"}</h1><p>{game==="home"?"Live multiplayer games, designed for your phone and desktop.":game==="jack"?"One shared card round. Everyone sees the same countdown and final result.":"Texas Hold'em tables with private rooms and up to nine seats."}</p></div>
   <div className="vy-arcade-hero-mark" aria-hidden="true">♠</div>
  </header>
  <div className="vy-arcade-wallet"><div className="vy-arcade-wallet-icon"><Wallet/></div><div><small>Game currency</small><b>Ecoin only</b><span>Egold is not used in Arcade games.</span></div><span className="vy-arcade-wallet-state"><LockKeyhole size={14}/> Wallet connection pending</span></div>
  {game==="home"?<>
   <div className="vy-arcade-section-head"><div><span>CHOOSE YOUR GAME</span><h2>Featured games</h2></div><span className="vy-arcade-count">02 GAMES</span></div>
   <div className="vy-arcade-game-grid">
    <button className="vy-arcade-game-card vy-arcade-jack" onClick={()=>setGame("jack")}>
     <div className="vy-arcade-art"><div className="vy-arcade-card-fan"><span>♠<b>A</b></span><span className="red">♥<b>K</b></span><span>♣<b>Q</b></span></div><span className="vy-arcade-art-glow"/></div>
     <div className="vy-arcade-game-copy"><span className="vy-arcade-game-tag">LIVE CARD ROUND</span><h3>Jack n Mate</h3><p>Choose one card, or optionally pick a second card to increase your stake.</p><div className="vy-arcade-game-meta"><span><Clock3 size={15}/> 2-minute rounds</span><span><Users size={15}/> Open entry</span></div><span className="vy-arcade-play">View game <ArrowRight size={17}/></span></div>
    </button>
    <button className="vy-arcade-game-card vy-arcade-poker" onClick={()=>setGame("poker")}>
     <div className="vy-arcade-art"><div className="vy-arcade-chip-stack"><i/><i/><i/></div><div className="vy-arcade-poker-cards"><span> A♠</span><span className="red">K♥</span></div><span className="vy-arcade-art-glow"/></div>
     <div className="vy-arcade-game-copy"><span className="vy-arcade-game-tag">TEXAS HOLD'EM</span><h3>Poker</h3><p>Join public tables or create private rooms with friends. Up to nine players.</p><div className="vy-arcade-game-meta"><span><Users size={15}/> Up to 9 seats</span><span><LockKeyhole size={15}/> Private rooms</span></div><span className="vy-arcade-play">Explore tables <ArrowRight size={17}/></span></div>
    </button>
   </div>
    <button className="vy-arcade-game-card vy-arcade-memory" onClick={()=>onMemoryMatch?.()}>
     <div className="vy-arcade-art"><div className="vy-arcade-memory-symbols"><span>🧠</span><span>🎯</span><span>✨</span></div><span className="vy-arcade-art-glow"/></div>
     <div className="vy-arcade-game-copy"><span className="vy-arcade-game-tag">PUZZLE · SINGLE PLAYER</span><h3>Memory Match</h3><p>Find all eight matching pairs, beat your best time and climb the leaderboard.</p><div className="vy-arcade-game-meta"><span><Star size={15}/> Personal best</span><span><Trophy size={15}/> Scoreboard</span></div><span className="vy-arcade-play">Play game <ArrowRight size={17}/></span></div>
    </button>
   <div className="vy-arcade-rules-strip"><ShieldCheck/><div><b>Fair-play design</b><span>Server-verified cards, protected Ecoin transactions and public round results are required before wagering is enabled.</span></div></div>
   <section className="vy-arcade-coming"><div><Trophy/><div><b>Game history & leaderboards</b><span>Round results, poker hand history and verified winners will appear here after the secure game service is connected.</span></div></div><span className="vy-arcade-status">IN DEVELOPMENT</span></section>
  </>:<>
   <button className="vy-arcade-back" onClick={back}><ArrowLeft size={16}/> All games</button>
   {game==="jack"?<div className="vy-arcade-detail">
    <div className="vy-arcade-detail-heading"><div><span className="vy-arcade-game-tag">JACK N MATE · LIVE ROUND FORMAT</span><h2>One round. Up to two cards each.</h2><p>Every player must pick one card and may optionally pick a second. A new round cannot start until the current one is settled.</p></div><div className="vy-arcade-large-card">A<span>♠</span></div></div>
    <div className="vy-arcade-stats-grid"><div><small>Entry range</small><b>50 – 50,000</b><span>Ecoin per player</span></div><div><small>Round length</small><b>02:00</b><span>Shared countdown</span></div><div><small>Card picks</small><b>1 or 2</b><span>Second card optional</span></div><div><small>Platform fee</small><b>0%</b><span>Winner gets the pool</span></div></div>
    <div className="vy-arcade-panel"><div className="vy-arcade-panel-head"><div><span>CREATE A ROUND</span><h3>Choose your stake</h3></div><span className="vy-arcade-status">SETUP</span></div>
     <label className="vy-arcade-field">Stake amount (Ecoin)<input inputMode="numeric" type="number" min="50" max="50000" step="1" value={jackStake} onChange={e=>setJackStake(e.target.value)}/></label>
     <div className="vy-arcade-range"><span>Minimum 50</span><span>Maximum 50,000</span></div>
     <label className="vy-arcade-second-card"><input type="checkbox" checked={jackSecondCard} onChange={e=>setJackSecondCard(e.target.checked)}/><span><b>Pick a second card (optional)</b><small>Each card uses the same stake amount. Choose two cards to double your total stake.</small></span></label>
     <div className="vy-arcade-total-stake"><span>Total entry ({jackSecondCard?"2 cards":"1 card"})</span><b>{((Number(jackStake)||0)*(jackSecondCard?2:1)).toLocaleString()} Ecoin</b></div>
     <div className="vy-arcade-quick"><button onClick={()=>setJackStake("50")}>50</button><button onClick={()=>setJackStake("500")}>500</button><button onClick={()=>setJackStake("5000")}>5,000</button><button onClick={()=>setJackStake("50000")}>50,000</button></div>
     <div className="vy-arcade-callout"><Coins/><span>Available Ecoin will be checked and reserved securely before an entry is accepted.</span></div>
     <button className="vy-arcade-primary" disabled={!jackValid} onClick={()=>setNotice("Round creation will be enabled after the secure Ecoin wallet and server game service are connected.")}>Start round <ArrowUpRight size={17}/></button>
     {!jackValid&&<small className="vy-arcade-error">Enter a whole number from 50 to 50,000 Ecoin.</small>}
    </div>
    <div className="vy-arcade-panel"><div className="vy-arcade-panel-head"><div><span>ROUND RULES</span><h3>How Jack n Mate works</h3></div><Spade/></div><ol className="vy-arcade-steps"><li>One player starts a round and sets the Ecoin stake.</li><li>Everyone else joins at the exact same stake before the two-minute timer ends.</li><li>Each participant receives one server-generated card and may optionally pay the same stake for a second card. All picks stay hidden until the round closes.</li><li>The highest card wins. A player with two cards can win with their highest card; equal winning ranks share the prize pool.</li><li>Each selected card adds one stake to that player's entry (for example, 50 Ecoin for one card or 100 Ecoin for two). The winner receives the settled prize pool.</li><li>If fewer than two players enter, or the round fails, all stakes are refunded.</li></ol><p className="vy-arcade-note">Card rank: A, K, Q, J, 10 down to 2. Each player may choose a maximum of two cards; the second card is optional and doubles that player’s stake. Suits do not break ties.</p></div>
   </div>:<div className="vy-arcade-detail">
    <div className="vy-arcade-detail-heading"><div><span className="vy-arcade-game-tag">TEXAS HOLD'EM</span><h2>Find your table.</h2><p>Public games and invite-only rooms, with a maximum of nine players at each table.</p></div><div className="vy-arcade-poker-mark">♣</div></div>
    <div className="vy-arcade-stats-grid"><div><small>Game type</small><b>Texas Hold'em</b><span>Standard hand rankings</span></div><div><small>Seats per table</small><b>2 – 9</b><span>Maximum nine</span></div><div><small>Minimum buy-in</small><b>1,000</b><span>Ecoin</span></div><div><small>Platform fee</small><b>To be disclosed</b><span>Before joining</span></div></div>
    <div className="vy-arcade-panel"><div className="vy-arcade-panel-head"><div><span>TABLE FINDER</span><h3>Choose how to play</h3></div><Users/></div>
     <div className="vy-arcade-toggle"><button className={tableType==="public"?"active":""} onClick={()=>setTableType("public")}>Public tables</button><button className={tableType==="private"?"active":""} onClick={()=>setTableType("private")}>Private table</button></div>
     {tableType==="public"?<div className="vy-arcade-empty"><Users/><b>No verified live tables yet</b><span>Public tables will appear here when the real-time poker service is connected.</span></div>:<><label className="vy-arcade-field">Private table name<input value={privateName} onChange={e=>setPrivateName(e.target.value)} placeholder="e.g. Friday Friends"/></label><label className="vy-arcade-field">Minimum buy-in (Ecoin)<input type="number" min="1000" step="100" inputMode="numeric" value={pokerBuyIn} onChange={e=>setPokerBuyIn(e.target.value)}/></label><div className="vy-arcade-callout"><LockKeyhole/><span>Private rooms will use invite codes. Only invited players can enter.</span></div><button className="vy-arcade-primary" disabled={!privateName.trim()||!pokerValid} onClick={()=>setNotice("Private table creation will be enabled after secure Ecoin wallet and poker services are connected.")}>Create private table <Plus size={17}/></button></>}
    </div>
    <div className="vy-arcade-panel"><div className="vy-arcade-panel-head"><div><span>HOW TO PLAY</span><h3>Texas Hold'em</h3></div><CardSim/></div><div className="vy-arcade-street-list"><div><b>1</b><span><strong>Pre-flop</strong><small>Two private cards are dealt to each player.</small></span><div className="vy-arcade-mini-cards">{cards.slice(0,2).map(c=><i key={c}>{c}</i>)}</div></div><div><b>2</b><span><strong>Flop</strong><small>Three community cards are revealed.</small></span><div className="vy-arcade-mini-cards"><i>?</i><i>?</i><i>?</i></div></div><div><b>3</b><span><strong>Turn</strong><small>The fourth community card appears.</small></span><div className="vy-arcade-mini-cards"><i>?</i></div></div><div><b>4</b><span><strong>River & showdown</strong><small>The fifth card appears; the best five-card hand wins.</small></span><div className="vy-arcade-mini-cards"><i>?</i></div></div></div><p className="vy-arcade-note">Actions: check, call, bet, raise, fold and all-in. Equal best hands split the pot.</p></div>
   </div>}
  </>}
  {notice&&<div className="vy-arcade-notice"><CheckCircle2/><span>{notice}</span></div>}
  <p className="vy-arcade-safety">Game entry and Ecoin transfers are not active in this preview. They must be processed by a trusted server, not by the browser, to prevent forged cards, duplicate payouts and altered balances.</p>
 </section>;
}
