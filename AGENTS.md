# AGENTS.md — DataCare-Web

Rules for every AI coding tool in this repository: Claude Code, Kiro and OpenCode. People and new sessions start at
[`START-HERE.md`](START-HERE.md).

## What this repository is

The offline Windows jewellery ERP **DataCareNext** (decompiled in `unified/`) is being rebuilt as a web application
(`web/`: Next.js, Fastify, PostgreSQL with forced row-level security). The current goal is the **Lite edition** (49
menus) end to end, with the same business results as the desktop; the SaaS layer (admin, plans, billing) comes later
and must never change a business result ([ADR-0004](project-memory/decisions/ADR-0004-two-phase-delivery.md)).

## The work order

All remaining work is in [`orchestration/LITE-FINISH-PLAN.md`](orchestration/LITE-FINISH-PLAN.md): bugs (B),
UI/UX issues (U), functional gaps (G, X), owner questions (Q), blockers (K) and decisions already made (D), grouped
into waves of work packages (WP). Each work package has a ready brief in
[`orchestration/lite-finish/`](orchestration/lite-finish/README.md).

- **Implementation session (Kiro, or Claude Code when asked):** do exactly the work package you were given. Read its
  brief, the plan's §1 (goal and adaptation rule) and its items. Do not pick up other work; if you must touch a file
  another package owns, stop and report.
- **Main agent (Claude Code):** follow [`CLAUDE.md`](CLAUDE.md).
- **Dispatched worker** (your first instruction points to a prompt file under `.orch/`): that file is your whole job;
  do not commit, push or open a pull request — the dispatcher does.

When documents disagree: the desktop source wins on business behaviour; the code wins over a handbook's description
of it (fix the handbook in the same PR); the Lite finish plan wins over older plans. Documents under
`docs/master-parity-plan-2026-09-29/`, `web-implementation-spec/` and `project-memory/` are history and reference,
not instructions.

## Hard rules

- **Never push to `main`**, force-push, `git reset --hard`, `git clean -f`, or skip hooks (`--no-verify`). Work on a
  branch `agent/<wp-id>-<slug>` in its own worktree; open a pull request with `gh pr create`; watch CI.
- **Stage specific files** (no `git add .`); do not amend pushed commits.
- **The desktop is the authority** for business behaviour: cite `unified/src/csharp/DataCareNext/<FORM>.cs:<line>`.
  Do not port desktop weaknesses (string-built SQL, plaintext passwords, global state, unscoped deletes, partial
  writes). A deliberate difference is recorded in `docs/handbook/web/desktop-adaptations.md`.
- **Never print or copy secrets.** The repository intentionally tracks legacy credentials and real desktop data
  (`SECURITY-NOTICE.md`); refer to environment variables by key name only.
- **Desktop databases: aggregate queries only.** They hold real customer data; never select or store names, phone
  numbers, addresses or row dumps; outputs go outside the repository.
- **Tests run on the isolated database** (`web/scripts/parity-test-env.mjs`, one `PARITY_TEST_PORT` per session —
  `orchestration/lite-finish/PORTS.md`), never on a database with real data.
- **Historical documents are not rewritten.** Add new documents and register them in
  `docs/handbook/doc-register.json`; the owner-approved cleanup of 30 Nov 2026 is listed in `docs/archive/REMOVED.md`.

## Definition of done for a change

1. Desktop authority cited; behaviour matches it (or the difference is a recorded adaptation).
2. Tests: kernel vectors for calculations; a write-set database test for every writer change; schema and policy
   tests for routes; a browser case in `web/apps/web/test/features/modules/<module>.mjs` for every screen change, at
   1366×768 ([`docs/handbook/web/testing.md`](docs/handbook/web/testing.md)).
3. Desktop message texts verbatim.
4. Code follows [`docs/handbook/web/engineering-standards.md`](docs/handbook/web/engineering-standards.md).
5. All commands below pass, quoted in the PR with their output.
6. The plan's items are ticked and the affected `docs/handbook/menu-catalog.jsonl` rows updated.
7. The pull request says what was verified and what was not, and lists `Closes: <IDs>`.

## Commands

```bash
# in web/
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm typecheck:tests && pnpm format:check
TURBO_CACHE_DIR=$PWD/.turbo/cache pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs && node scripts/check-kernel-conformance.mjs
PARITY_TEST_PORT=<port> PARITY_TEST_PROJECT=<name> node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <filters>
API_ORIGIN=http://127.0.0.1:<api> pnpm --filter @datacare/web build
PARITY_TEST_PORT=.. PARITY_TEST_PROJECT=.. PARITY_API_PORT=<api> PARITY_WEB_PORT=<web> FEATURE_E2E_MODULES=<module> \
  node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs

# the CI groups in parallel on this machine (orchestration/CI.md): static gates, API shards, feature shards, journeys
node scripts/ci-local.mjs [--only static,api,features,journeys] [--shards f1,f2]

# at the repository root
python3 docs/tools/docs_check.py            # add --write to regenerate the generated views
python3 docs/master-parity-plan-2026-09-29/validate_plan.py
python3 docs/tools/session_status.py        # other sessions, worktrees, open PRs, test port
```

On Windows these run from PowerShell after `orchestration/SETUP-WINDOWS.md` (set environment variables with
`$env:NAME='value'`).

## Merge hot spots

`web/apps/api/test/routePolicy.test.ts` (route count), `web/parity/kernel-conformance-baseline.json` (shrink-only),
`web/apps/api/test/postingAccountLiterals.test.ts` (no new account literals), the 1,500-line size budget,
`web/apps/web/test/features/baseline.json` (shrink-only), the browser-test gate (a production file change needs its
module's browser test, or a `Browser-Test-Exempt: <reason>` line in the PR body, then a new push), and Prisma drift
(`prisma migrate diff ... --exit-code`). Details: plan §10.4.

## Skills and agents

| Tool | Where | What |
|---|---|---|
| Kiro | `.kiro/steering/datacare.md`, `.kiro/agents/datacare.json`, `.kiro/skills/` | Steering loaded by every Kiro session; the `datacare` agent for `kiro-cli chat --agent datacare`; skills below |
| Claude Code | `CLAUDE.md`, `.claude/skills/` (`dc-architect`, `dc-lead`, `dc-review`, `dc-packet`), `.claude/agents/` | Main agent and reviewers |
| OpenCode | `.opencode/agents/dc-worker.md` | Dispatched bulk worker |

| Kiro skill | Use it to |
|---|---|
| `datacare-implement-slice` | Implement a work package item end to end |
| `datacare-desktop-authority` | Find exactly what the desktop does, with citations |
| `datacare-write-set-test` | Write a complete write-set database test |
| `datacare-e2e-visual` | Verify screens in Chrome |
| `datacare-feature-browser-validation` | Operate a feature in the browser and validate its business effects |
| `datacare-code-review` | Review a change against the engineering standards |
| `datacare-plan-update` | Tick items and record findings in the plan |
| `datacare-docs-update` | Keep the menu catalog, register and handbooks current |
| `datacare-test-first` | Write the test before the code, with desktop-derived expected values |
| `datacare-debug` | Find a bug's root cause before fixing it |
| `datacare-verify-before-done` | Run the gates and quote the output before claiming success |

## Where to look

| Need | Path |
|---|---|
| Start, goal, roles, setup | [`START-HERE.md`](START-HERE.md) |
| Work order and item lists | [`orchestration/LITE-FINISH-PLAN.md`](orchestration/LITE-FINISH-PLAN.md) |
| Desktop behaviour | [`docs/handbook/desktop/README.md`](docs/handbook/desktop/README.md), `unified/src/csharp/DataCareNext/` |
| One menu, end to end | [`docs/handbook/menu-catalog.md`](docs/handbook/menu-catalog.md) |
| Web architecture and modules | [`docs/handbook/web/README.md`](docs/handbook/web/README.md) |
| Testing | [`docs/handbook/web/testing.md`](docs/handbook/web/testing.md) |
| Documentation hub | [`docs/README.md`](docs/README.md) |
