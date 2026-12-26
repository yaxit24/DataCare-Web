# START HERE

This is the entry point for anyone, person or AI session, picking up DataCare-Web. Read it top to bottom once; it
gives the whole context a single long-running Claude session had when it wrote this (30 November 2026), and points
to everything else.

---

## 1. The goal, in the owner's words

> Our end goal is to make the best jewellery web software — a SaaS. Right now we are transforming the **Lite edition**
> of our desktop jewellery software (DataCareNext) into a web version, to be used by real businesses in production.
> For now the main goal is to make the software **end-to-end compatible: similar UI/UX, working, logic and features**.
> It is not a strict rule that everything must be identical: some desktop features exist only because the desktop is
> offline (backup, refresh, licensing); those can be converted or dropped for the web — **without affecting the
> functionality, the core logic, the core working, the real business: the core calculations must stay intact.**
> Admin, plans and pricing come later.

What that means in practice (the adaptation rule — `orchestration/LITE-FINISH-PLAN.md` §1):

- **Identical to the desktop:** calculations, postings (ledger, day book, GST register, stock, outstanding), workflow
  rules and message texts, report figures.
- **May adapt for the web:** layout and styling (must work at 1366×768 and keep the desktop's fields, order and
  keyboard flow), offline-only mechanics, print layout (same content, web layout). Every adaptation is written down
  in `docs/handbook/web/desktop-adaptations.md`.
- **The desktop source is the authority:** `unified/src/csharp/DataCareNext/` (read-only). Cite `file:line`.

## 2. Where things stand (30 November 2026)

- The web app covers all **49 Lite menus**. Measured on `main`: API tests 5,629 / 5,629; browser feature suite
  1,324 / 1,351 (27 blocked, 0 failing); every Lite screen loads in under a second.
- Real desktop data (the owner's 2024-25 year, checked locally, aggregates only): Cash/Bank 289/289 vouchers post
  identically; Purchase 45/51 identical (6 deliberately unverified); Sales 189/189 post the same money.
- Replaying the whole real year through the web API (635 vouchers, 206,015 fields): Fine JV and Cash/Bank identical,
  Contra 36/37; the differences in Sales, Purchase, Sales Order and Wholesale are listed as B23–B30 and U25 in the plan.
- A desktop-vs-web audit of every menu found **5 complete, 34 with minor gaps, 10 with major gaps**, plus UI problems
  the owner saw in the demo (screens not fitting 1366×768, no initial focus, inconsistent action bars).
- **Everything that remains** — bugs, UI issues, functional gaps, owner questions, blockers — is in one plan with IDs,
  desktop evidence and sizes: [`orchestration/LITE-FINISH-PLAN.md`](orchestration/LITE-FINISH-PLAN.md).

## 3. How the remaining work runs

| Role | Tool | Does |
|---|---|---|
| **Main agent** (one) | Claude Code | Owns the plan; launches and briefs implementation sessions; reviews each PR against the desktop source; runs the verification wave; merges green, tested, in-scope PRs (owner decision D12); keeps the plan's checkboxes true; asks the owner only what is in the plan's §4 when it becomes blocking. |
| **Implementation sessions** (many, parallel) | Kiro | One work package each: one branch, one worktree, one PR. Budget about **20,000–25,000 Kiro credits** in total. |
| **Bulk workers** | OpenCode | Low-risk bulk tasks: doc and catalog updates, message-text sweeps, test hardening, screenshot reviews. |

Codex is **not** available on the new machine.

The work is cut into waves of work packages whose files do not overlap. Everything a session needs is already
written:

- the work order and item lists: [`orchestration/LITE-FINISH-PLAN.md`](orchestration/LITE-FINISH-PLAN.md);
- one ready-to-paste brief per work package: [`orchestration/lite-finish/`](orchestration/lite-finish/README.md);
- ports for parallel sessions: [`orchestration/lite-finish/PORTS.md`](orchestration/lite-finish/PORTS.md);
- dependencies and merge order: [`orchestration/lite-finish/ORDER.md`](orchestration/lite-finish/ORDER.md);
- the Data Refresh recipe per voucher family: [`orchestration/lite-finish/DATA-REFRESH-RECIPES.md`](orchestration/lite-finish/DATA-REFRESH-RECIPES.md).

## 4. First hour on the new Windows machine

1. Follow [`orchestration/SETUP-WINDOWS.md`](orchestration/SETUP-WINDOWS.md) (native Windows, PowerShell): installs,
   git settings, clone, `pnpm install`, Playwright, Docker.
2. Run its **smoke test** (one database test file, one browser module, the visual probe). If anything fails, fix that
   first — it is wave −1 in the plan.
3. Open Claude Code at the repository root. It reads `CLAUDE.md` → `AGENTS.md` → this file. Tell it: *"You are the
   main agent. Run the Lite finish plan from wave 0."*
4. The main agent starts wave 0 (three foundation packages), then wave 1 in parallel, and so on (`ORDER.md`).

## 5. Rules that never bend

- Never push to `main`, force-push, `reset --hard`, `clean -f`, or skip hooks (`--no-verify`). Stage files by name.
- One work package = one branch `agent/<wp-id>-<slug>` in its own worktree; never work in the base clone.
- Never print or copy a secret. The repository intentionally contains legacy credentials and real desktop data
  (`SECURITY-NOTICE.md`): query desktop databases for **aggregates only**, never names, phones or row dumps; tests
  run only on the isolated test database.
- The desktop source decides business behaviour; a deliberate difference is recorded, never silent.
- A claim of "done" quotes the commands and their output (`AGENTS.md`, definition of done).

## 6. Owner decisions you must not re-ask

They are in the plan's §3 (D1–D17 and later). Highlights: copy the desktop's round-off; build the linked old-gold
URD purchase; Hallmark Sale is high priority; some shops run several locations; rate-cut postings copy the desktop
exactly; licence checks wait for the SaaS admin; WhatsApp = a share button, last; Data Import = Lite Soft only;
prints = same content, web layout; keep card/UPI on cash/bank; real data and binaries stay in the repository.

## 7. Where everything is

| Need | Path |
|---|---|
| Work order (all remaining items) | `orchestration/LITE-FINISH-PLAN.md` |
| Per-package briefs, ports, order, recipes | `orchestration/lite-finish/` |
| Who does what on the three machines, how they stay in touch, setting up a new one | `orchestration/THREE-MACHINES.md` |
| Desktop vs web side-by-side lab on the laptop with the real desktop (Win(2)) | `orchestration/DESKTOP-COMPARE.md` |
| Rules for every AI tool | `AGENTS.md` (Claude Code also reads `CLAUDE.md`; Kiro reads `.kiro/steering/`) |
| Windows setup | `orchestration/SETUP-WINDOWS.md` |
| CI pipeline, local fast lane, machine sizing | `orchestration/CI.md` |
| Orchestration tooling (dispatcher, merge queue) | `orchestration/README.md`, `orchestration/PLAN.md` |
| Desktop behaviour | `unified/src/csharp/DataCareNext/`, `docs/handbook/desktop/` |
| Web architecture, engineering standards, testing | `docs/handbook/web/` |
| One menu end to end (desktop forms, web routes, status) | `docs/handbook/menu-catalog.md` (`.jsonl`) |
| Deliberate web differences | `docs/handbook/web/desktop-adaptations.md` |
| Documentation hub and register | `docs/README.md`, `docs/handbook/doc-register.md` |
| What was removed and how to restore it | `docs/archive/REMOVED.md` |
| History of the September plans (lineage only) | `docs/master-parity-plan-2026-09-29/` |
