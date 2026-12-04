# Deploying the AI API Directory on a VPS

This guide takes a fresh Linux VPS with a domain name to a running, HTTPS-enabled
installation, then covers updates, backups and rollback. It assumes you can copy
and paste shell commands and edit a text file; no Docker knowledge is required.

Both production stacks pull their public app and migration images anonymously from GHCR. GitHub Actions builds and verifies the pair for every pull request and publishes successful `main` commits. The Caddy stack is defined by three files at the repository root and the Caddy config in this directory:

| File | Purpose |
| --- | --- |
| `Dockerfile` | Builds the Next.js standalone server image and a one-shot migration image. |
| `compose.yaml` | Runs Postgres, migrations, the app and Caddy together. |
| `deploy/Caddyfile` | Reverse proxy that obtains and renews the HTTPS certificate. |
| `deploy/compose.vps-1panel.yaml` | Alternative stack where 1Panel's OpenResty owns 80/443 and the app pulls the published images. |
| `deploy/env.production.example` | Template for the production `.env` file. |

Most of this guide describes the Caddy stack. If the VPS already runs 1Panel,
skip to [Deploying behind 1Panel (OpenResty)](#deploying-behind-1panel-openresty).

## What runs

| Service | Image | Role |
| --- | --- | --- |
| `caddy` | `caddy:2-alpine` | Terminates HTTPS on ports 80/443 and proxies to the app. |
| `app` | `ghcr.io/qixing-jk/ai-api-directory:<tag>` | Next.js production server on the internal network only. |
| `migrate` | `ghcr.io/qixing-jk/ai-api-directory-migrate:<tag>` | Runs `pnpm db:migrate` once, then exits. |
| `postgres` | `postgres:17-alpine` | Database. Not reachable from the internet. |

Data lives in Docker named volumes: `postgres-data` (database), `caddy-data`
and `caddy-config` (TLS certificates). `docker compose down` keeps them;
`docker compose down -v` deletes them.

## Before you start

- A VPS with Ubuntu 22.04/24.04 (or similar), **2 GB RAM** and ~10 GB free disk.
  The Next.js build is the memory peak. On a 1 GB VPS, add swap first.
- A domain whose **A record** (and AAAA record, if you use IPv6) points at the
  VPS public IP.
- Ports **80** and **443** open in the VPS firewall (and any cloud firewall).
- Docker Engine with the Compose plugin. To install on Ubuntu/Debian:

  ```bash
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
  # Log out and back in so the group change applies, then:
  docker compose version
  ```

- Access to the repository (URL below is a placeholder).

The default GHCR images are public and can be pulled without logging in.
Only if you change the package visibility to private, log in on the VPS with
a GitHub token that has `read:packages` scope and access to those packages.

```bash
echo '<github-token-with-read-packages>' | docker login ghcr.io -u <github-username> --password-stdin
```

## First deploy

### 1. Get the code

```bash
git clone <repository-url> ai-api-directory
cd ai-api-directory
git checkout <deploy-branch-or-commit>
git rev-parse HEAD   # record this; it is your rollback point
```

### 2. Create the environment file

```bash
cp deploy/env.production.example .env
openssl rand -hex 24   # use as POSTGRES_PASSWORD
openssl rand -hex 32   # use as ADMIN_REVIEW_TOKEN
nano .env
```

Fill in at least:

- `SITE_URL` — the public HTTPS URL, for example `https://directory.example.com`.
- `SITE_DOMAIN` — the same host **without** `https://`, for example
  `directory.example.com`.
- `POSTGRES_PASSWORD` — the generated hex password. Use URL-safe characters
  only; the database URL is assembled from this value.
- `ADMIN_REVIEW_TOKEN` — the generated hex token. Leave it empty to disable
  admin access entirely.

Keep `DIRECTORY_FEATURE_FLAGS` / `DIRECTORY_KILL_SWITCH` as provided to ship
with every optional capability off.

`.env` is git-ignored and is never copied into the image. Do not commit it.

### 3. Pull the verified image pair

```bash
docker compose pull app migrate jobs
```

Use `APP_TAG=sha-<full-commit-SHA>` from the repository commit you are deploying. GitHub Actions publishes both images for every successful push to `main`; pull requests build and run the Docker verification without publishing. The shorter `main` tag tracks the most recent successful `main` build.

### 4. Start everything

```bash
docker compose up -d
```

Compose starts Postgres, waits for it to be healthy, runs the `migrate` service
to completion, then starts the app, jobs worker, and Caddy. Caddy requests the certificate
on first start; that can take up to a minute after DNS and ports are correct.

### 5. Check it worked

```bash
docker compose ps
docker compose logs migrate      # the migration run must exit 0
docker compose logs -f caddy     # Ctrl-C once "certificate obtained" appears
```

Then, replacing the domain:

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://directory.example.com/en
curl -fsS https://directory.example.com/api/directory | head -c 200
curl -fsS https://directory.example.com/api/directory/flags
curl -fsS https://directory.example.com/api/admin/status
```

Expected: `200`, a JSON directory payload, a JSON flag set, and
`{"configured":true}` when `ADMIN_REVIEW_TOKEN` is set. If `curl` fails, see
[Troubleshooting](#troubleshooting).

The app container also has its own healthcheck:

```bash
docker compose ps app   # STATUS should say (healthy)
```

## Deploying behind 1Panel (OpenResty)

Use this variant when the VPS already runs 1Panel and its OpenResty instance owns ports 80 and 443. 1Panel terminates HTTPS and proxies to the app, so Caddy is not started and the app listens on the VPS loopback only. Both this stack and the Caddy stack pull the same GHCR image pair published by GitHub Actions.

The section is self-contained; the Caddy-specific steps later in this guide do
not apply. For shared operations (backups, database rollback), wherever a
command says `docker compose`, add `-f compose.vps-1panel.yaml`.

### What runs

| Service | Image | Role |
| --- | --- | --- |
| `app` | `ghcr.io/qixing-jk/ai-api-directory:<tag>` | Next.js production server, published on `127.0.0.1:3210` only. |
| `migrate` | `ghcr.io/qixing-jk/ai-api-directory-migrate:<tag>` | Runs `pnpm db:migrate` once, then exits. Always the same tag as the app. |
| `postgres` | `postgres:17-alpine` | Database on the compose network, not published. |

1Panel's OpenResty must be able to reach the VPS loopback interface, which it
can when it runs with host networking (the default for the 1Panel OpenResty
runtime).

### 1. Get the deployment files

The default GHCR images are public and support anonymous pulls. If you change
the package visibility to private, follow the login instructions in
[Before you start](#before-you-start) before pulling.

GitHub Actions builds and publishes both `linux/amd64` images for every successful push to `main`. The immutable release tag uses the full commit SHA: `sha-<full-commit-SHA>`. The mutable `main` tag tracks the latest successful `main` workflow run. Find the commit SHA and run link in the Docker workflow summary, then copy `deploy/compose.vps-1panel.yaml` and `deploy/env.production.example` to `~/ai-api-directory` on the VPS:

```bash
mkdir -p ~/ai-api-directory
scp deploy/compose.vps-1panel.yaml deploy/env.production.example user@vps:~/ai-api-directory/
```

### 2. Pin the image pair

Copy the environment template and set `APP_TAG` to the full commit whose CI run succeeded. The app and migration images use that same immutable tag:

```bash
cd ~/ai-api-directory
cp env.production.example .env
openssl rand -hex 24   # use as POSTGRES_PASSWORD
openssl rand -hex 32   # use as ADMIN_REVIEW_TOKEN
nano .env               # set credentials and APP_TAG=sha-<full-commit-SHA>
```

Set `POSTGRES_PASSWORD`, and set `ADMIN_REVIEW_TOKEN` if admin access is needed. Keep `APP_IMAGE=ghcr.io/qixing-jk/ai-api-directory`. The template uses the production `SITE_URL` baked into the images. `SITE_DOMAIN` is ignored by this variant. `.env` stays on the VPS and must not be committed.

### 4. Pull and start

```bash
docker compose -f compose.vps-1panel.yaml pull app migrate jobs
docker compose -f compose.vps-1panel.yaml config -q
docker compose -f compose.vps-1panel.yaml up -d
```

Compose pulls the pinned application image for `app` and `jobs` plus the matching migrator image, starts Postgres, runs `migrate` to completion, then starts the app and jobs worker. The app container is published only on `127.0.0.1:3210`; this stack listens on neither 80 nor 443.

### 5. Check the app

```bash
docker compose -f compose.vps-1panel.yaml ps -a         # app (healthy); migrate Exited (0)
docker compose -f compose.vps-1panel.yaml logs migrate  # the migration run must exit 0
docker compose -f compose.vps-1panel.yaml logs --tail=50 jobs
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3210/api/directory
```

Expected: `200`. If it fails, see
[1Panel variant troubleshooting](#1panel-variant-troubleshooting).

The jobs worker should remain running and log `jobs_worker_started`. It uses
the same image tag and database as the app. The initial
`observation-store-health` job verifies the observation store daily. Register
additional jobs in `src/jobs/tasks.ts` through `registerJob` in
`src/jobs/registry.ts`. Scheduled tasks can append observations through the
observation intake service and do not perform review or publication decisions.

After deployment, verify the authenticated management endpoints with the
administrator token. `GET /api/admin/jobs` returns registered jobs and the
latest 25 runs per job. `POST /api/admin/jobs` accepts a `trigger` command with
`jobName` and a stable `idempotencyKey`, or `pause`/`resume` commands. A
successful trigger returns HTTP 202 and creates a queued run. A retried key
returns the existing run. The worker records its start, attempt, result, batch
IDs, and structured failure in Postgres. Verify a run appears in the GET
response and reaches `succeeded` or `failed`, and verify pause/resume by
checking the job's `paused` value.

The administrator batch intake is `POST /api/admin/observations/batches` with
an `admin_import` ObservationBatch and the same bearer token. Re-submit the
same body to verify a `duplicate` receipt, then use the existing observation
queue to confirm that the batch is pending. Reusing its batch ID with changed
content returns HTTP 409. The endpoint does not expose review or publication
actions.

### 6. Point the 1Panel site at the app

In the 1Panel web console:

1. **Websites → Create Website**, enter the domain, and choose **Reverse
   Proxy** as the site type (or create the site and add a reverse proxy).
2. Set the proxy target to `http://127.0.0.1:3210`.
3. Open the site's **HTTPS** settings, enable HTTPS, and apply a certificate
   (1Panel's Let's Encrypt flow or an uploaded certificate).
4. Do not install or start the `caddy` service from the other variant.

Then, from any machine:

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://directory.example.com/en
curl -fsS https://directory.example.com/api/directory | head -c 200
curl -fsS https://directory.example.com/api/directory/flags
```

Expected: `200`, a JSON directory payload, and a JSON flag set.

### Updating this variant

After the new `main` commit completes its Docker workflow, select its full `sha-<commit-SHA>` tag on the VPS:

```bash
cd ~/ai-api-directory
nano .env                                   # set APP_TAG=sha-<full-commit-SHA>
docker compose -f compose.vps-1panel.yaml pull app migrate jobs
docker compose -f compose.vps-1panel.yaml up -d
```

Compose reruns `migrate` before recreating the app. If `migrate` exits non-zero,
the new app is not started; read
`docker compose -f compose.vps-1panel.yaml logs migrate` and fix the migration
before retrying.

The previous `sha-<commit-SHA>` image pair remains available in GHCR as the rollback target.
`SITE_URL` is baked into the image at build time, so a domain change requires a successful Actions run after updating the `SITE_URL` repository variable.

### Rolling back this variant

When rolling back to an image tag published before the jobs worker existed,
stop and remove the worker before selecting the older tag. Start only the app
after the rollback so Compose does not repeatedly restart a container whose
image lacks the worker entrypoint.

```bash
cd ~/ai-api-directory
docker compose -f compose.vps-1panel.yaml stop jobs
docker compose -f compose.vps-1panel.yaml rm -f jobs
nano .env                                   # set APP_TAG=sha-<previous-commit-SHA>
docker compose -f compose.vps-1panel.yaml pull app migrate jobs
docker compose -f compose.vps-1panel.yaml up -d app
```

The database is untouched. Migrations that already ran stay applied; this is
normally fine because they are additive, but see
[Roll back a database migration](#roll-back-a-database-migration) if a schema
change caused the problem. To free disk later, remove only tags you no longer
need:

```bash
docker image rm ghcr.io/qixing-jk/ai-api-directory:<old-tag> ghcr.io/qixing-jk/ai-api-directory-migrate:<old-tag>
```

### Backups for this variant

The [Backups](#backups) commands work unchanged in this variant; only the
compose file flag differs:

```bash
cd ~/ai-api-directory
mkdir -p backups
docker compose -f compose.vps-1panel.yaml exec -T postgres sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > backups/directory-$(date +%F-%H%M).dump
```

### 1Panel variant troubleshooting

**`pull access denied` or `image not found` when starting.** The image could not be pulled, or the selected SHA tag has no successful `main` build. Check `APP_TAG` in `.env`, that the Docker Actions run completed, and network access to `ghcr.io`.

**1Panel returns 502 Bad Gateway.** The app is not healthy or not listening.
Run `docker compose -f compose.vps-1panel.yaml ps` and
`docker compose -f compose.vps-1panel.yaml logs app`; confirm
`curl http://127.0.0.1:3210/api/directory` works on the VPS itself. If the
loopback call works but the site does not, check the reverse proxy target and
that OpenResty can reach the host loopback (host networking).

**`Bind for 127.0.0.1:3210 failed: port is already allocated`.** Another process
uses port 3210; stop it, or change the published port in
`compose.vps-1panel.yaml` and the 1Panel proxy target together.

**Canonical links, sitemap or robots.txt show the wrong host.** The image was built with a different `SITE_URL`. Set the Actions `SITE_URL` repository variable to the production URL and deploy an image pair from a successful build after correcting that variable.

## How migrations work

The `migrate` service runs `pnpm db:migrate` (drizzle-kit) against the checked-in
`drizzle/` migrations. The app declares
`depends_on: migrate: condition: service_completed_successfully`, so **the app
does not start if a migration fails**. This is intentional.

- To run migrations manually (for example after a failed run):

  ```bash
  docker compose run --rm migrate
  ```

- Migrations are applied in order and recorded in Postgres; running the command
  again is a no-op.
- New migrations are generated during development with `pnpm db:generate` and
  committed together with `drizzle/meta/`.

## Updating the site

After the chosen `main` commit completes its Docker workflow, pull its immutable image pair. Set `APP_TAG=sha-<full-commit-SHA>` in `.env` to deploy and retain the previous tag for rollback.

```bash
# 1. Back up first (see Backups)
# 2. Pin and pull the verified image pair
nano .env                                   # set APP_TAG=sha-<full-commit-SHA>
docker compose pull app migrate jobs

# 3. Apply: this reruns migrations, then recreates the app
docker compose up -d

# 4. Verify
docker compose ps
curl -fsS -o /dev/null -w '%{http_code}\n' https://directory.example.com/en
```

The app restarts in a few seconds. `docker compose up -d` alone is enough after a non-image `.env` change. `docker compose pull app migrate jobs` fetches the selected images. `SITE_URL` is baked into static metadata (robots, canonical URLs) at build time; a domain change requires a successful Actions run after updating the `SITE_URL` repository variable.

## Rollback

### Roll back the application

When rolling back to an image tag published before the jobs worker existed,
stop and remove the worker first, then start only the app and Caddy.

```bash
docker compose stop jobs
docker compose rm -f jobs
nano .env                              # set APP_TAG=sha-<previous-commit-SHA>
docker compose pull app migrate jobs
docker compose up -d app caddy
```

Database data is untouched. Migrations that already ran stay applied, which is
normally fine because migrations are additive and older app versions ignore
extra tables/columns.

### Roll back a database migration

`drizzle/rollback/` holds manual reversal SQL for migrations where one exists.
They are emergency tools, not an automatic downgrade:

```bash
cat drizzle/rollback/0003_observation_review_queue_index.sql
docker compose exec -T postgres sh -c \
  'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < drizzle/rollback/0003_observation_review_queue_index.sql
```

These scripts do **not** update drizzle's internal migration journal, so after
using one, restore from a backup or reset the database rather than assuming
`db:migrate` will replay the migration. When in doubt, restore a backup.

### Restore a backup

```bash
docker compose stop app
cat backups/directory-YYYY-MM-DD-HHMM.dump | docker compose exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner'
docker compose start app
```

## Backups

Take a backup before every update and ideally on a schedule:

```bash
mkdir -p backups
docker compose exec -T postgres sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > backups/directory-$(date +%F-%H%M).dump
```

Copy `backups/` off the VPS (for example with `scp`). A backup on the same disk
does not protect against disk loss. To schedule a daily 03:00 backup, add a
cron entry (`crontab -e`) that runs the command above from the repository
directory.

## Day-to-day operations

```bash
docker compose ps                       # service status and health
docker compose logs -f app              # app logs
docker compose logs -f caddy            # TLS / proxy logs
docker compose restart app              # restart the app only
docker compose down                     # stop all services, keep data
docker compose down -v                  # DANGER: also deletes database and certs
docker compose exec app sh              # shell in the app container
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker system df                        # disk usage
docker image prune -f                   # remove old unused images
```

## Environment variables

| Variable | Used by | Notes |
| --- | --- | --- |
| `SITE_URL` | app (build + runtime) | Public HTTPS URL. Changing it requires a rebuild. |
| `SITE_DOMAIN` | caddy | Bare hostname for the certificate. Must match `SITE_URL`. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | postgres, app, migrate | Password must be URL-safe; the connection URL is derived from these. |
| `ADMIN_REVIEW_TOKEN` | app | Bearer token for admin endpoints. Empty denies access. |
| `ADMIN_REVIEWER_ID` | app | Reviewer label recorded with admin actions. |
| `JOBS_POLL_INTERVAL_MS` | jobs | Worker queue/schedule polling interval in milliseconds. Defaults to `15000`. |
| `DIRECTORY_FEATURE_FLAGS` | app | JSON capability switches. Invalid JSON safely falls back to all-off. |
| `DIRECTORY_KILL_SWITCH` | app | Any value other than `false` disables all capabilities. |

After editing `.env`, run `docker compose up -d` to recreate the affected
services.

## Troubleshooting

**Caddy has no certificate / `https://` does not load.** Check that the DNS
record points at this server (`dig +short directory.example.com`), that ports
80 and 443 are open, and read `docker compose logs caddy`. Let's Encrypt has
rate limits, so fix DNS first and retry.

**502 Bad Gateway.** The app is not healthy. Run `docker compose ps` and
`docker compose logs app`. If the `migrate` service failed, the app is not
started at all by design — fix the migration first.

**`migrate` exits non-zero.** Read `docker compose logs migrate`. Common causes:
a password containing characters that break the connection URL (use a hex
password), Postgres not finished starting, or a failed SQL migration.

**Build runs out of memory.** Add swap (`fallocate -l 2G /swapfile ...`) or build
on a machine with more RAM. The build cache makes later builds cheaper.

**`SITE_URL` metadata is incorrect.** Confirm the Actions `SITE_URL` repository variable is set to the production URL, then deploy an image pair from a successful build after correcting that variable.

**Admin requests return 401/403.** Set a non-empty `ADMIN_REVIEW_TOKEN` using
only `A-Z a-z 0-9 . _ ~ + / - =`, then `docker compose up -d`. Send it as
`Authorization: Bearer <token>`.

**Port 80/443 already in use.** Another web server (nginx, Apache) is running.
Stop it or move Caddy to different ports (`ports:` in `compose.yaml`).

## Local development

This deployment setup does not change local development:

```bash
pnpm install
pnpm dev
```

Use `.env.local` for local development values; that file overrides `.env`, and
Next.js would otherwise load the deployment `.env` when you run the dev server
from the same directory. Do not run the production compose stack for local
editing.

## Limits of this setup

- One app instance. Next.js per-instance caching is fine for this traffic level;
  multiple replicas would need a shared cache and the same
  `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`.
- Images are built and published automatically, but applying them on the VPS remains a manual deploy.
- Backups are whatever you copy off the server; there is no offsite backup
  service configured.
