# How the fair dice work

Step by step. In the examples, you play against Anna.

## Whoever makes the dice can choose them

In a normal online game, the server throws the dice. You must believe it. **Provably fair dice** have three goals:

| Goal 1 | Goal 2 | Goal 3 |
|---|---|---|
| No one can **choose** a roll. Not the server, not you, not your opponent. | No one can **change** a roll after they see it. | You can **check** each roll later, without the app. |

Fair does not mean balanced. A fair die can give you no doubles for a whole evening. The [dice statistics](dice-statistics.md) show what is usual.

## From one number to two dice

<img src="images/fair-steps.webp" width="100%" alt="The five steps. 1: your phone picks a secret number, no. 4095, and scrambles it again and again to make no. 4094 down to no. 0. 2: one more scramble gives the seal. 3: for a roll, each phone shows its next number. 4: both numbers together give two dice. 5: each new number, scrambled, must give the previous one.">

To scramble means to use [SHA-256](https://en.wikipedia.org/wiki/SHA-2): the same text always gives the same result, and no one can work back from the result to the text.

## Two numbers become two dice

<img src="images/fair-dice.webp" width="100%" alt="For each die, the phone writes one line of text with six parts: your seal, Anna's seal, the roll number, which die, your number and Anna's number. It scrambles the line. The first two characters as a number, divided by 6, leave a remainder. The remainder plus 1 is the die.">

If the first two characters give 252 or more, the phone skips them and takes the next two. So every face is equally likely.

## Your phone checks Anna's number

<img src="images/fair-check.webp" width="100%" alt="Anna's no. 0, scrambled, must give her seal. Her no. 1, scrambled, must give her no. 0. A changed number gives something else, and your phone raises the alarm.">

## You can check a match yourself

1. Write down the check code at the start.
2. After the game, open **Dice statistics** in the menu of the match and press **Copy for AI**.
3. Give the text to an AI agent, or to a program that you write. It contains the method, both seals and all numbers.
4. It calculates every roll again and reports each difference.
5. Compare the check code, and the rolls that you saw on the board.

Point 5 is important: the text comes from the app. Your notes and your memory do not.

The [method](../app/public/fair-dice.txt) is public. Any person with SHA-256 can write the check in a few lines.

## What you must still trust

- SHA-256 is one-way and behaves like a random function.
- The app on both phones is the published one.
- Your list stays secret.
- You compare the check code outside the app.
- The server keeps the clock, so a loss on time still depends on it.

You do **not** need to trust the server or your opponent for the value of a die.

## Play with fair dice

<img src="images/check-code.webp" width="300" align="right" alt="The app asks you to compare the check code with your opponent">

1. Switch on **Provably fair dice** when you start a match.
2. Compare the check code with your opponent, for example by phone. If the codes differ, do not play on.
3. Play. Your phone checks every roll. If something does not add up, it tells you not to continue the match.

Good to know:

- You both need to have the app open for every roll.
- Your secret stays on your device. To play on elsewhere, choose **Continue on another device** in the menu of the match.
- **Type my own secret** lets you choose the secret. Type something random. The app adds the date and time, so each match gets a new list.
- **How the dice work** in the app shows the same steps with fresh numbers.

<br clear="right">

---

This page is also a [presentation](fair-dice/index.html). To show it, download the file and open it in a browser.
