---
name: architecture
description: How the backgammon app fits together - parts, data flow, shared code, identity, limits and known gaps. Read first when new to this repo, when planning a feature that touches more than one part, or when asking where something belongs.
---

# Architecture

| Part | What it is | Skill |
|---|---|---|
| `app/` | Expo / React Native: web, iOS, Android from one source | `app-ui` |
| `app/src/rules.ts`, `app/src/match.ts` | The game, as pure functions; imported by app **and** Worker | `game-rules` |
| `app/src/analysis/` | Judges finished games, on the device | `analysis` |
| `app/src/contract.ts` | Wire types between app and Worker; types only | this one |
| `worker/` | API under `/api/*`, static hosting of the web build, one `Hub` per user | `worker-api` |
| `infra/` | Terraform: database, build, migrations, publish | `deploy` |

Running and testing: `local-dev`, `testing`.

## How a move travels

1. The app lays out a whole turn locally (`useTurn`) and sends it with the match `version` to `POST /api/matches/:code/act`.
2. The Worker loads the match from D1, applies the clock (`expire`), then the action (`act`), and saves only if the version is unchanged.
3. The reply holds the new `MatchView`. The same view is pushed to both players through their `Hub`.
4. The store keeps whichever version is newest, and the match screen replays the new log entries.

## Decisions to keep

- **D1 is the truth.** The socket is best effort: a missed push must be repaired by the next read (reconnect, app back in front, deadline passed). Never put a decision or the only copy of data in a `Hub`.
- **The server rolls the dice and judges every move.** The app uses the same rules only to show legal moves.
- **Time is applied when somebody looks.** No timer job settles matches. The app asks again when a deadline passes; `/api/home` also settles overdue matches.
- **One job runs by itself, every hour:** it reminds a player when an untimed match has waited 1, 3 and 7 days for them (`remind` in `worker/reminders.ts`). It changes nothing in the database.
- **No passwords or email.** A device holds a random token; the database holds only its hash. A passkey or a 16-character sign-in code brings the account to another device. Without either, a lost device is a lost account.
- **Passkeys belong to the web address.** If the address changes, every passkey stops working and people need a sign-in code to get back in.
- **The home-screen web app is the app for now,** on iPhone and Android. Native builds come later.
- **One request fills the three tabs:** `GET /api/home`.
- **Deleting an account blanks the user row** and keeps it, so opponents keep their history.

## Changing the contract

Edit `contract.ts`, then let the type checks in `app/` and `worker/` find both sides. The match state is stored as JSON in
`matches.state`, so matches already being played keep the old shape: a new field needs a fallback where it is read.
Phone builds are not replaced by a deploy, so do not remove or rename what an installed app still uses.

## Limits

Built for 10-20 people on Cloudflare's free plan.

- 100,000 D1 rows written per day. One save of a match writes 3 rows (measured), a fast single game took about 95 saves: roughly 340 games a day. An extra index on `matches` or an extra write per move lowers that directly.
- 1,000 D1 queries and 50 calls to other servers (each notification to a device is one) per request or hourly run: use batches and fixed query counts, not a query per match or friend.
- 5 million D1 rows read per day, counting every row a query scans.
- 5 cron triggers per account, each run with 10 ms of CPU time.

## Known gaps

- Passkeys work on the web only; a native build needs its link to the site first.
- No notification that time is running out in a timed match: the hourly job is too coarse for that.
- Invite links open the website, not an installed app.
- Physical phones are untested, above all passkeys inside the iPhone home-screen app.
