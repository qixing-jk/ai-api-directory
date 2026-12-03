# Deploying the AI API Directory on a VPS

This guide takes a fresh Linux VPS with a domain name to a running, HTTPS-enabled
installation, then covers updates, backups and rollback. It assumes you can copy
and paste shell commands and edit a text file; no Docker knowledge is required.

The Caddy stack is defined by three files at the repository root and the Caddy
config in this directory:

| File | Purpose |
| --- | --- |
| `Dockerfile` | Builds the Next.js standalone server image and a one-shot migration image. |
| `compose.yaml` | Runs Postgres, migrations, the app and Caddy together. |
| `deploy/Caddyfile` | Reverse proxy that obtains and renews the HTTPS certificate. |
| `deploy/compose.vps-1panel.yaml` | Alternative stack where 1Panel's OpenResty owns 80/443 and the app runs from pre-built images. |
| `deploy/env.production.example` | Template for the production `.env` file. |

Most of this guide describes the Caddy stack. If the VPS already runs 1Panel,
skip to [Deploying behind 1Panel (OpenResty)](#deploying-behind-1panel-openresty).

## What runs

| Service | Image | Role |
| --- | --- | --- |
| `caddy` | `caddy:2-alpine` | Terminates HTTPS on ports 80/443 and proxies to the app. |
| `app` | built from `Dockerfile` | Next.js production server on the internal network only. |
| `migrate` | built from `Dockerfile` (migrator target) | Runs `pnpm db:migrate` once, then exits. |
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

### 3. Build

```bash
docker compose build
```

This builds two images from the same Dockerfile: the app server and the
migration runner. It takes a few minutes on first run; later builds reuse the
pnpm store cache.

### 4. Start everything

```bash
docker compose up -d
```

Compose starts Postgres, waits for it to be healthy, runs the `migrate` service
to completion, then starts the app and Caddy. Caddy requests the certificate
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

Use this variant when the VPS already runs 1Panel and its OpenResty instance
owns ports 80 and 443. 1Panel terminates HTTPS and proxies to the app, so Caddy
is not started and the app listens on the VPS loopback only. The VPS never
builds anything: both images are built on a workstation and transferred with
`docker save` / `docker load`.

The section is self-contained; the Caddy-specific steps later in this guide do
not apply. For shared operations (backups, database rollback), wherever a
command says `docker compose`, add `-f compose.vps-1panel.yaml`.

### What runs

| Service | Image | Role |
| --- | --- | --- |
| `app` | `ai-api-directory:<tag>` | Next.js production server, published on `127.0.0.1:3210` only. |
| `migrate` | `ai-api-directory-migrate:<tag>` | Runs `pnpm db:migrate` once, then exits. Always the same tag as the app. |
| `postgres` | `postgres:17-alpine` | Database on the compose network, not published. |

1Panel's OpenResty must be able to reach the VPS loopback interface, which it
can when it runs with host networking (the default for the 1Panel OpenResty
runtime).

### 1. Build and export on the workstation

Run from the repository root at the commit you want to deploy. `SITE_URL` is
baked into the image, so use the final public HTTPS URL, and give every release
its own tag (the commit SHA works well):

```bash
cd ai-api-directory
git checkout <commit-to-deploy>
SITE_URL=https://directory.example.com
TAG=$(git rev-parse --short HEAD)

docker build --target runner --build-arg SITE_URL="$SITE_URL" \
  -t ai-api-directory:"$TAG" .
docker build --target migrator \
  -t ai-api-directory-migrate:"$TAG" .

docker save ai-api-directory:"$TAG" ai-api-directory-migrate:"$TAG" \
  -o ai-api-directory-"$TAG".tar
```

If the workstation's CPU architecture differs from the VPS (for example an
Apple Silicon laptop and an amd64 VPS), add `--platform linux/amd64` to both
`docker build` commands.

### 2. Upload

```bash
ssh user@vps 'mkdir -p ~/ai-api-directory'
scp ai-api-directory-"$TAG".tar deploy/compose.vps-1panel.yaml \
  deploy/env.production.example user@vps:~/ai-api-directory/
```

Only the compose file, the environment template and the image archive are
needed on the VPS; the repository is not cloned there.

### 3. Create the environment file

On the VPS:

```bash
cd ~/ai-api-directory
mv env.production.example .env
openssl rand -hex 24   # use as POSTGRES_PASSWORD
openssl rand -hex 32   # use as ADMIN_REVIEW_TOKEN
nano .env
```

Set `SITE_URL` to exactly the value used for the build, set
`POSTGRES_PASSWORD`, and set `ADMIN_REVIEW_TOKEN` if admin access is needed.
Set `APP_TAG` to the tag built above (`APP_IMAGE` stays `ai-api-directory`).
`SITE_DOMAIN` is ignored by this variant.

`.env` is never loaded into the image. Do not commit it.

### 4. Import the images and start

```bash
docker load -i ai-api-directory-<tag>.tar
docker images | grep ai-api-directory      # both tags should be listed
docker compose -f compose.vps-1panel.yaml config -q
docker compose -f compose.vps-1panel.yaml up -d
```

Compose starts Postgres, runs `migrate` to completion, then starts the app. The
app container is published only on `127.0.0.1:3210`; this stack listens on
neither 80 nor 443.

### 5. Check the app

```bash
docker compose -f compose.vps-1panel.yaml ps -a         # app (healthy); migrate Exited (0)
docker compose -f compose.vps-1panel.yaml logs migrate  # the migration run must exit 0
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3210/api/directory
```

Expected: `200`. If it fails, see
[1Panel variant troubleshooting](#1panel-variant-troubleshooting).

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

Build and transfer a new tag as in steps 1–2, then on the VPS:

```bash
cd ~/ai-api-directory
docker load -i ai-api-directory-<new-tag>.tar
nano .env                                   # set APP_TAG=<new-tag>
docker compose -f compose.vps-1panel.yaml up -d
```

Compose reruns `migrate` before recreating the app. If `migrate` exits non-zero,
the new app is not started; read
`docker compose -f compose.vps-1panel.yaml logs migrate` and fix the migration
before retrying.

Keep the previous image pair loaded; deleting it removes the rollback target.
`SITE_URL` is baked into the image at build time, so a domain change is a new
build, not just a `.env` edit.

### Rolling back this variant

```bash
cd ~/ai-api-directory
nano .env                                   # set APP_TAG=<previous-tag>
docker compose -f compose.vps-1panel.yaml up -d
```

The database is untouched. Migrations that already ran stay applied; this is
normally fine because they are additive, but see
[Roll back a database migration](#roll-back-a-database-migration) if a schema
change caused the problem. To free disk later, remove only tags you no longer
need:

```bash
docker image rm ai-api-directory:<old-tag> ai-api-directory-migrate:<old-tag>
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

**`pull access denied` or `image not found` when starting.** The image archive
was not loaded, or `APP_TAG` does not match a loaded tag. Run
`docker images | grep ai-api-directory` and compare with `APP_TAG` in `.env`.

**1Panel returns 502 Bad Gateway.** The app is not healthy or not listening.
Run `docker compose -f compose.vps-1panel.yaml ps` and
`docker compose -f compose.vps-1panel.yaml logs app`; confirm
`curl http://127.0.0.1:3210/api/directory` works on the VPS itself. If the
loopback call works but the site does not, check the reverse proxy target and
that OpenResty can reach the host loopback (host networking).

**`Bind for 127.0.0.1:3210 failed: port is already allocated`.** Another process
uses port 3210; stop it, or change the published port in
`compose.vps-1panel.yaml` and the 1Panel proxy target together.

**Canonical links, sitemap or robots.txt show the wrong host.** The image was
built with a different `SITE_URL`. Rebuild it with the production URL and
deploy it as a new tag.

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

```bash
# 1. Back up first (see Backups)
# 2. Pull the new code
git fetch
git checkout <new-commit-or-branch>

# 3. Rebuild while the old app keeps serving
docker compose build

# 4. Apply: this reruns migrations, then recreates the app
docker compose up -d

# 5. Verify
docker compose ps
curl -fsS -o /dev/null -w '%{http_code}\n' https://directory.example.com/en
```

The app restarts in a few seconds. `docker compose up -d` alone is enough after
an `.env` change; run `docker compose build` when source code changes.

> `SITE_URL` is baked into static metadata (robots, canonical URLs) at build
> time. Changing the domain requires `docker compose build`, not just a restart.

## Rollback

### Roll back the application

```bash
git checkout <previous-good-commit>   # the SHA recorded during deploy
docker compose up -d --build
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

**`SITE_URL build arg is required`.** `.env` is missing or `SITE_URL` is empty.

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
- No automated deploy pipeline: deploys are the commands above.
- Backups are whatever you copy off the server; there is no offsite backup
  service configured.
