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
