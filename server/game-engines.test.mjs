import test from "node:test";
import assert from "node:assert/strict";
import { applyTicMove, chooseTicAiMove, comparePokerHands, evaluateFive, evaluateHoldem, ticOutcome, isValidTicTacToeStake, settleTicTacToeStake } from "./game-engines.ts";

const c = (rank, suit = "S") => ({ rank, suit });

test("Tic Tac Toe detects wins in rows, columns and diagonals", () => {
  assert.equal(ticOutcome(["X","X","X","O",null,"O",null,null,null]), "X");
  assert.equal(ticOutcome(["O","X",null,"O","X",null,"O",null,null]), "O");
  assert.equal(ticOutcome(["X",null,"O",null,"X","O",null,null,"X"]), "X");
});

test("Tic Tac Toe detects a draw and rejects moves after game end", () => {
  const board = ["X","O","X","X","O","O","O","X","X"];
  assert.equal(ticOutcome(board), "draw");
  assert.throws(() => applyTicMove(board, "O", 8), /finished/);
});

test("Tic Tac Toe rejects occupied cells, invalid indexes and out-of-turn marks", () => {
  assert.throws(() => applyTicMove(["X",null,null,null,null,null,null,null,null], "X", 1), /turn/);
  assert.throws(() => applyTicMove(["X",null,null,null,null,null,null,null,null], "O", 0), /occupied/);
  assert.throws(() => applyTicMove(Array(9).fill(null), "X", 9), /Invalid/);
});

test("Tic Tac Toe AI takes a winning move and blocks an immediate loss", () => {
  assert.equal(chooseTicAiMove(["X","X",null,"O","O",null,null,null,null], "X", "hard", () => 0), 2);
  assert.equal(chooseTicAiMove(["O","O",null,"X","X",null,"X",null,null], "O", "hard", () => 0), 2);
});

test("Tic Tac Toe AI checks turn before choosing an easy random move", () => {
  assert.throws(() => chooseTicAiMove(["X",null,null,null,null,null,null,null,null], "X", "easy"), /not the AI's turn/);
});

test("Poker evaluates all standard hand categories and wheel straight", () => {
  assert.equal(evaluateFive([c(14,"S"),c(13,"H"),c(12,"D"),c(11,"C"),c(10,"S")]).category, 4);
  assert.equal(evaluateFive([c(14),c(2),c(3),c(4),c(5)]).tiebreak[0], 5);
  assert.equal(evaluateFive([c(10),c(11),c(12),c(13),c(14)].map(x=>({...x,suit:"H"}))).category, 9);
  assert.equal(evaluateFive([c(9),c(9,"H"),c(9,"D"),c(9,"C"),c(2)]).category, 7);
  assert.equal(evaluateFive([c(8),c(8,"H"),c(8,"D"),c(2),c(2,"H")]).category, 6);
});

test("Poker compares kickers and split-pot equal hands correctly", () => {
  const pairA = evaluateFive([c(14),c(14,"H"),c(13),c(9),c(2)]);
  const pairB = evaluateFive([c(14),c(14,"D"),c(12),c(9,"H"),c(2,"D")]);
  assert.ok(comparePokerHands(pairA, pairB) > 0);
  assert.equal(comparePokerHands(pairA, {...pairA}), 0);
});

test("Texas Hold'em selects the best five of seven and rejects duplicate cards", () => {
  const hand = evaluateHoldem([c(14),c(13),c(12),c(11),c(10),c(2,"H"),c(3,"D")]);
  assert.equal(hand.category, 9);
  assert.throws(() => evaluateHoldem([c(14),c(14),c(12),c(11),c(10),c(2,"H"),c(3,"D")]), /Duplicate/);
  assert.throws(() => evaluateHoldem([c(14),c(13),c(12),c(11),c(10)]), /five community/);
});


import { applyPokerAction, resolvePokerShowdown } from "./game-engines.ts";

const bettingState = () => ({
  seats: [
    { uid: "p1", stack: 1000, committed: 0, folded: false, allIn: false, acted: false },
    { uid: "p2", stack: 1000, committed: 0, folded: false, allIn: false, acted: false },
    { uid: "p3", stack: 1000, committed: 0, folded: false, allIn: false, acted: false }
  ],
  turn: 0, currentBet: 0, minRaise: 50, pot: 0, street: "preflop"
});

test("Poker betting validates turn order and check/call requirements", () => {
  const state=bettingState();
  assert.throws(()=>applyPokerAction(state,"p2","check"),/not your turn/);
  assert.throws(()=>applyPokerAction(state,"p1","call"),/no bet/);
  assert.equal(applyPokerAction(state,"p1","check",0).roundComplete,false);
});

test("Poker bet, call and fold update pot and round state", () => {
  const first=applyPokerAction(bettingState(),"p1","bet",100);
  assert.equal(first.state.pot,100);
  assert.equal(first.state.currentBet,100);
  assert.equal(first.state.turn,1);
  const second=applyPokerAction(first.state,"p2","call");
  assert.equal(second.state.pot,200);
  assert.equal(second.state.turn,2);
  const third=applyPokerAction(second.state,"p3","fold");
  assert.equal(third.state.seats[2].folded,true);
  assert.equal(third.roundComplete,true);
  assert.equal(third.state.street,"preflop");
});

test("Poker rejects undersized opening bets, raises and spending beyond stack", () => {
  assert.throws(()=>applyPokerAction(bettingState(),"p1","bet",10),/minimum bet/);
  let state=applyPokerAction(bettingState(),"p1","bet",100).state;
  assert.throws(()=>applyPokerAction(state,"p2","raise",125),/minimum raise/);
  assert.throws(()=>applyPokerAction(state,"p2","raise",1200),/exceeds/);
});

test("Poker all-in is capped to the actor's stack and can finish the betting round", () => {
  const state=bettingState();
  state.seats[0].stack=75;
  const result=applyPokerAction(state,"p1","all-in");
  assert.equal(result.state.seats[0].committed,75);
  assert.equal(result.state.seats[0].stack,0);
  assert.equal(result.state.pot,75);
  assert.equal(result.state.currentBet,75);
  assert.equal(result.state.turn,1);
});


test("Poker completes a betting street only after every live player has acted", () => {
  const first=applyPokerAction(bettingState(),"p1","check");
  assert.equal(first.roundComplete,false);
  assert.equal(first.state.turn,1);
  const second=applyPokerAction(first.state,"p2","check");
  assert.equal(second.roundComplete,false);
  assert.equal(second.state.turn,2);
  const third=applyPokerAction(second.state,"p3","check");
  assert.equal(third.roundComplete,true);
  assert.equal(third.state.street,"preflop");
});


test("Poker showdown awards main and side pots to the correct eligible hands", () => {
  const community=[c(2,"D"),c(3,"C"),c(4,"S"),c(8,"H"),c(9,"D")];
  const result=resolvePokerShowdown([
    {uid:"short",stack:0,committed:0,totalCommitted:100,folded:false,allIn:true,acted:true,holeCards:[c(14,"S"),c(14,"H")]},
    {uid:"middle",stack:0,committed:0,totalCommitted:200,folded:false,allIn:true,acted:true,holeCards:[c(13,"S"),c(13,"H")]},
    {uid:"deep",stack:0,committed:0,totalCommitted:200,folded:false,allIn:false,acted:true,holeCards:[c(12,"S"),c(12,"H")]}
  ],community);
  assert.equal(result.totalPot,500);
  assert.deepEqual(result.payouts,{short:300,middle:200});
  assert.deepEqual(result.pots.map(p=>p.amount),[300,200]);
});


test("Tic Tac Toe accepts only whole-number Ecoin stakes from 50 to 50,000", () => {
  assert.equal(isValidTicTacToeStake(50), true);
  assert.equal(isValidTicTacToeStake(50000), true);
  assert.equal(isValidTicTacToeStake(49), false);
  assert.equal(isValidTicTacToeStake(50001), false);
  assert.equal(isValidTicTacToeStake(50.5), false);
});

test("Tic Tac Toe winner receives the two-player pool and a draw refunds both stakes", () => {
  assert.deepEqual(settleTicTacToeStake(500, ["alice","bob"], "alice"), {pot:1000,payouts:{alice:1000}});
  assert.deepEqual(settleTicTacToeStake(50, ["alice","bob"], null, true), {pot:100,payouts:{alice:50,bob:50}});
  assert.throws(()=>settleTicTacToeStake(50001,["alice","bob"],"alice"),/50–50,000/);
});
