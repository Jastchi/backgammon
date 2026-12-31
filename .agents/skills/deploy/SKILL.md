---
name: deploy
description: Deploy the backgammon app to Cloudflare with Terraform, check the live site, look into the live database, or recover from deploy problems. Use for releases, Terraform changes, Cloudflare tokens, costs and production issues.
---

# Deploy

The live site is on the free plan of a Cloudflare account used only for this app.

**Deploy only when asked to.** It changes the site people are playing on. All checks in `testing` must pass first.

## What is needed

- `.env` in the root (ignored by git) with `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `TF_VAR_account_id` and `TF_VAR_origin`, the address of the live site. The address stays out of the repository. Token permissions: Workers Scripts Edit, D1 Edit, Account Settings Read. Never print or commit it.
- `infra/terraform.tfstate` (ignored by git). It is the only record that the database exists. **Without it, do not apply:** Terraform would create a second, empty database. Restore it from a backup, or import the existing database first.
- Node, npm and Terraform.

## Steps

From the root:

```bash
set -a; . ./.env; set +a
cd infra && terraform init && terraform plan
terraform apply
```

Read the plan before applying:

- `cloudflare_d1_database.db` **replaced or destroyed**: stop. That deletes every account and match.
- The same database updated in place (`file_size`, `num_tables`, `version`): harmless, and in every plan.
- `terraform_data.deploy` replaced: normal; this is the deploy itself.

Apply builds the web app, applies database migrations, then publishes the Worker. It runs when the sources listed in
`infra/main.tf` (`locals.sources`) changed; a new kind of source file must be added there or its changes are not deployed.
Uncommitted changes are deployed too, so commit first.

Packages are installed and built without the variables from `.env`, and may not run install scripts. Keep both when changing the
command. They could still read files on this machine, so `.env` holds only a token with the few permissions above.

## Secret for notifications

`VAPID_KEY` in `.env` is stored on Cloudflare once and survives deploys. Only if it is missing there:

```bash
cd worker && printf %s "$VAPID_KEY" | npx wrangler secret put VAPID_KEY -c wrangler.json
```

## Hourly reminders

`triggers` in `infra/main.tf` is published by `wrangler deploy`; it can take 15 minutes to become active. To switch it off,
set `crons = []`: leaving the key out keeps the old trigger. `TF_VAR_origin` in `.env` must be the address of the live site.

## Check afterwards

1. `curl -s -o /dev/null -w '%{http_code}\n' "$TF_VAR_origin/"` gives 200, with `.env` loaded.
2. `/api/home` gives 401 without a token.
3. Invite, join and play a move with two browser profiles. This also proves the live connection.
4. In the Cloudflare dashboard, the Worker's settings list the cron trigger `0 * * * *`, and its past events show no failures.
5. Remove the test accounts through Profile, so that their names are free again.

## When something is wrong

From `worker/`, with `.env` loaded:

```bash
npx wrangler tail -c wrangler.json                       # live errors
npx wrangler d1 execute DB --remote -c wrangler.json --command "SELECT COUNT(*) FROM users"
npx wrangler deployments list -c wrangler.json
npx wrangler rollback -c wrangler.json                   # previous Worker; does not undo migrations
```

- `wrangler.json` is written by Terraform. Do not edit it.
- Only read from the live database, unless the owner agreed to that exact change.
- TLS errors right after creating a new `workers.dev` address: the certificate takes a minute or so.
- After a rollback the Terraform state still says "deployed". Fix the code, then apply again.

## Phones

A deploy updates the website only. Installed apps need their own build, with `EXPO_PUBLIC_API_URL` set to the value of `TF_VAR_origin`.
