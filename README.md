# DataCareNext — Desktop-to-Web Migration

Engineering repository for converting the DataCareNext Windows jewellery/gold ERP into a web application — first
the **Lite edition**, end to end with the same business results, then the SaaS product. It holds the active
Next.js/Fastify/PostgreSQL implementation together with the original desktop product (decompiled source, binaries,
SQL Server data, Crystal Reports) as the reference.

> **Restricted plaintext snapshot:** this repository intentionally contains legacy credentials, realistic database
> records and proprietary binaries. Read [SECURITY-NOTICE.md](SECURITY-NOTICE.md) before granting access, forking,
> exporting or changing visibility.

## Start here

- **[START-HERE.md](START-HERE.md)** — the goal, where things stand, how the remaining work runs (Claude Code main
  agent, Kiro implementation sessions, OpenCode workers) and the first hour on a new machine.
- **[orchestration/LITE-FINISH-PLAN.md](orchestration/LITE-FINISH-PLAN.md)** — every remaining bug, UI issue, gap,
  owner question and blocker, in waves of work packages; briefs in
  [orchestration/lite-finish/](orchestration/lite-finish/README.md).
- **[AGENTS.md](AGENTS.md)** — rules for every AI tool; **[CLAUDE.md](CLAUDE.md)** — the main agent.
- **[docs/README.md](docs/README.md)** — documentation hub (desktop and web handbooks, menu catalog, register).
- **[orchestration/SETUP-WINDOWS.md](orchestration/SETUP-WINDOWS.md)** — set up the native Windows machine.

## Repository map

| Path | Purpose |
|---|---|
| `web/` | The web application: pnpm monorepo with the Next.js UI, Fastify API, calculation/report packages, Prisma/PostgreSQL schema and migrations, tests and parity harnesses. |
| `orchestration/` | How the work runs: the Lite finish plan and work-package briefs, Windows setup, the dispatcher and merge-queue tooling. |
| `docs/` | Documentation hub, desktop and web handbooks, generated menu catalog and document register, their check scripts; `docs/archive/REMOVED.md` lists material removed on 30 Nov 2026. |
| `AGENTS.md`, `CLAUDE.md`, `.kiro/`, `.claude/`, `.opencode/` | Instructions, skills and agent configurations for Kiro, Claude Code and OpenCode. |
| `unified/` | Canonical desktop reference: decompiled C# (`src/csharp/DataCareNext/` is the authority for business behaviour), original DLLs and EXEs, databases, 255 Crystal reports, resources, tools. |
| `DataCareSetup/`, `DataCareSetup_extracted/`, `DataCareNext.exe`, `NextDm.exe`, `new/`, `zip_contents/` | Original deployment and binaries, kept as provenance. |
| `extraction_output/` | Decompiler dumps and report XML (`rpt_xml/` is read by the report-spec tooling). |
| `project-memory/` | ADRs, catalogs, contracts, parity captures and the handoff history read by the parity tooling. |
| `docs/master-parity-plan-2026-09-29/`, `parity-plan-2026-09-10/` (evidence registers only), `web-implementation-spec/` | Earlier plans and specifications, kept for lineage and reference. |

## Clone and develop

Git LFS holds the desktop binaries, databases and reports (~1.1 GB). Development needs only part of it:

```bash
git lfs install
GIT_LFS_SKIP_SMUDGE=1 git clone https://github.com/yaxit24/DataCare-Web.git
cd DataCare-Web
git lfs pull --include "unified/reports/**,unified/database/backups/**"
cd web
corepack enable
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api test     # API + database tests (Docker)
```

Requirements: Node.js 24, pnpm 9.15.4, Python 3.12, Docker. On Windows follow
[orchestration/SETUP-WINDOWS.md](orchestration/SETUP-WINDOWS.md). Commands and gates: [AGENTS.md](AGENTS.md).

## Repository rules

- Never push to `main`; work on a branch in a worktree and open a pull request (`AGENTS.md`).
- Keep original artifacts byte-for-byte; add corrected or sanitised derivatives as separate files.
- Keep implementation, migrations, tests and documentation together in one pull request.
- Keep large/binary formats in Git LFS according to `.gitattributes`.
- Never make this repository public without first removing and purging all content listed in `SECURITY-NOTICE.md`
  from Git history and LFS storage.

No open-source licence is granted by this repository. The desktop product, extracted code, data and bundled
third-party components remain restricted to authorised project use.
