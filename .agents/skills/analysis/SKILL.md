---
name: analysis
description: The analysis after a game - how moves and doubles are judged, look-ahead, match chances, reasons and ideas in words, measuring its strength. Use when changing app/src/analysis or the Analysis screen, or when a verdict, a reason or a percentage looks wrong.
---

# Analysis

Judges every decision of both players in a finished game. It runs on the player's own device: no server, no language model, no cost.

| File (`app/src/analysis/`) | Holds |
|---|---|
| `weights.ts` | Our own neural nets, generated. Do not edit; `tools/engine/README.md` says how to make them |
| `bearoff.ts` | The end of a race, worked out exactly |
| `side.ts`, `chances.ts` | A board as the player about to roll sees it; what can come of a game and what it is worth |
| `net.ts`, `replies.ts` | Working out a net; a fast move generator |
| `engine.ts` | Judging a board with the nets, looking ahead |
| `stakes.ts` | What a game is worth at a match score; doubling, taking, dropping |
| `analyse.ts` | Goes through a record and grades each decision |
| `features.ts` | What can be seen on a board after a move, as numbers |
| `worths.ts` | What each of those is worth, learned from the engine. Generated, do not edit |
| `reasons.ts` | Why one move is better than another, in words: the features that made most of the difference |
| `plan.ts` | What a move was for; what the position is about |
| `voice.ts` | "you" or a name, and point numbers as on your board |
| `useAnalysis.ts` | Runs it when a game ends; keeps results in memory |

The screen is `match-ui/Analysis.tsx`, route `analysis/[code]`. It shares `games.tsx`, `reel.ts` and `playback.ts` with the replay.

## How a move is judged

1. The net sorts all plays. While looking ahead, a quick net first picks 4 plays a roll.
2. The first few (`CLOSE_LOOK`) are compared by looking `ROLLS_AHEAD` rolls ahead.
3. The loss against the best is graded in units of half the game's value (`LIMITS`). The screen shows it as chance to win the match.

Every position is a `Side`, seen by the player about to roll: own checkers positive, moving from 24 to 1. Use `flip` and `flipChances` to change sides.

## Rules for changes

- `replies` repeats `legalMoves` for speed. Change both together; a test compares them through whole games.
- Sentences must work for both players: use `Voice`, never "you" directly. Names stay as people write them.
- Say only what was counted on the board or by the engine. Nobody can know what a player thought, so an idea behind a bad move is "probably".
- Long work must call `breathe`, or the screen freezes.
- GNU Backgammon (GPL) was the teacher and is the measure. Never copy its code, nets or tables into the app.

## Strength

Measured against GNU Backgammon looking 2 rolls ahead (`tools/engine/exam.mts`, `mark 2 400`): 0.0009 points lost per decision,
none of 937 mistakes overlooked, 11 good plays blamed. The engine before it (wildbg's nets) lost 0.0139, overlooked 52 and blamed 97.

Doubling at match scores, 1,200 situations against the same judge: 15 doubles and 12 of 763 takes wrong by more than 0.02.
`stakes.ts` plays through both sides' next chance to double; after that it uses Janowski's model.

Reasons, 1,000 mistakes: in 95% the features on the board agree with the engine about which move is better, and 1% have none
worth naming, which the text then says. A new feature needs a line in `features.ts`, `tools/engine/reasons.mts` and `.py` run
again, and its sentence in `reasons.ts`.

A game takes about 5 seconds on a Mac; phones are slower and not measured.
