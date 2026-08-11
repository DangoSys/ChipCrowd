# ChipCrowd MVP Design

Date: 2026-08-11  
Status: approved for implementation planning

## Goal

Build an AIcrowd-like site for Buckyball chip-design challenges: GitHub login, browse challenges, look up a branch on [DangoSys/buckyball](https://github.com/DangoSys/buckyball), submit the branch tip commit for online evaluation, and show metrics / leaderboard.

## Principles

- **KISS**: smallest structure that works; no premature abstractions, no fallback defaults that hide failures.
- On mismatch / missing config / bad eval output: **fail loudly** (HTTP error or `submission.failed` with real error text). Never invent scores or skip steps silently.
- Code and logs in English; product UI copy may be Chinese.

## Scope (MVP in)

- GitHub OAuth only
- Challenge list/detail (seeded config, not an admin CMS)
- Branch query → pin **latest commit SHA** → enqueue eval
- Single serial worker (concurrency 1) on one Buckyball checkout directory
- Parse eval metrics; enforce limits; rank by end-to-end latency
- Submission detail (status, metrics, logs) + leaderboard

## Scope (MVP out)

- Email/password auth, discussion forums, zip upload
- Multi-worker parallel eval, auto-retry storms
- Online challenge editor UI
- Parallel worktrees / multi-machine fleet (layout allows later)

## Architecture

Monorepo with Bun workspaces (no `website/` + `server/` split):

```
ChipCrowd/
  apps/
    web/       # React + Vite
    api/       # Bun HTTP API
    worker/    # Bun consumer: checkout + bbdev regression
  packages/
    db/        # schema, migrations, typed queries
    shared/    # types, job payload, error codes
  docker-compose.yml   # Postgres + Redis
```

```
User → web → api → Postgres
                 → Redis queue → worker → BUCKYBALL_DIR (git SHA)
                                      → bbdev regression
                                      → write results + logs
```

- **API** never runs simulation.
- **Worker** is the only process that mutates checkout / runs `bbdev`.
- Queue: Redis list `chipcrowd:jobs`, payload `{ submissionId }`.
- Concurrency: one active eval; optional Redis lock `chipcrowd:worker:lock` if multiple worker processes are started by mistake.

## Submission flow

1. Contestant pushes work to a branch on `DangoSys/buckyball`.
2. On ChipCrowd, they **query** the branch (GitHub API).
3. UI shows latest commit; user clicks submit-for-eval.
4. API re-fetches tip SHA at submit time, pins it on the submission, inserts `queued`, pushes Redis.
5. Worker force-checkouts that SHA under `BUCKYBALL_DIR`, runs eval, writes metrics/status/logs.

Submission identity is **`(challenge_id, commit_sha)`**, not a floating branch name.

## Challenge rules / scoring

Each challenge specifies:

| Field | Meaning |
|-------|---------|
| `process_lib` | Required process library |
| `max_area` | Area upper bound |
| `min_freq` | Frequency lower bound |
| `min_accuracy` | Accuracy lower bound |

Optimization: after **all** limits are met, **lower end-to-end latency is better**.

Eval invocation (Buckyball-wrapped; challenge picks mode):

```text
bbdev regression --area-power
bbdev regression --functional-check
bbdev regression --performance
```

Worker reads a single JSON object from a fixed path under the checkout (env `EVAL_RESULT_PATH`, relative to `BUCKYBALL_DIR`, required). Required keys (all numbers):

```json
{ "area": 0, "freq": 0, "accuracy": 0, "latency": 0 }
```

Extra keys forbidden for MVP parser simplicity, or ignored only if we keep the parser strict-required-keys-only (required keys must exist and be finite numbers). Missing/invalid → `failed`, no defaults. `bbdev regression` is responsible for writing this file; ChipCrowd does not invent a second scoring channel.

Constraint check:

- Any limit violated → `status=failed`, `constraints_ok=false`, store measured values; **not** on leaderboard.
- All OK → `status=succeeded`, `constraints_ok=true`; leaderboard = succeeded rows ordered by `latency` ASC (tie-break: earlier `finished_at`).

## Data model (Postgres)

**users**: `id`, `github_id` (unique), `login`, `avatar_url`, `created_at`

**sessions**: `id`, `user_id`, `token_hash`, `expires_at`

**challenges**: `id`, `slug` (unique), `title`, `description_md`, `repo` (default `DangoSys/buckyball`), `process_lib`, `max_area`, `min_freq`, `min_accuracy`, `eval_mode` (`area-power` | `functional-check` | `performance`), `active`, `created_at`

**submissions**: `id`, `challenge_id`, `user_id`, `branch`, `commit_sha`, `commit_message`, `status` (`queued` | `running` | `succeeded` | `failed`), `area`/`freq`/`accuracy`/`latency` (nullable until parsed), `constraints_ok`, `error`, `log_path`, `created_at`, `started_at`, `finished_at`

Jobs are **not** a separate table in MVP; Redis carries `submissionId` only.

Uniqueness: reject duplicate in-flight or succeeded submission for the same `(challenge_id, commit_sha)` with HTTP 409. No automatic retry; new commit or explicit future “rerun” feature only.

## API

Auth: GitHub OAuth → HttpOnly session cookie. Protected writes return 401.

| Method | Path | Notes |
|--------|------|-------|
| GET | `/auth/github` | Start OAuth |
| GET | `/auth/github/callback` | Create user + session |
| POST | `/auth/logout` | Clear session |
| GET | `/me` | Current user |
| GET | `/challenges` | List |
| GET | `/challenges/:slug` | Detail + limits |
| GET | `/repos/buckyball/branches?q=` | Search/list branches |
| GET | `/repos/buckyball/branches/:name` | Tip commit |
| POST | `/challenges/:slug/submissions` | Body `{ branch }`; pin tip SHA; enqueue |
| GET | `/submissions/:id` | Status, metrics, log, error |
| GET | `/challenges/:slug/leaderboard` | Latency ASC among succeeded |
| GET | `/challenges/:slug/submissions?mine=1` | Caller's history |

Startup: missing `DATABASE_URL`, `REDIS_URL`, GitHub OAuth secrets, or (worker) `BUCKYBALL_DIR` → process exits.

## Worker behavior

1. `BRPOP` job → set `running` + `started_at`
2. `git fetch` + checkout `--force` `commit_sha` in `BUCKYBALL_DIR` (fail → `failed`)
3. Run `bbdev regression --<eval_mode>` for the challenge
4. Parse metrics strictly; compare limits; set terminal status
5. Write log file under `logs/<submissionId>.log`, set `log_path`, `finished_at`

On worker boot: mark stale `running` rows (older than configured timeout) as `failed` with a clear timeout error.

## Web UI

1. Landing: brand + short pitch + login / browse
2. Challenge list
3. Challenge detail (process lib + three limits + optimize latency)
4. Submit page (login required): branch query → tip commit → confirm
5. Submission detail: poll ~3s until terminal; show metrics, constraint result, logs, errors
6. Leaderboard

## Error policy

| Case | Behavior |
|------|----------|
| Unauthenticated write | 401 |
| Unknown branch/commit | 4xx with explicit message |
| Duplicate commit submit | 409 |
| Bad/missing eval output | `failed` + parse error |
| Limits not met | `failed`, show measured vs limits |
| Missing env | exit on start |
| Infra down | fail the request/job; do not skip |

## Testing (MVP)

- API: auth session guard, submit pins SHA, 409 on duplicate
- Shared: constraint checker unit tests (boundary exact values)
- Worker: parse fixture success/failure; no live Verilator required in CI if fixtures cover schema
- One manual smoke: real branch tip → queue → worker against local Buckyball when env exists
