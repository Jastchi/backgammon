---
name: testing
description: Test and type-check the backgammon repo, and write new tests including race tests. Use before committing, after changing app/, worker/ or shared code, or when a test fails.
---

# Testing

```bash
cd app && node --import ./test/resolve.mjs --test test/*.test.ts   # rules, match, board, wording, store, analysis
cd app && npm run typecheck
cd worker && npm run test:api                                      # API, sockets, races
cd worker && npm run typecheck
```

Both folders need `npm ci` first. Changes in `rules.ts`, `match.ts` or `contract.ts` need all four, because both sides use them.

## Before every commit

`prek.toml` runs oxlint and both type checks. Once per clone: `brew install prek && prek install`. By hand: `prek run --all-files`.
It does not run the tests. Rules are in `.oxlintrc.json`; do not use `npx expo lint`, which installs a second linter.
Fix a missing hook dependency instead of silencing it.

## App tests

Plain `node:test`; no phone or browser. `resolve.mjs` finds imports without an extension and swaps native modules for `test/native.ts`.
A test that reaches a new native module needs a stand-in there. Components are not covered: look at them (see `local-dev`).

Game tests pass their own `now` and `rng`, so they always give the same result. Keep it that way.

## API tests

`test/server.mts` starts a real `wrangler dev` with an empty database of its own, on a free port from 8800 to 8809, and removes it afterwards.
Use `query` to look at what the API does not show. The last test fails if the Worker logged an error during any other.

`authenticator.mts` is a passkey made of WebCrypto. `ripen(player)` makes passkeys and code old enough that every session needs proof. `device.mts` receives and decrypts notifications, which go to the test and not to Google.
The rate limit is off, except for requests with an `x-limited` header.

## On GitHub

`.github/workflows/ci.yml` runs the hooks, all tests and the web build on every pull request.
Renovate (`renovate.json`) opens those for dependencies, except what belongs to the Expo SDK: `npx expo install --fix` moves that.

## Race tests

Every new state change needs a test in which another request gets in between. Requests sent with `slowWrites` wait before writing,
so all have read before one writes (`test/slow-writes.ts`). Send them with `Promise.all`, then check that exactly one counted and what is stored.
To act between their reading and their writing, wait with `allHaveRead`, never for a time of your own: machines differ.
Take the guard out once to see the test fail; otherwise it proves nothing.

## By hand, for changes people see

Play with two browser profiles: invite by link while signed out, join, move on both sides, reload in the middle of a turn, resign, rematch.
Create a passkey, sign out and sign in again (Chrome's developer tools have a virtual authenticator).
For timed matches, let one clock run out. Sizes to check are listed in `app-ui`.
