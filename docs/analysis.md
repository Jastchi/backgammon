# Analysis

After a game, the app goes through every decision of both players: each move, each double, each take and drop, and the doubles you missed.
Press **Analysis** when a game has ended.

<p>
  <img src="images/analysis.webp" width="300" alt="The summary: how many decisions of each player were good, and the most costly ones">
  <img src="images/analysis-decision.webp" width="300" alt="One decision: a double that was a blunder, what it cost, and why">
</p>

## How to read it

The summary counts the good decisions of each player and lists the mistakes, **most costly first**. Tap one to see it, or press **Step through** to go through all of them.

| Grade | Meaning |
|---|---|
| Best move, Good move, Right decision | Nothing better, or nothing that matters |
| Small slip | Slightly worse than the best |
| Mistake | Clearly worse |
| Blunder | A big mistake |

For each one you see:

- **What it cost,** as a part of the chance to win the match.
- **What was better.** Press **Show better** to watch it on the board.
- **Why,** in words, and what the position was about.

Cost depends on the score. A double can be right at 0–0 and a blunder one point from winning.

## A mistake or bad luck?

The analysis judges the decision, not what the dice did afterwards. You can play everything well and lose.
To see how the dice fell, look at the [dice statistics](dice-statistics.md).

## How good is it?

The engine is our own and runs on your device. No game is sent anywhere for it. A game takes about 5 seconds on a Mac, and longer on a phone.

It was measured against [GNU Backgammon](https://www.gnu.org/software/gnubg/), a strong open-source program, looking 2 rolls ahead.
None of 937 mistakes were overlooked, and 11 good plays were wrongly blamed. So it is strong, but not perfect: small differences can be wrong.

How it was taught and measured is in the [engine notes](../tools/engine/README.md).
