---
name: local-dev
description: Run the backgammon app on this machine - web, simulator or phone, with a local Worker, database and sample data. Use when starting the app, reproducing a bug, looking at a screen, or setting up a certain board position.
---

# Running locally

Nothing here touches the live site. Local data is in `worker/.wrangler/`.

## Web

First check that the port is free: `lsof -iTCP:8799 -sTCP:LISTEN -P -n`. If not, take another one everywhere below.

```bash
cd app && npm ci && npx expo export --platform web
cd ../worker && npm ci && npx wrangler d1 migrations apply DB --local -c wrangler.local.json
npx wrangler dev -c wrangler.local.json --port 8799
```

Open http://localhost:8799. Passkeys do not work on `127.0.0.1`. Changes in `worker/` reload by themselves. Changes in `app/` need another `npx expo export --platform web`.

Always pass `-c wrangler.local.json`: after a deploy there is also a generated `wrangler.json` that names the real database.

To play against yourself, use two browser profiles. Two tabs share one account.

## Sample data

With the server running and an empty, migrated database:

```bash
cd worker && BASE=http://127.0.0.1:8799 npm run -s seed
```

The local server starts `worker/dev.ts`, which lets only this script past the request limits. It prints tokens and match codes as JSON. On the web, a token goes into local storage as `backgammon.token`; then reload.

To set up a position, replace parts of a match's state (fields as in `app/src/match.ts`):

```bash
npm run -s seed -- position <CODE> '{"dice":[6,5],"phase":"move"}'
```

Set `PERSIST_TO` if `wrangler dev` runs with `--persist-to`.

## Notifications

Put a key in `worker/.dev.vars` (ignored by git) as `VAPID_KEY='<private P-256 key as JWK, on one line>'`. Never the live one.
Use a normal Chrome: automated browsers refuse real pushes. In a new profile, switching on can take a while.

## Simulator or phone

```bash
cd worker && npx wrangler dev -c wrangler.local.json --ip 0.0.0.0 --port 8799
cd app && EXPO_PUBLIC_API_URL=http://<your-ip>:8799 npx expo start
```

`EXPO_PUBLIC_API_URL` is built into the app. Set it to the live address for builds that other people install.

Stop your own servers when finished, and only those.
