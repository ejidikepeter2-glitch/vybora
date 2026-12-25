import test from "node:test";
import assert from "node:assert/strict";
import { applyTicMove, chooseTicAiMove, comparePokerHands, evaluateFive, evaluateHoldem, ticOutcome } from "./game-engines.ts";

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
  assert.equal(chooseTicAiMove(["X","X",null,"O",null,null,null,null,null], "X", "hard", () => 0), 2);
  assert.equal(chooseTicAiMove(["O","O",null,"X",null,null,null,null,null], "X", "hard", () => 0), 2);
});

test("Tic Tac Toe AI checks turn before choosing an easy random move", () => {
  assert.throws(() => chooseTicAiMove(["X",null,null,null,null,null,null,null,null], "X", "easy"), /not the AI's turn/);
});

test("Poker evaluates all standard hand categories and wheel straight", () => {
  assert.equal(evaluateFive([c(14),c(13),c(12),c(11),c(10)]).category, 4);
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
  assert.equal(hand.category, 4);
  assert.throws(() => evaluateHoldem([c(14),c(14),c(12),c(11),c(10),c(2,"H"),c(3,"D")]), /Duplicate/);
  assert.throws(() => evaluateHoldem([c(14),c(13),c(12),c(11),c(10)]), /seven/);
});
