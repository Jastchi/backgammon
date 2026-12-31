---
name: game-rules
description: The backgammon engine - board, legal moves, dice, scoring, doubling cube, Crawford rule, clock, resigning. Use when changing or debugging anything in app/src/rules.ts or app/src/match.ts, or when a move, score, roll or time-out looks wrong.
---

# Game rules

Two files, both pure and shared by app and Worker. No imports from React, Expo or Cloudflare here.

- `app/src/rules.ts`: the board and how checkers move.
- `app/src/match.ts`: turns, cube, score, clock. Functions of `(state, now, rng)`.

## Board

- `pts[1..24]`: `+n` white checkers, `-n` black. Index 0 is unused.
- White moves 24→1 and bears off at 0. Black moves 1→24 and bears off at 25.
- `Move.from` is 25 (white) or 0 (black) when entering from the bar; `Move.to` is 0 or 25 when bearing off.
- Use `checkers(pos, c, p)` rather than signs by hand: positive is `c`'s own, negative the opponent's.
- `legalMoves` enforces "play as many dice as possible, and the larger one if only one fits". It returns the next single moves; ask again after each one.

## Phases

| `phase` | Who acts (`actor`) | Actions |
|---|---|---|
| `ready` | nobody; `awaits` says who has not confirmed | `ready` |
| `roll` | `turn` | `roll`, `double` if `canDouble` |
| `double` | `other(turn)` | `take`, `drop` |
| `move` | `turn` | `move` with the whole turn at once |
| `over` | nobody | none |

`resign` with scope `match` works in every phase before `over`; with scope `game` only while a game is running, for either player; with fair dice only for the one to act (`canResignGame`), so that it cannot cross the other's number.

- When a player cannot double, there is nothing to choose: the roll happens in the same step, and `roll` is skipped.
- A roll without a legal move is logged with `moves: []` and the turn passes on in the same step. One action can therefore add several log entries.
- Untimed matches start on joining. Timed ones start when both are `ready`; between games the next starts after `BREAK_MS`, or when both are ready. In an untimed match one `ready` starts the next game.

## Taking off for a player

`takeOff` with `on` sets `match.takingOff` for one player and one game, on either player's turn. From then on `playForThem` plays each
roll of theirs with which every die takes a checker off, in the same step as the roll; any other roll waits for them.
So one action can play several turns, and no app has to be open. It is allowed only while `canTakeOff`: all home, nothing
left to hit, no double possible. With fair dice every roll still needs a number from both phones, so there it goes on
only while both have the app open.
Such a turn is not always the best one. The app must not say so, or it would give a hint.

## Fair dice

With `settings.fair` the match waits in phase `dice` for one number from each player's hash chain (`match.fair`), and
`actor()` says whose. Dice follow from both numbers, both seals, the roll's index and the label `game.roll.attempt.die`,
so changing who goes first, the labels or `fair-roll.ts` breaks the check of old matches, and `METHOD` in `fair.ts` and
`public/fair-dice.txt`. A phone replays all events (`fair.ts`: `replay`, `verify`, `prepare`) before it shows a number;
anything the server does to a fair match must be reproducible from those events, or phones call it tampering.

A phone whose check fails may offer a draw (`offerDraw`, `acceptDraw`, `declineDraw`, once per player, `match.draw`).
These three skip the phone's checks, and `verify` passes over them. An offer lapses when its maker plays on. An accepted
draw is `phase: 'over'` with `winner: null` and no `GameResult`, so nothing may assume a finished match has a winner.

Phones also check finished matches: every
ending has to follow from the events (`sameEnd`), so a new way to end a match needs its own event (like
the appended resignation in `resignAll`), and an action sent unchecked has to be remembered (`unchecked`).

## Score

- Single 1, gammon 2, backgammon 3, times the cube.
- Dropping a double costs the cube value before the double.
- Crawford: the first game after someone reaches one point from winning has no doubling.
- No cube in a match to 1, nor for a player whose win at the present value already wins the match.
- Resigning a game costs a gammon or backgammon when it is not yet safe (`resignCost`). It compares pips only; its comment names the limit.
- Time-out and resigning the match end everything with a result of **0 points**. The score stays, so check `winner`, not the score.

## Clock

- Each decision has `perMove` free seconds, then the player's `bank` for that game runs down. The bank is refilled every game.
- `clock` is in seconds; `time.bank` and everything computed is in milliseconds.
- `deadline` includes `GRACE_MS` for slow networks.
- Call `expire` before `act`; `act` refuses a player whose time is up.

## Rules for changes

- Return a new object, or **the same reference when nothing changed**. The Worker relies on that to skip a write.
- Never read `Date.now()` or `Math.random()` here; take `now` and `rng`.
- Throw `IllegalAction` with a sentence the player can read.
- `resignAll` in `worker/match-writes.ts` repeats "resign the match" in SQL. Change both together; an API test compares them.
- `startGame` empties `log`; the Worker keeps the old one (`played_games`).
- The replay (`app/src/match-ui/playback.ts`) rebuilds the board from `log`. A new kind of entry needs a case there, in `words.ts` and in `analysis/analyse.ts`.
- Add a test in `app/test/rules.test.ts` or `match.test.ts` (see `testing`).
