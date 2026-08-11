# ChipCrowd

Local dev runbook for the ChipCrowd monorepo (Bun workspaces: `apps/web`, `apps/api`, `apps/worker`, `packages/*`).

## Prerequisites

- [Bun](https://bun.sh)
- Docker **or** Podman (Postgres 16 + Redis 7)
- A checkout of [Buckyball](https://github.com/DangoSys/buckyball) for evaluation

## 1. Postgres + Redis

**Docker:**

```bash
docker compose up -d
```

**Podman:** `podman compose up -d` works if compose is available. On some hosts, plain `podman run` needs:

```bash
podman run --security-opt seccomp=unconfined ...
```

Use the same ports as `docker-compose.yml` (`5432`, `6379`).

## 2. Environment

```bash
cp .env.example .env
```

Edit `.env`:

| Variable | Notes |
|----------|-------|
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | [GitHub OAuth App](https://github.com/settings/developers); callback URL must match `GITHUB_CALLBACK_URL` (`http://localhost:3000/auth/github/callback`) |
| `SESSION_SECRET` | Random string for session signing |
| `GITHUB_TOKEN` | Optional; used for branch listing API (rate limits) |
| `BUCKYBALL_DIR` | Absolute path to your Buckyball repo checkout |

Other defaults in `.env.example` match local compose services.

## 3. Install + database

```bash
bun install
bun run db:migrate
bun run --filter @chipcrowd/db seed
```

`seed` inserts the `toy-ppa` challenge once (skips if data already exists).

## 4. Dev servers

Run in **three terminals** (all from repo root, with `.env` loaded — Bun reads it automatically):

```bash
bun run dev:api      # http://localhost:3000
bun run dev:worker   # Redis job consumer
bun run dev:web      # http://localhost:5173
```

Open the web UI at `http://localhost:5173`. API listens on `API_PORT` (default `3000`).

## Worker + `bbdev`

The worker runs `bbdev regression --<mode>` inside `BUCKYBALL_DIR`. **`bbdev` must be on `PATH` in the shell that runs `dev:worker`.** Enter the Buckyball nix environment first (e.g. `nix develop` in that repo).

If `bbdev` is missing, submissions **fail loudly** — the job is marked failed with an explicit error (e.g. `Executable not found in $PATH: "bbdev"`), not silently ignored.

## Tests

```bash
bun test
```
