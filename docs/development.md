# Development

Expo (React Native Web) app + Cloudflare Worker + D1, all on the free tier. What the app does for players is in the [README](../README.md).

- `app/` – UI for web, iOS and Android (Expo Router, screens in `app/src/app`).
  `rules.ts` (the board) and `match.ts` (points, cube, clock) are shared with the Worker; `contract.ts` is the wire format.
- `worker/` – API (`/api/*`) and static hosting. D1 is the truth; one Durable Object per user relays live updates over a WebSocket.
- `infra/` – Terraform: creates the D1 database, then builds and deploys everything.
- [`.agents/skills/`](../.agents/skills) – how each part works and how to change it; start with [`architecture`](../.agents/skills/architecture/SKILL.md). `.claude/skills` links there.

## Deploy
This works for your own copy too. The token (Workers Scripts:Edit, D1:Edit, Account Settings:Read),
the account id and the address of the site are in `.env` in the root, which git ignores:
```
CLOUDFLARE_API_TOKEN=...
CLOUDFLARE_ACCOUNT_ID=<id>
TF_VAR_account_id=<id>
TF_VAR_origin=https://backgammon.<your subdomain>.workers.dev
```
```
set -a; . ./.env; set +a
cd infra && terraform init && terraform apply
```
The state is only on the machine that deploys (`infra/terraform.tfstate`): keep it, or Terraform creates a second database.

## Local dev
```
cd app && npm ci && npx expo export --platform web
cd ../worker && npm ci && npx wrangler d1 migrations apply DB --local -c wrangler.local.json
npx wrangler dev -c wrangler.local.json --port 8799
BASE=http://127.0.0.1:8799 npm run -s seed     # optional: people and matches in an empty database
```
On a phone or simulator: `cd app && EXPO_PUBLIC_API_URL=http://<your-ip>:8799 npx expo start`
(start wrangler with `--ip 0.0.0.0`). Store builds need `EXPO_PUBLIC_API_URL` set to the deployed URL.

## Tests
```
cd app && node --import ./test/resolve.mjs --test test/*.test.ts   # rules, match, formatting, store
cd worker && npm run test:api                                      # API, sockets, races, on a local Worker
npm run typecheck                                                  # in app/ and in worker/
```
Before every commit, [prek](https://prek.j178.dev) lints and checks types. Once per clone: `brew install prek && prek install`.

## Pictures of the fair dice
The diagrams in [fair-dice.md](fair-dice.md) are slides of `docs/fair-dice/index.html`. Change the slide there, then run `tools/slides.sh`.
