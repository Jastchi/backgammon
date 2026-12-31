# Backgammon

Play backgammon with your friends, one move at a time over days or live against the clock.
In the browser, on phone and computer. No email address, no password, no ads.

<p>
  <img src="docs/images/home.webp" width="32%" alt="The start screen: a board where it is your move, and a challenge from a friend">
  <img src="docs/images/match.webp" width="32%" alt="A match to 7 on a phone, with a roll of 6 and 1 to play">
  <img src="docs/images/analysis-decision.webp" width="32%" alt="The analysis calls a double a blunder and explains why">
</p>

## What it does

- **Play at your own pace.** Leave a match for days, or set a time limit. A notification tells you when it's your turn.
- **Real match play.** Single games or matches up to 11 points, with the doubling cube, gammons and the Crawford rule.
- **[Provably fair dice](docs/fair-dice.md).** Both phones make every roll together. Nobody can choose it, not even the server, and you can check it yourself.
- **[Dice statistics](docs/dice-statistics.md).** See how the dice really fell, next to what fair dice usually do.
- **[Analysis](docs/analysis.md).** After a game, see your mistakes, what they cost and what was better, in plain words.
- **Replay.** Watch any finished game again, turn by turn.

<img src="docs/images/board-wide.webp" width="100%" alt="The same match in a wide window, with the board on the left and the players on the right">

## Start playing

There is no public server to join: [host your own](docs/development.md#deploy), which fits into Cloudflare's free plan, and send your friends the address.

1. Open the app, choose a name and press **Start playing**.
2. Press **Play**. Pick a friend, or **By link** to invite anyone.
3. Choose the length, a time limit and the dice, then send the challenge.

Before you play a lot, open **Profile** and set up a passkey or a sign-in code. There is no email address to recover your account with:
without one of the two, losing your device means losing your account.

The [guide](docs/guide.md) covers the rest: friends, time limits, doubling, the home screen and notifications.

## Documentation

| For players | |
|---|---|
| [Guide](docs/guide.md) | Playing, friends, time limits, your account |
| [Provably fair dice](docs/fair-dice.md) | How the dice are made, and how to check them |
| [Dice statistics](docs/dice-statistics.md) | What the numbers mean, and what is only chance |
| [Analysis](docs/analysis.md) | How your moves are judged |

| For developers | |
|---|---|
| [Development](docs/development.md) | Structure, running it locally, tests, deploying your own |
| [Engine](tools/engine/README.md) | How the analysis engine was taught and measured |

## Licence
Copyright (C) 2026 Jastchi. [AGPL-3.0-only](LICENSE): use, change and share it, but whoever runs a changed version for
others must offer them its source.

Not covered by that: what is left of the Expo project template ([MIT](app/LICENSE-expo-template)) and the font
[Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) (SIL Open Font License 1.1).

The analysis engine is our own, taught and measured with [GNU Backgammon](https://www.gnu.org/software/gnubg/) (GPL-3.0).
None of its code, nets or tables are in this repository; [tools/engine](tools/engine/README.md) says how it was used.

This is a hobby project without support: issues and pull requests may stay unanswered.
