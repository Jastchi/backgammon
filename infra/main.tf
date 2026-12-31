terraform {
  required_version = ">= 1.6"
  required_providers {
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.0" }
    local      = { source = "hashicorp/local", version = "~> 2.5" }
  }
}

# Auth: export CLOUDFLARE_API_TOKEN (permissions: Workers Scripts:Edit, D1:Edit).
provider "cloudflare" {}

variable "account_id" {
  type        = string
  description = "Cloudflare account id"
}

variable "name" {
  type    = string
  default = "backgammon"
}

# Not in the repository: TF_VAR_origin in .env.
variable "origin" {
  type        = string
  description = "Address of the site, such as https://backgammon.example.workers.dev"
  validation {
    condition     = can(regex("^https://[a-z0-9.-]+$", var.origin))
    error_message = "The address starts with https:// and has nothing after the host name, not even a slash."
  }
}

# The free-tier database (D1 = SQLite): holds every game and its progress.
resource "cloudflare_d1_database" "db" {
  account_id = var.account_id
  name       = var.name
}

# wrangler config with the real database id, so there is one source of truth.
resource "local_file" "wrangler" {
  filename = "${path.module}/../worker/wrangler.json"
  content = jsonencode({
    name               = var.name
    main               = "index.ts"
    compatibility_date = "2026-11-01"
    assets = {
      binding            = "ASSETS"
      directory          = "../app/dist"
      not_found_handling = "single-page-application"
      run_worker_first   = ["/api/*", "/j/*", "/add/*"]
    }
    d1_databases = [{ binding = "DB", database_name = var.name, database_id = cloudflare_d1_database.db.id, migrations_dir = "migrations" }]
    # One Hub per user keeps their live connection. The SQLite kind is the one the free plan includes.
    durable_objects = { bindings = [{ name = "HUB", class_name = "Hub" }] }
    # Slows down anyone who signs up or guesses sign-in codes in bulk.
    ratelimits = [{ name = "VISITORS", namespace_id = "1", simple = { limit = 20, period = 60 } }]
    # The address of the site. Push services get it as the contact for reminders.
    vars = { ORIGIN = var.origin }
    # Reminders. remind() in reminders.ts counts on one run per hour, on the hour.
    triggers   = { crons = ["0 * * * *"] }
    migrations = [{ tag = "v1", new_sqlite_classes = ["Hub"] }]
  })
}

locals {
  sources = concat(
    [for f in fileset("${path.module}/../app/src", "**") : "${path.module}/../app/src/${f}"],
    [for f in fileset("${path.module}/../worker/migrations", "*") : "${path.module}/../worker/migrations/${f}"],
    [for f in fileset("${path.module}/../app/assets", "**") : "${path.module}/../app/assets/${f}"],
    [for f in fileset("${path.module}/../app/public", "**") : "${path.module}/../app/public/${f}"],
    [for f in fileset("${path.module}/../worker", "*.ts") : "${path.module}/../worker/${f}"],
    [for f in ["app/app.json", "app/package-lock.json", "worker/package-lock.json"] : "${path.module}/../${f}"],
  )
}

# Builds the web app, applies DB migrations and publishes the Worker (API + static site).
# Re-runs whenever the sources change. Needs node/npm installed where terraform runs.
resource "terraform_data" "deploy" {
  triggers_replace = sha1(join("", concat([for f in local.sources : filesha1(f)], [local_file.wrangler.content])))

  provisioner "local-exec" {
    working_dir = "${path.module}/.."
    environment = { CLOUDFLARE_ACCOUNT_ID = var.account_id, ORIGIN = var.origin }
    # Installing and building run code from many packages, so they get no variable of ours (Cloudflare token, notification
    # key), and packages may not run scripts when they are installed.
    command = <<-EOT
      set -e
      clean() { env -i PATH="$PATH" HOME="$HOME" "$@"; }
      (cd app && clean npm ci --ignore-scripts && clean npx expo export --platform web)
      # The picture of a link preview needs a full address.
      page=$(sed "s|%ORIGIN%|$ORIGIN|g" app/dist/index.html) && printf '%s\n' "$page" > app/dist/index.html
      cd worker && clean npm ci --ignore-scripts
      npx wrangler d1 migrations apply DB --remote
      npx wrangler deploy
    EOT
  }
  depends_on = [local_file.wrangler]
}

output "database_id" {
  value = cloudflare_d1_database.db.id
}
