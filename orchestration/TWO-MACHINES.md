# Two machines, one plan

Written 1 December 2026. Two machines work on the Lite finish at the same time:

| Machine | Who runs there | Role |
|---|---|---|
| **Windows** (64 GB, native) | Claude Code **main agent**, Kiro implementation sessions, OpenCode workers | Builds: runs the waves of [`LITE-FINISH-PLAN.md`](LITE-FINISH-PLAN.md), one work package per Kiro session, reviews and merges code pull requests (D12). |
| **Mac** (8 GB) | Claude Code **QA lead**, up to 3 Kiro **testers** | Finds and verifies: uses the app as a shop would on a running stack, compares every behaviour with the desktop source, writes findings into the plan, and re-tests each work package after it merges. |

A third machine, **Win(2)**, runs the real desktop next to a local web install and compares them side by side; it
files findings only ([`DESKTOP-COMPARE.md`](DESKTOP-COMPARE.md)).

The machines never talk directly. **GitHub is the only channel**: the plan file is the shared state, pull requests
are the messages.

## Who works on what now

Updated 2 December 2026, 00:30 IST. **One package, one machine.** Before starting anything, fetch `main` and check this
table; a package not listed here is free only after a claim PR. Rows from the Win(2) comparison go to the package that
owns the screen.

| Package | Machine | Status |
|---|---|---|
| WP-A1, WP-A2, WP-X1, WP-X2, WP-X3, WP-M1, WP-V1, WP-V2, WP-C1, WP-T4 | done | merged |
| WP-X1F, WP-M1F, WP-V2F, WP-A2F, WP-D3 | Mac | merged |
| WP-T1 (#362), WP-T2 (#355), WP-T3 (#372), WP-M2 (#359), WP-V3 (#371), WP-R2 (#374), WP-D1 (#373), WP-T5 (#375) | **Windows** | open PRs — finish the Mac review items and merge; no new packages until these are merged |
| WP-P2 (WhatsApp share, D6) | **Windows** | after the open PRs |
| WP-C1F (#370), WP-X2F (#376), WP-V1F (#377), WP-R1 (#378), WP-C3 (#379), WP-R3 (#382) | **Mac** | open PRs in review/fix rounds |
| WP-D2, WP-P1 (taken over from Windows), WP-T4F, WP-M1G, WP-V2G (Contra/Fine Jv follow-up of WP-V2F) | **Mac** | starting |
| Desktop vs web comparison (DESKTOP-COMPARE.md) | **Win(2)** | running; files rows B200+/U200+/G200+ |
| Wave 4 verification (plan §12) | all three | after the open PRs merge: Win(2) side by side, Mac operator QA, Windows automated suites |

Win(2) rows land on the owning package: Windows packages pick up theirs in their open PRs (the Mac notes them on the PR),
Mac packages in their next round.

## Who owns what

| Thing | Windows main agent | Mac QA lead |
|---|---|---|
| Code under `web/` | owns (through work packages) | does not change it |
| Code pull requests | reviews, merges its own | reviews and merges only the PRs of packages it claimed (D12: in scope, CI green, local tests run) |
| `LITE-FINISH-PLAN.md` | ticks items, edits WP rows, records decisions | adds new finding rows and adds their IDs to WP "Closes" lists |
| `lite-finish/` briefs | regenerates when it changes WP rows | regenerates after adding findings |
| Docs-only plan PRs (`docs(plan): qa …`) | may merge them when green | opens them; merges its own when green (D12) |

A Mac plan PR only **appends** rows at the end of a table and **appends** IDs to a WP's Closes list, so it merges
cleanly with Windows edits. If it does conflict, the Mac rebases; the Windows side never waits for it.

## Finding IDs: separate ranges

Both machines add rows, so they take IDs from separate ranges and never collide:

| Machine | Bugs | UI/UX | Gaps | Cross-cutting |
|---|---|---|---|---|
| Windows (and anything already in the plan) | next free below B100 | below U100 | below G100 | below X100 |
| Mac QA | **B100–B199** | **U100–U199** | **G100–G199** | **X100–X199** |
| Win(2) comparison lab ([`DESKTOP-COMPARE.md`](DESKTOP-COMPARE.md)) | **B200–B299** | **U200–U299** | **G200–G299** | **X200–X299** |

The brief generator (`orchestration/tools/gen-lite-briefs.py`) accepts three-digit IDs.

## The loop

1. **Mac finds.** QA runs business flows menu by menu and writes rows with desktop citations, size and the owning WP
   (or a new WP when the fix is shared). Rows marked **High** are also listed in the PR body.
2. **Windows builds.** The main agent picks the rows up through the normal waves. A finding for a WP that already
   merged gets a small follow-up PR on that WP's files.
3. **Mac verifies.** After a WP merges, QA re-tests its screens on `main` as an operator. Pass → a line in plan §2.
   Fail → a new Mac-range row naming the WP and the merged PR.
4. **Wave 4** (verification) is shared: Windows runs the automated suites, the Mac runs the operator pass.

## Claiming work on the other machine

When the Windows queue is long, the Mac may implement a small, self-contained package. To avoid two sessions on the
same files, it first claims it: a docs PR that adds `(Mac)` after the WP id in the wave table, merged before any code
is written. Windows skips claimed packages. Claimed packages are marked **(Mac)** in the plan's wave table.

Claimed on 1 December 2026 (Windows had pushed nothing for 9 hours; the Mac sessions use Kiro on the Mac):

| Package | Items | Why the Mac |
|---|---|---|
| WP-X3 | B37, B41 (dates/times shifted by UTC vs local) | high, small, shared helper |
| WP-X1F | B100 (tax resolved by rate stops billing) | follow-up of merged WP-X1 |
| WP-V2F | B108, B109, U107, U108 (Contra/Fine Jv) | follow-up of merged WP-V2 |
| WP-M1F | B110, U109, U111, U104 part (Party Opening, Address, Daily Rate) | follow-up of merged WP-M1 |
| WP-A2F | B121, U100, U101 (shared Date Enter, messages at the top, F-key strip) | follow-up of merged WP-A2 (claimed 1 Dec, 13:00) |
| WP-V1F | B117, B118, U116, U117, U122 (Cash/Bank follow-ups from the Mac verification) | follow-up of merged WP-V1 (claimed 1 Dec, 13:00) |
| WP-X2F | B127, U125 (help everywhere, blank Enter in mandatory pickers) | follow-up of merged WP-X2 (claimed 1 Dec, 13:20) |
| WP-C1F | B125, B126, U123, U124 (new-year stock and P&L, Lock Date box, Year Create defaults) | follow-up of merged WP-C1 (claimed 1 Dec, 13:20) |
| WP-D2, WP-P1 | Data Refresh for orders/wholesale; print parity incl. B132-B136 | taken over from Windows on 1 Dec 23:00 (claimed 16:00, not started) so Windows can finish its 8 open PRs |
| WP-T4F | B129 | follow-up of merged WP-T4 |
| WP-M1G | B137-B139, U130-U134 | follow-up of merged WP-M1 (K5 masters) |

Windows continues the wave-1 order from WP-X2 onwards and skips these.

**Split for the remaining work (owner goal: finish in about 24 hours from 1 December 2026, 12:00 IST):**

| Machine | Packages |
|---|---|
| Windows | the rest of wave 1: WP-X2, WP-V1, WP-M2, WP-T1, WP-T2, WP-T4, WP-V3, WP-T3, WP-T5 (writers and screens); from 1 December 13:00 IST also WP-R2, WP-D1, WP-D2, WP-P1, WP-P2 (claimed by Windows: its wave 1 is fully running and the Mac had not started them; they start before their dependencies merge and rebase, ORDER.md) |
| Mac | waves 2-3: WP-R1, WP-R3, WP-D3, WP-C3 (restore part; the Lite Soft import still needs K02); continuous operator QA and re-test of every merge |

The Kiro rate limit is per account: if both machines use the same Kiro account, keep the total at about 3-4 concurrent
sessions (the Mac hit "sending requests faster than your rate limit allows" with four).

## Running the stack on the Mac

One shared stack (8 GB cannot hold one per tester): a disposable database (`PARITY_TEST_PROJECT=dc-qa
PARITY_TEST_PORT=55460 node scripts/parity-test-env.mjs`), the built API on port 4000 with `NODE_ENV=development
SEED_DEMO=1` and a `DEMO_PASSWORD`, and the web app (`pnpm build` + `pnpm start`, `API_ORIGIN=http://127.0.0.1:4000`)
on port 4001. Testers prefix their masters with their lane id (`K1 …`) so they do not collide. Secrets stay in
`~/dc-qa/` on the Mac, never in the repository.
