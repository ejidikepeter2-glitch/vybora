import {useCallback,useEffect,useState} from "react";
import type {User} from "firebase/auth";
import {getIdToken} from "firebase/auth";
import {ArrowLeft,Copy,RefreshCw,Users,UserRound,Brain,CheckCircle2,Clock3,ArrowRight} from "lucide-react";
import GameHelp from "./GameHelp";

type Mark="X"|"O";
async function readApiJson(response:Response){
 const raw=await response.text();
 let data:any={};
 try{data=raw?JSON.parse(raw):{};}catch{throw new Error(raw.trim().slice(0,240)||`Server returned HTTP ${response.status}.`);}
 if(!response.ok)throw new Error(data.error||data.message||`Request failed (${response.status}).`);
 return data;
}

type Match={id:string;visibility:"private"|"public"|"ai";status:"waiting"|"playing"|"finished"|"abandoned";board:(Mark|null)[];turn:Mark;players:{X:string;O:string|null};playerNames?:Record<string,string>;createdAtMs:number;updatedAtMs:number;stake:number;pot:number;payouts:Record<string,number>;winner:string|null;result?:{winningMark:Mark|"draw";draw:boolean}|null;difficulty?:string|null;inviteCode?:string|null;myMark:Mark|null;isMyTurn:boolean;isAi:boolean};
export default function TicTacToe({user,onBack,friends=[],initialMatchId}:{user:User;onBack:()=>void;friends?:{id:string;displayName:string}[];initialMatchId?:string}){
 const [match,setMatch]=useState<Match|null>(null),[invite,setInvite]=useState(""),[difficulty,setDifficulty]=useState<"easy"|"medium"|"hard">("medium"),[stake,setStake]=useState("50"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[inviteFriendId,setInviteFriendId]=useState("");
 const call=useCallback(async(action:string,extra:Record<string,unknown>={})=>{
  const token=await getIdToken(user);
  const response=await fetch("/api/tic-tac-toe",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Player-Name":user.displayName||user.email?.split("@")[0]||"VYBORA player"},body:JSON.stringify({action,...extra})});
  const data=await readApiJson(response);return data as {match?:Match;message?:string};
 },[user]);
 const load=useCallback(async(id?:string)=>{
  const token=await getIdToken(user),url=id?"/api/tic-tac-toe?matchId="+encodeURIComponent(id):"/api/tic-tac-toe";
  const response=await fetch(url,{headers:{Authorization:"Bearer "+token}}),data=await readApiJson(response);
  setMatch(data.match||null);
 },[user]);
 useEffect(()=>{void load(initialMatchId).catch(e=>setError(e.message));},[load,initialMatchId]);
 useEffect(()=>{if(!match||!["waiting","playing"].includes(match.status))return;const timer=window.setInterval(()=>{void load(match.id).catch(e=>setError(e.message));},1800);return()=>window.clearInterval(timer);},[match?.id,match?.status,load]);
 const run=async(action:string,extra:Record<string,unknown>={})=>{setBusy(true);setError("");setNotice("");try{const result=await call(action,extra);if(result.match)setMatch(result.match);else await load();setNotice(result.message||"Done.");}catch(e){setError(e instanceof Error?e.message:"Something went wrong.");}finally{setBusy(false);}};
 const create=(kind:"private"|"public"|"ai")=>void run(kind==="ai"?"ai_create":"create",kind==="ai"?{difficulty}:{visibility:kind,stake:Number(stake)});
 const inviteFriend=async()=>{const target=friends.find(f=>f.id===inviteFriendId);if(!target)return;setBusy(true);setError("");setNotice("");try{const created=await call("create",{visibility:"private",stake:Number(stake)});if(!created.match)throw new Error("Could not create the private match.");setMatch(created.match);const token=await getIdToken(user),response=await fetch("/api/game-invites",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Player-Name":user.displayName||user.email?.split("@")[0]||"VYBORA player"},body:JSON.stringify({action:"create",game:"tic-tac-toe",matchId:created.match.id,recipientId:target.id,recipientName:target.displayName})}),data=await readApiJson(response);setNotice(data.message||"Invitation sent.");}catch(e){setError(e instanceof Error?e.message:"Could not send invitation.");}finally{setBusy(false);}};
 const playerName=(id:string|null)=>!id?"Waiting for player":id==="__VYBORA_AI__"?"VYBORA AI":id===user.uid?"You":match?.playerNames?.[id]||"Opponent";
 return <section className="vy-ttt">
  <header className="vy-ttt-head"><button onClick={onBack} aria-label="Back to games"><ArrowLeft/></button><div><span>VYBORA ARCADE</span><h2>Tic Tac Toe</h2><p>Challenge a friend, find a live opponent or play the AI.</p></div><span className="vy-ttt-symbol">×○</span></header><GameHelp title="How to play Tic Tac Toe"><ol><li>Play on the 3×3 grid. You are X or O.</li><li>Players take turns placing one mark in an empty square.</li><li>Get three of your marks in a row horizontally, vertically or diagonally to win.</li><li>If all nine squares fill without a line of three, the match is a draw. In a staked match, both entry stakes are refunded.</li></ol></GameHelp>
  {!match||match.status==="finished"||match.status==="abandoned"?<div className="vy-ttt-lobby">
   <div className="vy-ttt-stake-panel"><div><b>Match stake</b><small>Both players stake the same amount. Winner takes the 2-player pool; a draw refunds both.</small></div><label><span>Ecoin per player</span><input type="number" min="50" max="50000" step="1" value={stake} onChange={e=>setStake(e.target.value)}/></label><strong>50–50,000 Ecoin</strong></div>
   {match?.status==="finished"&&<div className="vy-ttt-outcome"><CheckCircle2/><b>{match.result?.draw?"It's a draw":match.winner===user.uid?"You won!":"Match finished"}</b><span>Final board saved. {match.stake>0?(match.result?.draw?"Both "+match.stake.toLocaleString()+" Ecoin stakes were refunded.":match.winner===user.uid?"You received "+(match.payouts?.[user.uid]||0).toLocaleString()+" Ecoin.":playerName(match.winner)+" received "+(match.payouts?.[match.winner||""]||0).toLocaleString()+" Ecoin."): "Start a rematch or choose another mode."}</span><button onClick={()=>void run("rematch",{matchId:match.id})} disabled={busy||match.isAi||match.stake>0}>{match.stake>0?"New staked match required":"Rematch"}</button></div>}
   <div className="vy-ttt-mode"><Brain/><div><b>Play against AI</b><small>Choose your difficulty. You play as X.</small></div><select value={difficulty} onChange={e=>setDifficulty(e.target.value as any)}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select><button onClick={()=>create("ai")} disabled={busy}>Play AI</button></div>
   <div className="vy-ttt-mode"><Users/><div><b>Public matchmaking</b><small>Join a waiting match or create a public one.</small></div><button onClick={()=>void run("matchmake",{stake:Number(stake)})} disabled={busy||!Number.isSafeInteger(Number(stake))||Number(stake)<50||Number(stake)>50000}>Find opponent</button></div>
   <div className="vy-ttt-mode"><UserRound/><div><b>Private match</b><small>Create a room and share its invite code.</small></div><button onClick={()=>create("private")} disabled={busy||!Number.isSafeInteger(Number(stake))||Number(stake)<50||Number(stake)>50000}>Create room</button></div>
   <div className="vy-ttt-invite-friend"><div><b>Invite a friend directly</b><small>Send a private match invitation to their Inbox and notifications. They can accept to join instantly.</small></div><select value={inviteFriendId} onChange={e=>setInviteFriendId(e.target.value)}><option value="">Choose a VYBORA friend</option>{friends.map(f=><option key={f.id} value={f.id}>{f.displayName}</option>)}</select><button onClick={()=>void inviteFriend()} disabled={busy||!inviteFriendId||!Number.isSafeInteger(Number(stake))||Number(stake)<50||Number(stake)>50000}>Invite friend <ArrowRight size={15}/></button></div>
   <form className="vy-ttt-join" onSubmit={e=>{e.preventDefault();void run("join",{matchId:invite.trim()});}}><label>Join a friend's room<input value={invite} onChange={e=>setInvite(e.target.value.toUpperCase())} placeholder="Enter invite code or match ID"/></label><button disabled={busy||!invite.trim()}>Join match</button></form>
  </div>:<div className="vy-ttt-match">
   <div className="vy-ttt-matchbar"><span className={match.status==="waiting"?"waiting":"live"}>{match.status==="waiting"?"WAITING FOR PLAYER":"LIVE MATCH"}</span><span>{match.visibility==="ai"?"VS AI":match.visibility==="private"?"PRIVATE ROOM":"PUBLIC MATCH"}{match.stake>0?" · "+match.stake.toLocaleString()+" Ecoin stake":""}</span><button onClick={()=>void load(match.id)} title="Refresh"><RefreshCw size={16}/></button></div>
   {match.visibility==="private"&&match.status==="waiting"&&<div className="vy-ttt-invite"><span>Share invite code <b>{match.inviteCode||match.id}</b></span><button onClick={()=>void navigator.clipboard.writeText(match.inviteCode||match.id)}><Copy size={15}/> Copy invite code</button></div>}
   <div className="vy-ttt-players"><div className={match.turn==="X"&&match.status==="playing"?"active":""}><b className="x">X</b><span>{playerName(match.players.X)}</span><small>{match.myMark==="X"?"You play X":""}</small></div><span>VS</span><div className={match.turn==="O"&&match.status==="playing"?"active":""}><b className="o">O</b><span>{playerName(match.players.O)}</span><small>{match.myMark==="O"?"You play O":""}</small></div></div>
   {match.status==="waiting"?<div className="vy-ttt-wait"><Clock3/><b>Waiting for your opponent…</b><span>Keep this screen open. Your friend can join using the room ID.</span></div>:<><div className="vy-ttt-status">{match.isMyTurn?"Your turn":"Opponent's turn"}{match.stake>0?" · Prize pool "+match.pot.toLocaleString()+" Ecoin":""}</div><div className="vy-ttt-board">{match.board.map((cell,index)=><button key={index} className={cell==="X"?"x":cell==="O"?"o":""} disabled={busy||!!cell||!match.isMyTurn||match.status!=="playing"} onClick={()=>void run("move",{matchId:match.id,index})}>{cell||""}</button>)}</div></>}
   <button className="vy-ttt-secondary" disabled={busy} onClick={()=>void run("leave",{matchId:match.id})}>Leave match</button>
  </div>}
  {notice&&<p className="vy-ttt-notice">{notice}</p>}{error&&<p className="vy-ttt-error">{error}</p>}
 </section>;
}
