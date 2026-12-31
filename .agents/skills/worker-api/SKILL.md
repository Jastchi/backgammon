---
name: worker-api
description: The Cloudflare Worker - routes, sign-in, D1 queries, guarded writes, live pushes through Durable Objects, migrations. Use when adding or changing an API endpoint, a database table or query, live updates, or anything in worker/.
---

# Worker and database

| File | Owns |
|---|---|
| `index.ts` | Route tables `PUBLIC` and `SIGNED_IN`, error replies, `scheduled` (the hourly run) |
| `http.ts` | `Context`, `User`, `HttpError`, reading bodies, random codes, hashing |
| `limits.ts`, `visitor.ts` | How often somebody may ask; who counts as one visitor |
| `sessions.ts` | Letting requests in, opening a session, ending one or the others |
| `accounts.ts` | Sign-up, sign-in codes, deletion |
| `challenges.ts` | What a passkey has to sign, and checking the answer |
| `proof.ts` | Proof that the owner is asking: `proofIn`, `ifProven`, `needsProof` |
| `passkeys.ts` | Adding, listing and removing passkeys, signing in with one |
| `me.ts`, `home.ts` | What the app shows about the player; `/api/home` |
| `notify.ts`, `webpush.ts` | Notifications: who gets one; encryption and signature |
| `friends.ts` | Requests, links, relations |
| `match-rows.ts` | Reading matches: columns, `load`, `view`, `summary`, the lists |
| `match-writes.ts` | Guarded writes that others build on: `save`, `loadCurrent`, `closing`, `resignAll`, `announce` |
| `invites.ts` | Inviting, joining, calling off, rematches |
| `matches.ts` | Showing a match, playing an action, records of earlier games |
| `reminders.ts` | The hourly reminders |
| `hub.ts` | `Hub` Durable Object, `push`, `nudge`, `disconnect` |
| `previews.ts` | Link previews: the inviter's name in the page behind `/j/` and `/add/` |
| `names.ts` | Name rule for new accounts. `isName` in `app/src/format.ts` is looser on purpose: older names must still be found |

Files stay directly in `worker/`: `infra/main.tf` builds anew when `worker/*.ts` changes and does not look into folders. Imports run
one way, without circles.

## Adding an endpoint

1. Add a line to `PUBLIC` or `SIGNED_IN`. Paths have the form `/api/area`, `/api/area/:x` or `/api/area/:x/verb`. Everything not in `PUBLIC` needs a session.
2. Put types in `app/src/contract.ts` and the call in `app/src/api.ts`.
3. Treat the body as `unknown` and check it as `parseSettings` does.
4. Check that this user may do it. Codes in links are not permission.
5. Refuse with `HttpError(status, sentence)`. The sentence is shown to the player as it is. Anything else thrown becomes a 500 with a general text.
6. Add API tests, including two requests at once if it writes.

Status codes the app acts on: 401 ends the session, 403 and 404 on a match lead to its invite page, 409 from an action reloads the match.

## Writes are guarded

Two players act at once, so reading, deciding and then writing blindly loses moves. Every change of state names what it expects:

- Match play: `UPDATE ... WHERE code = ? AND version = ? AND status = 'active'`.
- Status changes: `... AND status = 'open'`.
- Anything that ties users together also checks `deleted_at`, inside the same statement.

Then look at `meta.changes`. Zero means somebody was faster: retry from a fresh read, accept it if the wanted result is already there, or answer 409.
Statements that belong together go into one `db.batch` (a transaction).

**Every visible change of a match raises `version`,** including a finished match gaining or losing a rematch. Apps ignore a view that is not newer.

A player's action must name the present `version`. The exception is `good_since`: switching "taking off" with nothing played
and offering a draw leave the other's laid-out move valid (`leavesTurn`), or they would be a way to keep them from moving.

Removing a friend writes the pair to `removed_friends` and closes their open challenges. `mayInvite` then refuses challenges and
rematches until they are friends again. Link opponents who never were friends can have a rematch too, until
`MAX_REMATCH_TRIES` of one player's requests to the other were called off since the last match they finished. A friend request that ends
unanswered makes its sender wait before the next, also when they took it back themselves more than once (`WAIT_MS`,
`notices`, kind `wait`); a friend link always works, so removing a friend makes a new one for whoever removes.

## Fair dice

The server has no secret and throws no die for a fair match: it stores the two seals and appends every change to
`events`, which the phones check. Never add a change to a fair match's `state` without its event. A phone's secret list
never reaches the server. `tidy` keeps only the known fields of an action, so that nobody can fill the record: a new field must be
added there, after the others. `decline`/`cancel` on an active fair match calls it off, only while the caller cannot yet have
seen a roll. Without a time limit nobody wins by waiting, however long the other phone's number is missing.
`resignAll` appends a resignation to a fair match, because phones check that every ending follows from the events.

## Records of games

`matches.state` holds the log of the latest game only, because it is written and sent with every move.
When the next game starts, `save` copies the old log to `played_games` in the same batch and on the same version.
Lists read `state` with the log cut down to empty or not empty; a rule that needs more of it has to load the match.
A draw counts for nobody in the records.

## Live updates

- `push(c, users, { type: 'match', match })` sends the new view; `nudge(c, users)` means "fetch `/api/home` again".
- Both run through `c.later` after the reply and may fail. Never await them or depend on them.
- `Hub` uses hibernating WebSockets: fields are lost in between, so per-connection data goes in `serializeAttachment` or tags. `ping` is answered by the runtime without waking it.
- The token travels as the second WebSocket subprotocol, because browsers cannot set headers there.
- Close code 4001 tells the app that its session is gone. `hangUp` closes every connection without a living session, so one that was missed goes the next time.
- Every message except `ping` wakes the Hub, which costs time awake; beyond `MAX_SAID` or for anything unknown it closes the connection.

## Reminders

- `remind` takes the active untimed matches whose `updated_at` reached one of `REMIND_AFTER_DAYS` in the hour before the run. So each wait is found once per age and nothing is stored; if a run fails, its reminders are lost.
- `updated_at` of an active match means "waiting since". `save` leaves it alone while nothing was played and the match waits for nobody new (`sameWait`): a roll, or the last number for fair dice; any other write to an active match must keep that meaning.
- The cron expression (once an hour, on the hour) and the window belong together. It is in both wrangler configs, like the bindings.
- One player gets at most `MAX_REMINDERS` per run, because all of them share the 50 messages a run can send. `notifyAll` gives everybody one message on one device before anybody gets more.
- The same hourly run deletes expired passkey challenges (`forgetChallenges`).
- A run has no request, so `c.origin` is the variable `ORIGIN`.
- By hand, on a local Worker: `curl 'http://localhost:8799/cdn-cgi/local/scheduled?time=<milliseconds>'`. `time` stands in for the hour of the run. It never runs by itself locally.

## Secrets

Tokens and sign-in codes are stored only as SHA-256 hashes. Do not log them or put them in URLs.

## Presence and notifications

- `online` means that the app is in front, not just connected: the app says `away` and `here` over the socket.
- A change of presence goes to friends and opponents who are online themselves.
- `notify` sends nothing to somebody who is looking at the app; the app shows the same news as a banner. The words are in `app/src/news.ts`.
- What can be asked, taken back and asked again passes `ask` to `notify`, so it rings once in a while and not every time (`notices`, `SILENT_MS`).
- One address per session, removed with it, and `MAX_DEVICES` per account: the newest stay. `isPushService` limits which servers the Worker calls; do not loosen it.
- Without the secret `VAPID_KEY` there are no notifications and the app offers none. With a new key the app replaces its address at the next start (`checkNotifications`).

## Passkeys and limits

- Each challenge works once: `useChallenge` deletes it while reading it. Keep that before any checking.
- The host of the request decides which passkeys count, so they work on `localhost` but not on `127.0.0.1`.
- A session alone must not decide who has the account. Adding or removing a passkey, a new sign-in code and deleting the account run through `ifProven`, which checks the session and the proof (a passkey's answer or the present code) inside the same transaction. A passkey can only be removed with itself, an older one or the code.
- No proof is asked of a session that is older than the account's passkeys and code while these are younger than `SETTLE_MS`: that is how the owner undoes what a stranger adds to an account that had neither. It also lets the session that made a new code make another when the answer got lost. `Me.needsProof` tells the app.
- Whoever has lost both the code and every passkey can go on playing where they are signed in, and change none of these.
- A new code and a removed passkey end the other sessions.
- The counter is written with `WHERE counter = <what was read>`; zero changes means a copied key or a deleted account.
- Everything that writes counts against `VISITORS`, 20 a minute per key, approximate; beyond it 429. The key is the address for a `POST` in `PUBLIC` (the /64 for IPv6, `visitor.ts`), and the player for the rest: `act` gets 20 per 10 seconds (`limits.ts`), what takes an account back (`TAKING_BACK`) counts per session, looking up codes (`looker`) and a whole IPv6 /48 have their own, reading `HEAVY` lists too, opening a socket and changes of presence have their own.
- A new account counts as four tries of a limit of its own (`SIGN_UP_COST`), so one address makes five a minute and a /48 twenty.
- Requests from another site (`sec-fetch-site`) are refused before they are counted. A signed-in player's tries at match codes count only when they miss (`limitMiss`).
- These limits slow one account down. They do not stop somebody with many accounts from using up the free plan; only a rule in front of the Worker, on a domain of our own, could.

## Database

Migrations are in `worker/migrations/`, applied in order and only once.

- Add a new numbered file; never edit one that has been applied.
- On a deploy the migration runs **before** the new Worker is live, so the old code must survive it: add first, remove in a later deploy.
- The table `games` is left over from the first version; nothing reads it.
- Bindings are configured twice: `worker/wrangler.local.json` for local use and `infra/main.tf` for the real thing (`worker/wrangler.json` is generated). Change both. A new Durable Object class also needs a new migration tag in both.
- Watch the free-plan limits in `architecture`.
