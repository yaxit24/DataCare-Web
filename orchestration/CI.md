# CI/CD and the local fast lane

Written 30 November 2026 for the Lite finish, when many work packages run in parallel and every pull request needs a
full validation. The goal: validate fast **without dropping a single test or gate**.

## 1. What was slow

Measured on a full pull-request run before this change (one job each, everything serial):

| Job / step | Time |
|---|---|
| Feature E2E suites (46 modules, one after another) | 28 min |
| API tests (483 files; serial by design — concurrent database files deadlock on one server) | 16.5 min |
| UI surface crawl | 7 min |
| Build, route reachability, parity gates, formatting | ~6 min |
| **Pull request wall time** | **~42 min** (browser job) |

The time was not in setup (installs and builds are about a minute each); it was three long serial suites.

## 2. The pipeline now (`.github/workflows/ci.yml`)

| Job | Runs | Time (target) |
|---|---|---|
| `changes` | Classifies the pull request: only Markdown outside `web/` → documentation-only | seconds |
| `static-gates` | Browser-test gate, typecheck of tests, kernel conformance, doc references, advisories, runtime, register, edition table, plan and docs validators, evidence-validator tests — **always** | ~4 min |
| `quality` | Lint and typecheck, tests of every package except the API, build, browser smoke, route reachability, all parity gates, size budget, readiness, formatting | ~8 min |
| `API tests (1/3 … 3/3)` | The API suite split by file, each shard with its own PostgreSQL; files stay serial inside a shard | ~8 min each |
| `Feature E2E (f1 … f4)` | The feature matrices split into four balanced groups (`web/apps/web/test/features/shards.json`), each with its own disposable database and stack | ~9 min each |
| `Journeys and UI surface crawl` | Zero-mock journeys, session context, labour preview, edition gate, surface crawl | ~11 min |
| `API tests`, `Real-stack browser journeys (zero mocks)` | Summary statuses: green only when every shard is green (or the change is documentation-only) | seconds |
| `G5 desktop comparison harness` | `main` only, unchanged (red by design, reported) | — |

**Measured on its first run (PR #332): 12 minutes wall time** for a code pull request, down from about 42 — static-gates 1 min, quality 6 min, API shards 5–8 min, feature shards 8–11 min, journeys and surface crawl 12 min.
Documentation-only pull requests run `static-gates` (which checks every document) and finish in about 4 minutes.

Quality is unchanged: every test file, feature case, journey, gate and baseline that ran before still runs, on
every code pull request and on every push to `main`. What changed is only where they run.

Safeguards that keep the split honest:

- **No module can be skipped.** `run-features.mjs` refuses to start a shard unless every module of `MODULES` is in
  exactly one shard of `shards.json`. A new feature module that is not added to a shard fails every shard job.
- **API shards** use Vitest's own `--shard` (by file), so a new test file is always in exactly one shard.
- **Superseded runs are cancelled** (`concurrency`): a new push to a pull request cancels its older run; `main` runs
  are never cancelled.
- **Shard order:** modules keep the suite's order inside a shard. Modules used to see data left by every earlier
  module; inside a shard they see only their shard's. A module that fails only in its shard has a hidden
  dependency — fix the module (make it create what it needs), never re-merge shards to hide it.

### Capacity

The repository is public, so GitHub-hosted Linux runners are free, with about **20 concurrent jobs per account**. A
code pull request uses 11 jobs, so two or three pull requests validate at full speed at the same time; more queue.
That matches the merge order in `lite-finish/ORDER.md` (merge one, keep two or three in CI behind it). If more
capacity is needed, see §5.

### Rebalancing

When a shard grows past ~10 minutes, move modules between shards in `shards.json` (keep each shard's modules in
suite order) or add `f5` to both `shards.json` and the `shard:` matrix in `ci.yml`. For the API, raise `3` to `4` in
both the job name and the matrix.

## 3. The local fast lane (`web/scripts/ci-local.mjs`)

The same groups, in parallel on the developer machine, sized to its RAM. A green local run predicts a green CI run
(same commands); CI stays the record.

```powershell
cd web
node scripts/ci-local.mjs                         # static gates, 3 API shards, 4 feature shards, journeys + crawl
node scripts/ci-local.mjs --only api,features     # a subset: static, api, features, journeys
node scripts/ci-local.mjs --shards f2             # one feature shard (e.g. the one holding your module)
node scripts/ci-local.mjs --jobs 8                # parallel stacks (default: (free RAM − 3 GB) / 1.5 GB, ≤ CPUs − 1)
```

Each task gets its own isolated PostgreSQL project, ports (`56000 + 10·n`, clear of the work-package slots in
`lite-finish/PORTS.md`) and, for browser tasks, its own Next build folder (`NEXT_DIST_DIR=.next-<task>`, because a
web build fixes its API origin). Web builds take turns (they share a few files in the app folder); tests run in
parallel. Logs go to `web/test-results/ci-local/<task>.log`; the summary shows pass/fail and minutes per task.

How the main agent and the sessions use it:

| Who | When | What |
|---|---|---|
| Implementation session (Kiro) | While working | Its module's DB tests and browser module only, on its own port slot (fast inner loop) |
| Implementation session | Before opening the PR | `ci-local.mjs --only static,api` plus `--shards <its shard>` |
| Main agent | Before merging a batch | `ci-local.mjs` on the merge candidate (rebased on `main`) while CI runs; merge when both are green |
| Main agent | After each wave | Full `ci-local.mjs` on `main`, numbers into the plan's §2 |

## 4. Sizing the Windows machine

| Resource | Recommendation | Why |
|---|---|---|
| RAM | **64 GB** (32 GB works with fewer parallel stacks) | each test stack ≈ 1.5 GB (Postgres container, API, Next server, Chromium); 64 GB ≈ 12–16 stacks next to the IDEs and agents |
| CPU | 12–16+ cores | Next builds and Chromium are CPU-bound; `ci-local` uses up to cores − 1 |
| Disk | NVMe SSD, 200 GB free | node_modules per worktree, Docker volumes, per-stack builds |

Docker Desktop runs its Linux containers in WSL 2, whose memory is capped by default (half of RAM). Raise it in
`%UserProfile%\.wslconfig`, then `wsl --shutdown` and restart Docker Desktop:

```ini
[wsl2]
memory=48GB        # about 75% of RAM
processors=12      # about 75% of cores
swap=8GB
```

Also: exclude the repository, the pnpm store and the Docker data folder from Defender real-time scanning; keep the
machine on mains power with sleep off while sessions run; check reserved port ranges once
(`netsh int ipv4 show excludedportrange protocol=tcp`; slots use 55600–55900 and 56000–56200).

## 5. More CI capacity (only if the queue becomes the bottleneck)

- **Self-hosted runner on the Windows machine.** A GitHub Actions runner inside WSL 2 Ubuntu on the same machine
  (Linux, so `services:` containers and the bash steps work unchanged) adds capacity beyond the free 20 jobs and uses
  the machine's RAM. **Caution:** the repository is public and contains credentials and real data
  (`SECURITY-NOTICE.md`); GitHub advises against self-hosted runners on public repositories because a fork's pull
  request could run code on the machine. Use it only after the repository is private, or restrict the runner to
  same-repository branches and require approval for outside contributors.
- **Larger GitHub-hosted runners** are paid and need an organisation; not needed at the current size.
- **GitHub merge queue** (batching merges) needs an organisation-owned repository; `lite-finish/ORDER.md` describes
  the manual equivalent.

## 6. Flaky tests

A flaky test costs a full re-run for every pull request that hits it, so it is fixed, never tolerated:

1. Read the failing step's log and the screenshot in the uploaded artifact.
2. Re-run the failed job **once** (`gh run rerun <run> --failed`).
3. If it fails again, or it has failed before on another pull request, fix the test in its own small pull request and
   add it to the plan (U24 lists the known ones: Purchase Return print row selection — fixed; Sales Report download;
   `company-open.journey.open-then-dashboard` navigation timeout).

### Order-dependent tests the shards can expose

Sharding changes which test files run before a given file. `accountRefresh.db.test.ts` compared posting snapshots
ordered by `to_jsonb(t)::text` — which includes `row_id`, so a repair that rewrites rows changed the order only when
other files had run first (fixed in #332: order by the row without `row_id`). Ten more test files use the same
`ORDER BY to_jsonb(t)::text` pattern; they are safe while they compare rows that are not rewritten, and should get
the same fix if a shard ever fails on row order.
