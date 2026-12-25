# Arcade engine checks

Run `npm run test:games` with Node.js 22 to exercise the pure game-rule primitives.

The test suite covers Tic Tac Toe win/draw detection, legal turn order, occupied-cell rejection, AI winning/blocking moves, Poker hand categories, wheel straights, kicker comparisons, seven-card best-hand selection, and duplicate-card rejection.

These tests validate rule primitives only. They do not replace end-to-end tests for multiplayer matchmaking, Firebase authorization, wallet reservations, table actions, reconnect behavior, or settlement.