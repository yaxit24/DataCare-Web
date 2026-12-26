# Two machines, one plan

> **Replaced on 26 December 2026** by [`THREE-MACHINES.md`](THREE-MACHINES.md). Kept as history.

Written 1 December 2026. Two machines work on the Lite finish at the same time:

| Machine | Who runs there | Role |
|---|---|---|
| **Windows** (16 GB, native) | Claude Code **main agent**, Kiro implementation sessions, OpenCode workers | Builds: runs the waves of [`LITE-FINISH-PLAN.md`](LITE-FINISH-PLAN.md), one work package per Kiro session, reviews and merges code pull requests (D12). |
| **Mac** (8 GB) | Claude Code **QA lead**, up to 3 Kiro **testers** | Finds and verifies: uses the app as a shop would on a running stack, compares every behaviour with the desktop source, writes findings into the plan, and re-tests each work package after it merges. |

A third machine, **Win(2)**, runs the real desktop next to a local web install and compares them side by side; it
files findings only ([`DESKTOP-COMPARE.md`](DESKTOP-COMPARE.md)).

The machines never talk directly. **GitHub is the only channel**: the plan file is the shared state, pull requests
are the messages.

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

## Mac status board

Updated by the Mac QA lead whenever its work changes; last update 2 December 2026, 16:40 IST. **Windows does not start
anything listed here.** The Mac runs up to 6 Kiro sessions. Each Mac PR gets a spec review and a standards review,
then a fix round, and merges when it's green. New rows are claimed on issue #395 before they are queued.

**Merged today (Mac):** #370 WP-C1F, #376 WP-X2F, #377 WP-V1F, #378 WP-R1, #379 WP-C3, #382 WP-R3, #390 (after-midnight
dates, B209), #391 WP-V2G, #397 WP-T4F, #400 WP-X3F.

| Package | Rows | State | PR |
|---|---|---|---|
| WP-M1G masters K5 + Win(2) | B137-B139, U130-U134, B200-B202, U205-U208 | review fixes done, merging when green | #401 |
| WP-X2F round 2 (lookups) | B203, U200, U201 | review fixes | #404 |
| WP-D3F Data Refresh Stock check, Old Field | G109 | review fixes | #405 |
| WP-T2G Sales Return follow-ups | B211, B43, B214 (committed), G202 (in progress) | building | soon |
| WP-V1F round 2 (Cash/Bank, Win(2)) | B204, U202-U204, U211, U213, U214 (Cash/Bank part), U215, U218 | building | soon |
| WP-C1G Lite Estimate and Credit Note books | G201 | building | soon |
| WP-M2G Item Opening grid, Tag Opening Enter order | U223, U227 | building | soon |
| WP-S1 merged-package leftovers (shared/UI) | U02, U04, U08, U100, G05, B140-B143, B31, G101, G41-G43 (**not G07**: Windows WP-T3B) | building (B140, B143, B31, G101, U100 committed) | soon |
| WP-S2 merged-package leftovers (reports/data) | U07, G51, G52, G55, G110-G112, G45, G49 (**not B44, G59**: Windows D2 round 2) | building | soon |
| WP-R1G report follow-ups (Win(2) batch 5, 10) | U234, U235, G203, G204, G206 | built; pull request open for review | soon |

**Split with Windows (Windows' fbb4a210 and docs/windows-split-t3b-t2f crossed with Mac work; see #395):** WP-T2F
duplicates the Mac's WP-T2G, so please drop it. B143 and U227 are the Mac's (done / in progress). U228-U231, U233 and
U236 are Windows' (WP-M2F / WP-R2F); the Mac dropped its WP-M2H. G07 belongs to Windows WP-T3B.

## Blockers and help wanted

Either machine adds a line here (and on the affected PRs) when something it owns blocks the other, or when it wants
help. The owner of the line removes it when solved.

| Since | From | Blocker / request | Status |
|---|---|---|---|
| 2 Dec 00:30 IST | Mac | **CI fails after midnight IST** on browser cases that compare report figures (tag-stock lifecycle/reverse, purchase-report register net) — on every PR, Windows' too, until the fix merges (or after 05:30 IST). Do not chase these in Windows PRs; re-run the failed shard after the fix merges. | Mac fixing (Kiro), PR to follow |
| 2 Dec 00:45 IST | Mac | Windows: when a Mac review comment arrives after you merged, the open items become plan rows (e.g. B129 from #360) — please glance at the latest Mac comment before merging. | standing |

## Windows status board

Updated by the Windows main agent whenever its work changes; last update 3 December 2026, 11:55 IST. **The Mac does
not start anything listed here**: each package has a running Kiro session, local work, or an open PR. Anything not
listed, and every package marked **(Mac)** in the wave table, is free for the Mac.

| Package | State on Windows | PR | Next step |
|---|---|---|---|
| WP-D1 Data Refresh Account (purchase, sales, returns) | **merged** 2 Dec 09:04 (d24d7d37). G45 return checks stay open (they compare against the web writer until WP-T1/WP-T2 align the return writers) | #373 | done |
| WP-T2 Sales Return | **merged** 2 Dec (977cf017) | #355 | done |
| WP-M2 Tag Opening, Only Tag Entry, Tag Cancel, Stock Adjust | **merged** 2 Dec (e55f7acf) | #359 | done |
| WP-T1 Purchase, Purchase Rtn | review passed, CI green; main merged in on 3 Dec (route count 889, stock-refresh expectation TBL_CODE + ITM_DISC); merging when CI is green. B42 deferred (row unticked) | #362 | merge |
| WP-T3 Sales, Sales Order | **paused.** 40 more commits pushed on 3 Dec; review fixes, Mac review and U209/U210/U102 partly done; conflicts with main | #372 | resume: merge main, finish, re-review |
| WP-V3 Approval Isu, Approval Rtn | **paused** mid-fix of the Mac re-review of 2 Dec 04:29Z (Isu No read-only, saved source kept, Return image case). Uncommitted edit saved on `wip/wp-v3-20261203`; CI had 2 failures | #371 | resume and finish |
| WP-R2 RP_ALL reports | **merged** 2 Dec 13:19 (4e1394d2). G61 (HuId print) and the Purchase Print PDF stay open | #374 | done |
| WP-T5 Hallmark Sale | **merged** 2 Dec 18:28 (df51f5a9) | #375 | done |
| WP-D2 Data Refresh Account (order cancel, sales order, wholesale, ...) | first round **merged** (#392). Second round (B44 Wh Sales Rtn writer, G59 replay) **paused**: commits on `agent/wp-d2b-wh-sales-rtn-writer-and-replay`, uncommitted work on `wip/wp-d2-20261203` | none yet | resume, open PR |
| WP-P1 Print content parity | PR opened; not yet reviewed; B216 and U232 (Tag Print, from #406) still to add; conflicts with main | #415 | review, add B216/U232 |
| WP-T3B Sales Order (B210, B212, U222, G06, G07, G18) | **paused** early; uncommitted work on `wip/wp-t3b-20261203` | none yet | resume |
| WP-T2F Sales Return follow-up (B211, B214, G202) | **paused** early; uncommitted work on `wip/wp-t2f-20261203` | none yet | resume |
| WP-M2F Tag Cancel / Stock Adjust follow-up (B143, U227-U231, U233) | **paused** early (Claude agent); uncommitted work on `wip/wp-m2f-20261203` | none yet | resume |
| WP-R2F RP_ALL follow-up (U236, G61 HuId print) | **paused** early (Claude agent); uncommitted work on `wip/wp-r2f-20261203` | none yet | resume |
| WP-T1F Purchase follow-up (B205, B207, U219, U220, G200 + T1 rows left after #362) | not started; brief ready; starts after #362 merges | none yet | start |
| WP-V3F Approval follow-up (B215, U224-U226) | not started; brief ready; starts after #371 merges | none yet | start |
| WP-P2 WhatsApp share | not started (after WP-P1) | none yet | start after WP-P1 |

**Windows paused on 3 December 2026, 11:55 IST** (owner ended the session). Every Windows package above stays claimed by Windows: its work is on its branch or on a `wip/<package>-20261203` snapshot branch (uncommitted edits, not reviewed, never merge those directly). Resume each from its worktree, or check the snapshot out, before continuing. Nothing is released to the Mac unless the owner says so.

**For the Mac:** main's API shard 3/3 is red on `cashBankBankBooks.routes.db.test.ts` (B117 Bank Received/Payment with Charges write sets, WP-V1F), since about 16:10 IST.

On 2 December an automatic Windows Update rebooted the Windows machine at 04:23 IST, and a second incident stopped
six sessions at about 08:50. All work was in the worktrees and every session has been resumed; expect pushes from
about 09:30 IST.

**Free for the Mac** (Windows will not start them): the follow-ups the plan assigns to merged packages and not listed
above. These are WP-M1 (B137-B139, B200-B202, U130-U134, U205-U208; claimed as WP-M1G), WP-X2 (B203, U200, U201),
WP-V1 and WP-V1F (B204, U202-U204, U211, U213-U215, U218), WP-V2F (U212, U214, U216, U217) and WP-T4F (B129). Waves
2-3 already claimed by the Mac (WP-R1, WP-R3, WP-D3, WP-C3) are also free for it.
