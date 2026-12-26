export type TicMark = "X" | "O";
export type TicBoard = Array<TicMark | null>;
export type TicDifficulty = "easy" | "medium" | "hard";
export type TicOutcome = TicMark | "draw" | null;

const WIN_LINES = [[0,1,2],[3,4,5],[6,7,8]] as const;
const LINES = [...WIN_LINES,[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]] as const;

export function ticOutcome(board: TicBoard): TicOutcome {
  if (board.length !== 9) throw new Error("A Tic Tac Toe board must contain nine cells.");
  for (const [a,b,c] of LINES) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  return board.every(Boolean) ? "draw" : null;
}

export function applyTicMove(board: TicBoard, mark: TicMark, index: number): TicBoard {
  if (board.length !== 9 || board.some(cell => cell !== null && cell !== "X" && cell !== "O") || !Number.isInteger(index) || index < 0 || index > 8) throw new Error("Invalid move.");
  if (ticOutcome(board)) throw new Error("This match has already finished.");
  const xCount = board.filter(cell => cell === "X").length;
  const oCount = board.filter(cell => cell === "O").length;
  if ((mark === "X" && xCount !== oCount) || (mark === "O" && xCount !== oCount + 1)) throw new Error("It is not this player's turn.");
  if (board[index] !== null) throw new Error("That square is already occupied.");
  const next = [...board];
  next[index] = mark;
  return next;
}

function minimax(board: TicBoard, turn: TicMark, ai: TicMark, depth: number): number {
  const result = ticOutcome(board);
  if (result === ai) return 10 - depth;
  if (result && result !== "draw") return depth - 10;
  if (result === "draw") return 0;
  const scores = board.map((cell, index) => {
    if (cell) return null;
    const next = [...board]; next[index] = turn;
    return minimax(next, turn === "X" ? "O" : "X", ai, depth + 1);
  }).filter((score): score is number => score !== null);
  return turn === ai ? Math.max(...scores) : Math.min(...scores);
}

export function chooseTicAiMove(board: TicBoard, ai: TicMark, difficulty: TicDifficulty, random = Math.random): number {
  if (board.length !== 9 || board.some(cell => cell !== null && cell !== "X" && cell !== "O") || ticOutcome(board)) throw new Error("No legal AI move is available.");
  if (difficulty !== "easy" && difficulty !== "medium" && difficulty !== "hard") throw new Error("Unknown AI difficulty.");
  const turn = board.filter(Boolean).length % 2 === 0 ? "X" : "O";
  if (turn !== ai) throw new Error("It is not the AI's turn.");
  const legal = board.map((cell,index)=>cell===null?index:-1).filter(index=>index>=0);
  if (difficulty === "easy" && random() < 0.65) return legal[Math.floor(random()*legal.length)];
  if (difficulty === "medium" && random() < 0.25) return legal[Math.floor(random()*legal.length)];
  let best = -Infinity, choices:number[] = [];
  for (const index of legal) {
    const next=[...board]; next[index]=ai;
    const score=minimax(next,ai==="X"?"O":"X",ai,1);
    if(score>best){best=score;choices=[index];}else if(score===best)choices.push(index);
  }
  return choices[Math.floor(random()*choices.length)];
}

export type PokerCard = { rank:number; suit:"S"|"H"|"D"|"C" };
export type PokerHand = { category:number; name:string; tiebreak:number[] };
const HAND_NAMES = ["High card","One pair","Two pair","Three of a kind","Straight","Flush","Full house","Four of a kind","Straight flush","Royal flush"];

function straightHigh(ranks:number[]):number {
  const unique=[...new Set(ranks)].sort((a,b)=>b-a);
  if(unique.includes(14)) unique.push(1);
  for(let i=0;i<=unique.length-5;i++) if(unique[i]-unique[i+4]===4) return unique[i];
  return 0;
}
function combinations<T>(items:T[], size:number, start=0, picked:T[]=[]):T[][] {
  if(picked.length===size)return [picked];
  const out:T[][]=[];
  for(let i=start;i<=items.length-(size-picked.length);i++)out.push(...combinations(items,size,i+1,[...picked,items[i]]));
  return out;
}
function compareVector(a:number[],b:number[]):number {
  for(let i=0;i<Math.max(a.length,b.length);i++){const diff=(a[i]||0)-(b[i]||0);if(diff)return diff;}
  return 0;
}
export function evaluateFive(cards:PokerCard[]):PokerHand {
  if(cards.length!==5||cards.some(c=>!Number.isInteger(c.rank)||c.rank<2||c.rank>14||!["S","H","D","C"].includes(c.suit)))throw new Error("A poker hand requires five valid cards.");
  if(new Set(cards.map(c=>c.rank+c.suit)).size!==5)throw new Error("Duplicate cards are not allowed.");
  const ranks=cards.map(c=>c.rank).sort((a,b)=>b-a);
  const counts=new Map<number,number>();ranks.forEach(r=>counts.set(r,(counts.get(r)||0)+1));
  const groups=[...counts.entries()].sort((a,b)=>b[1]-a[1]||b[0]-a[0]);
  const flush=cards.every(c=>c.suit===cards[0].suit),straight=straightHigh(ranks);
  let category=0,tiebreak:number[]=ranks;
  if(flush&&straight===14){category=9;tiebreak=[14];}
  else if(flush&&straight){category=8;tiebreak=[straight];}
  else if(groups[0][1]===4){category=7;tiebreak=[groups[0][0],groups[1][0]];}
  else if(groups[0][1]===3&&groups[1][1]===2){category=6;tiebreak=[groups[0][0],groups[1][0]];}
  else if(flush){category=5;tiebreak=ranks;}
  else if(straight){category=4;tiebreak=[straight];}
  else if(groups[0][1]===3){category=3;tiebreak=[groups[0][0],...groups.slice(1).map(g=>g[0]).sort((a,b)=>b-a)];}
  else if(groups[0][1]===2&&groups[1][1]===2){category=2;tiebreak=[Math.max(groups[0][0],groups[1][0]),Math.min(groups[0][0],groups[1][0]),groups[2][0]];}
  else if(groups[0][1]===2){category=1;tiebreak=[groups[0][0],...groups.slice(1).map(g=>g[0]).sort((a,b)=>b-a)];}
  return {category,name:HAND_NAMES[category],tiebreak};
}
export function evaluateHoldem(cards:PokerCard[]):PokerHand {
  if(cards.length!==7)throw new Error("Texas Hold'em showdown requires two private cards and five community cards.");
  if(new Set(cards.map(c=>c.rank+c.suit)).size!==7)throw new Error("Duplicate cards are not allowed.");
  return combinations(cards,5).map(evaluateFive).sort((a,b)=>b.category-a.category||compareVector(b.tiebreak,a.tiebreak))[0];
}
export function comparePokerHands(a:PokerHand,b:PokerHand):number {
  return a.category-b.category||compareVector(a.tiebreak,b.tiebreak);
}


export type PokerAction = "check" | "call" | "bet" | "raise" | "fold" | "all-in";
export type PokerSeat = {
  uid: string;
  stack: number;
  committed: number;
  folded: boolean;
  allIn: boolean;
  acted: boolean;
  totalCommitted?: number;
};
export type PokerBettingState = {
  seats: PokerSeat[];
  turn: number;
  currentBet: number;
  minRaise: number;
  pot: number;
  street: "preflop" | "flop" | "turn" | "river" | "showdown";
};
export type PokerActionResult = { state: PokerBettingState; roundComplete: boolean };

function validChipAmount(value:number):boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/** Apply one authenticated seat's action to a server-owned betting state. Amounts are total street contributions for bet/raise. */
export function applyPokerAction(state:PokerBettingState, uid:string, action:PokerAction, amount=0):PokerActionResult {
  if (!state || !Array.isArray(state.seats) || state.seats.length < 2 || state.seats.length > 9) throw new Error("A table must contain two to nine seats.");
  if (!Number.isInteger(state.turn) || state.turn < 0 || state.turn >= state.seats.length) throw new Error("Invalid action turn.");
  if (state.street === "showdown") throw new Error("The hand is already at showdown.");
  if (!validChipAmount(state.currentBet) || !validChipAmount(state.minRaise) || !validChipAmount(state.pot)) throw new Error("Invalid betting state.");
  const seats=state.seats.map(s=>({...s}));
  const actor=seats[state.turn];
  if (actor.uid !== uid) throw new Error("It is not your turn.");
  if (actor.folded || actor.allIn || actor.stack <= 0) throw new Error("This player cannot act.");
  if (!validChipAmount(amount)) throw new Error("Invalid chip amount.");
  const owed=Math.max(0,state.currentBet-actor.committed);
  if (action==="fold") { actor.folded=true; actor.acted=true; }
  else if (action==="check") {
    if (owed!==0) throw new Error("You cannot check while facing a bet.");
    actor.acted=true;
  } else if (action==="call") {
    if (owed===0) throw new Error("There is no bet to call.");
    const paid=Math.min(owed,actor.stack); actor.stack-=paid; actor.committed+=paid; actor.acted=true;
    if(actor.stack===0)actor.allIn=true;
  } else if (action==="bet" || action==="raise") {
    if (amount<=state.currentBet || amount<=actor.committed) throw new Error("Bet or raise must exceed the current bet.");
    if (state.currentBet===0 && action!=="bet") throw new Error("Use bet when no bet has been made.");
    if (state.currentBet===0 && amount<state.minRaise && amount-actor.committed!==actor.stack) throw new Error("Bet is below the minimum bet.");
    if (state.currentBet>0 && action!=="raise") throw new Error("Use raise when facing an existing bet.");
    const increase=amount-state.currentBet;
    if (state.currentBet>0 && increase<state.minRaise && amount-actor.committed!==actor.stack) throw new Error("Raise is below the minimum raise.");
    const payment=amount-actor.committed;
    if(payment>actor.stack)throw new Error("Bet exceeds the player's remaining stack.");
    actor.stack-=payment;actor.committed=amount;actor.acted=true;if(actor.stack===0)actor.allIn=true;
    for(let i=0;i<seats.length;i++)if(i!==state.turn&&!seats[i].folded&&!seats[i].allIn)seats[i].acted=false;
  } else if(action==="all-in") {
    if(actor.stack<=0)throw new Error("No chips remain.");
    const total=actor.committed+actor.stack,wasRaise=total>state.currentBet;
    actor.committed=total;actor.stack=0;actor.allIn=true;actor.acted=true;
    if(wasRaise)for(let i=0;i<seats.length;i++)if(i!==state.turn&&!seats[i].folded&&!seats[i].allIn)seats[i].acted=false;
  } else throw new Error("Unknown poker action.");
  const paid=actor.committed-state.seats[state.turn].committed;
  actor.totalCommitted=Number(state.seats[state.turn].totalCommitted||0)+paid;
  const pot=state.pot+paid;
  const currentBet=Math.max(state.currentBet,actor.committed);
  const raiseSize=currentBet-state.currentBet;
  const minRaise=raiseSize>0?Math.max(state.minRaise,raiseSize):state.minRaise;
  const live=seats.filter(s=>!s.folded);
  if(live.length===1)return{state:{...state,seats,pot,currentBet,minRaise,street:"showdown"},roundComplete:true};
  let next=-1;
  for(let step=1;step<=seats.length;step++){
    const index=(state.turn+step)%seats.length,seat=seats[index];
    if(!seat.folded&&!seat.allIn&&(!seat.acted||seat.committed<currentBet)){next=index;break;}
  }
  const roundComplete=next===-1;
  return{state:{...state,seats,pot,currentBet,minRaise,turn:roundComplete?state.turn:next,street:state.street},roundComplete};
}


export type PokerShowdownSeat = PokerSeat & { holeCards: PokerCard[] };
export type PokerShowdownResult = {
  payouts: Record<string,number>;
  totalPot: number;
  hands: Record<string,PokerHand>;
  pots: Array<{amount:number;eligible:string[];winners:string[]}>;
};

/** Resolve main and side pots from total hand contributions. Folded contributions remain in the pot. */
export function resolvePokerShowdown(seats:PokerShowdownSeat[],communityCards:PokerCard[]):PokerShowdownResult {
  if(!Array.isArray(seats)||seats.length<2||seats.length>9)throw new Error("A showdown requires two to nine seats.");
  if(communityCards.length!==5)throw new Error("A showdown requires five community cards.");
  const allCards=[...communityCards,...seats.flatMap(s=>s.holeCards||[])];
  if(new Set(allCards.map(c=>c.rank+c.suit)).size!==allCards.length)throw new Error("Duplicate cards are not allowed.");
  const hands:Record<string,PokerHand>={};
  for(const seat of seats){
    if(!seat.uid||!Array.isArray(seat.holeCards)||seat.holeCards.length!==2)throw new Error("Every player must have two private cards.");
    if(!seat.folded)hands[seat.uid]=evaluateHoldem([...seat.holeCards,...communityCards]);
    if(!Number.isSafeInteger(Number(seat.totalCommitted||0))||Number(seat.totalCommitted||0)<0)throw new Error("Invalid total contribution.");
  }
  const levels=[...new Set(seats.map(s=>Number(s.totalCommitted||0)).filter(v=>v>0))].sort((a,b)=>a-b);
  const payouts:Record<string,number>={},pots:PokerShowdownResult["pots"]=[];
  let previous=0,totalPot=0;
  for(const level of levels){
    const contributors=seats.filter(s=>Number(s.totalCommitted||0)>=level);
    const amount=(level-previous)*contributors.length;previous=level;
    if(amount<=0)continue;
    totalPot+=amount;
    let eligible=contributors.filter(s=>!s.folded);
    if(!eligible.length)eligible=seats.filter(s=>!s.folded);
    if(!eligible.length)throw new Error("A showdown must have at least one active player.");
    let best=hands[eligible[0].uid];
    for(const seat of eligible.slice(1))if(comparePokerHands(hands[seat.uid],best)>0)best=hands[seat.uid];
    const winners=eligible.filter(s=>comparePokerHands(hands[s.uid],best)===0).map(s=>s.uid).sort();
    const share=Math.floor(amount/winners.length),remainder=amount%winners.length;
    winners.forEach((uid,index)=>payouts[uid]=(payouts[uid]||0)+share+(index<remainder?1:0));
    pots.push({amount,eligible:eligible.map(s=>s.uid),winners});
  }
  return{payouts,totalPot,hands,pots};
}


export type TicStakeSettlement={pot:number;payouts:Record<string,number>};
export function isValidTicTacToeStake(value:number):boolean {
  return Number.isSafeInteger(value)&&value>=50&&value<=50000;
}
export function settleTicTacToeStake(stake:number,players:string[],winnerUid:string|null,draw=false):TicStakeSettlement {
  if(!isValidTicTacToeStake(stake))throw new Error("Tic Tac Toe stakes must be 50–50,000 whole Ecoin per player.");
  if(players.length!==2||new Set(players).size!==2||players.some(uid=>!uid||uid==="__VYBORA_AI__"))throw new Error("A staked Tic Tac Toe match requires two human players.");
  const pot=stake*2,payouts:Record<string,number>={};
  if(draw){players.forEach(uid=>payouts[uid]=stake);return{pot,payouts};}
  if(!winnerUid||!players.includes(winnerUid))throw new Error("The Tic Tac Toe winner is invalid.");
  payouts[winnerUid]=pot;
  return{pot,payouts};
}
