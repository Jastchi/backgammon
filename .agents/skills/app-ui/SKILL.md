---
name: app-ui
description: The Expo app - screens, store and live data, shared components, board and turn replay, design and wording. Use when building or changing a screen, component, animation, text or link in app/src, or when the display is stale or wrong.
---

# App

Read `app/AGENTS.md` first: Expo's APIs change with every SDK, so check the documentation of the installed version.

## Where things are

| Path (`app/src/`) | Holds |
|---|---|
| `app/` | Routes only. `(tabs)` = matches, friends, profile; `new`; `match/[code]`; `replay/[code]`; `analysis/[code]`; `dice/[code]`; `player/[id]` you and one other player, friend or not; `j/[code]` match invite; `add/[code]` friend invite; `welcome` |
| `store.ts` | Session, home data, matches, and what to do with each live message |
| `connection.ts` | Keeps the WebSocket open: heartbeat, trying again. Knows nothing about the app |
| `api.ts` | One function per endpoint |
| `ui/` | Basic components, imported from `../ui`: `T`, `Button`, `Screen`, `Group`, `Row`, `Field`, `StepSlider`, `Toggle`, `Choice`, `Sheet`, `Intro`, `Confirm`, `Who`, `MessageScreen`, `Retry` ... They know nothing about matches or accounts |
| `lists.tsx`, `matches.ts`, `front.tsx`, `nav.ts` | Match lists, and what goes into them; frame and forms of welcome and invite pages; the ways back |
| `board/` | Drawing and touching the board. `views.ts`: what it is told to draw. It imports nothing from `match-ui/` |
| `match-ui/` | Match screen: `Table` puts it together, `TurnActions` is what you can do now, `Stopped` what is shown between games, `MatchMenu` the menu. `Replay`: watching a game again. `Analysis`: how it was played (see `analysis`). `DiceStats`: how the dice fell, next to what is usual. `Frame`: the layout they share |
| `install.ts`, `InstallGroup.tsx` | Adding the app to the home screen |
| `account/` | Ways back into an account (`passkey.ts`, `signInCode.tsx`), the sheets of the profile, `useProof` in `proof.tsx` (asks for the passkey or the current code before these change), `leaving.ts` (tells the server later about a sign-out without a connection) |
| `fair.ts`, `fair-dice/` | Provably fair dice: the rules, pure; and this phone's part. `memory` what it keeps, `invites` new secrets, `check` the server's story, `act` sending, `watch` answering by itself, `move` to another device |
| `Banner.tsx`, `news.ts` | News from elsewhere while the app is open |
| `notifications.ts`, `NotificationSettings.tsx`, `public/sw.js` | Notifications while it is closed |
| `PresencePill.tsx` | "Online", "Last online ..." |
| `update.ts` | Loading a new version |
| `theme.ts`, `format.ts`, `match-ui/words.ts`, `match-ui/verdict.ts` | Colours and spacing; wording; wording of the analysis |
| `signal.ts`, `useServerNow.ts` | For state outside React (store, notifications, install, analysis); server time that ticks |

## Data

- Read with `useStore((s) => ...)`. The selector must return something stable: pick a value, do not build a new object or array in it.
- Hand every `MatchView` from the API to `receive`. It drops older versions and keeps the home data in step.
- Use `serverNow()` for clocks, never `Date.now()`: device clocks are wrong.
- Buttons that send something use `useAction` (one at a time, error as a sentence). Loading for a screen uses `useLoad` with a stable function.
- Wrap navigation after a request in `useIfHere`, or it moves people who have already left.
- `goBack` goes one step back, `goHome` to the list of matches. Both also work when a link opened the screen directly. A match always goes home, also with Android's back.

## Home-screen app and updates

- `public/` holds the page template, the manifest, the icons and `_headers`, which Cloudflare adds to every page.
- When the app comes back to the front, `update.ts` compares bundle names and reloads for a new version.
- A reload throws away what is not saved. Call `useHold(true)` while a screen shows such a thing; `Sheet` does it by itself, and text being typed counts too.
- On an iPhone the home-screen app has its own storage and starts signed out. On Android it shares the browser's.
- `public/sw.js` only shows notifications. It must not cache anything, or updates get stuck.
- Asking for notifications has to start right from a tap. On an iPhone they exist only in the home-screen app.

## Match screen

- `useTurn`: your own turn while you lay it out. It clears when the match moves on, but not when something else changes, as `takingOff`.
- `TakingOffSwitch`: "Keep taking off" beside your name, while `canTakeOff`. The playing itself is in `match.ts` (see `game-rules`).
- `playback.ts`: pure; turns new log entries into scenes. `usePlayback` runs them. While `playing`, show the scene and not the match, or the result is given away early.
- Call `expectOwn` before sending something already visible on your board, so it is not replayed.
- You always play ivory from the bottom; the opponent is coral. Convert points with `fromYourSide`.
- `useSizes` in `Frame.tsx` gives the board what the other parts leave. A height that changes there must be counted there.

## Fair dice on this phone

- The secret goes as soon as the match is over and has checked out (`finishWith`); the pin stays, so a changed end is still noticed. Signing out keeps the secrets of running matches unless the player asks for them to go.
- Every action is noted before it leaves, with the place in the record it was sent for (`noteSent`). It counts only there. If the Worker ever lets an action arrive later than now (`good_since`), `verify` has to allow the same.
- What the server says about who is who, or that nobody ever joined, is checked against `mine` and `used` before a secret goes.
- Event times are the server's. The phone compares how much time has passed in them since its own first action with how much has passed here (`paced`), and warns about a loss on time that came too soon. What it cannot tell from a poor connection: the other's move delivered late.

## Replay

- `gameSteps` in `playback.ts` turns a record into steps: the opening roll, one per log entry, then the result. `reel.ts` moves through them. Both are pure.
- The latest game comes from the match, earlier ones from `GET /api/matches/:code/games`. Games from before these were kept have no record; the list says "No replay".
- It is a screen on top of the match, so a turn being laid out survives. `usePlayback` waits while its screen is covered.
- The match goes on meanwhile: the record can grow, and the next game can start. The clocks shown are the live ones.

## Invite links

Links are `/j/CODE` and `/add/CODE` and must work before there is an account. `/match/CODE` sends signed-out visitors and strangers to `/j/CODE`.
An invite can be taken or withdrawn while its page is open, so it checks again every 10 seconds.

## Look and wording

- Take colours, fonts and spacing from `theme.ts`. The board is the only rich surface; the rest stays quiet.
- Use and extend the shared components instead of restyling on one screen. `Sheet` shows its own title; loading that failed is a `Retry`.
- Short, plain sentences. Say what happened and what to do next. Reuse the functions in `format.ts` and `words.ts`.
- Give controls a role and a label; announce changes with a live region. Do not carry meaning by colour alone.
- Reserve room for text that comes and goes, so that nothing jumps.
- Check a narrow phone, a short phone, large system text, a phone turned sideways, and a window at least 900 wide (in the last two, board and controls are side by side; `useSizes` decides).

## Traps already met

- `Field`: `value` is only the starting text. Feeding later values back makes iOS drop quickly typed letters.
- Modal screens on iOS need their own `SafeAreaProvider`, as in `new.tsx`.
- Browsers may refuse the clipboard; `useCopy` says so.
- The web build is one bundle (`asyncRoutes: false`); splitting it caused a blank first screen.
- Token storage differs: secure store on phones, `AsyncStorage` on the web.
