# Two machines, one plan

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

Updated by the Mac QA lead whenever its work changes; last update 2 December 2026, 00:45 IST. **Windows does not start
anything listed here.** The Mac runs at most 4 Kiro sessions at a time (scheduler), reviews every Windows PR (spec
review posted as a PR comment) and re-tests merged work as an operator.

| Package / task | State on the Mac | PR | Next step |
|---|---|---|---|
| **CI red 00:00-05:30 IST** (tag-stock lifecycle/reverse, purchase-report register net fail after midnight IST; suspected UTC vs business-clock date) | Kiro (Opus) reproducing and fixing the root cause | coming | merge first; see *Blockers* |
| voucher-shell Fine Jv case (main red after #365 + #369) | fixed in the test | #385 | merge when the midnight fix is in |
| WP-C1F new-year stock and P&L, Lock Date box, Year Create defaults | review fixes running | #370 | merge when green |
| WP-X2F help on every lookup, blank Enter in mandatory pickers | review fixes running; Win(2) B203, U200, U201 next round | #376 | merge when green |
| WP-V1F Cash/Bank follow-ups | review fixes running; Win(2) B204, U202-U204, U211, U213-U215, U218 next round | #377 | merge when green |
| WP-R1 Ledger, Stock, Tag Stock reports | reviewed, fix queued | #378 | fix round |
| WP-C3 Data Backup restore | reviewed, fix queued | #379 | fix round |
| WP-R3 Cash Bank report, GST prints | reviews queued | #382 | review, fix |
| WP-T4F (B129, Win(2) U221), WP-M1G (K5 B137-B139, U130-U134; Win(2) B200-B202, U205-U208) | claimed | #381 | start after #381 merges |
| WP-V2G Contra/Fine Jv Win(2) follow-ups (U212, U214, U216, U217) | queued | — | start |
| Operator QA, re-tests of merged packages | between the above | — | after each merge |

## Blockers and help wanted

Either machine adds a line here (and on the affected PRs) when something it owns blocks the other, or when it wants
help. The owner of the line removes it when solved.

| Since | From | Blocker / request | Status |
|---|---|---|---|
| 2 Dec 00:30 IST | Mac | **CI fails after midnight IST** on browser cases that compare report figures (tag-stock lifecycle/reverse, purchase-report register net) — on every PR, Windows' too, until the fix merges (or after 05:30 IST). Do not chase these in Windows PRs; re-run the failed shard after the fix merges. | Mac fixing (Kiro), PR to follow |
| 2 Dec 00:45 IST | Mac | Windows: when a Mac review comment arrives after you merged, the open items become plan rows (e.g. B129 from #360) — please glance at the latest Mac comment before merging. | standing |

## Windows status board

Updated by the Windows main agent whenever its work changes; last update 2 December 2026, 13:25 IST. **The Mac does
not start anything listed here**: each package has a running Kiro session, local work, or an open PR. Anything not
listed, and every package marked **(Mac)** in the wave table, is free for the Mac.

| Package | State on Windows | PR | Next step |
|---|---|---|---|
| WP-D1 Data Refresh Account (purchase, sales, returns) | **merged** 2 Dec 09:04 (d24d7d37). G45 return checks stay open (they compare against the web writer until WP-T1/WP-T2 align the return writers) | #373 | done |
| WP-T2 Sales Return | **merged** 2 Dec (977cf017) | #355 | done |
| WP-M2 Tag Opening, Only Tag Entry, Tag Cancel, Stock Adjust | **merged** 2 Dec (e55f7acf) | #359 | done |
| WP-T1 Purchase, Purchase Rtn | Mac review answered (B130, U31, U102 Purchase half done); held for B06 (blank-tag numbering must follow NewTagNo, TR_PURC.cs:11177) and B42 (Purc_Rtn_Ledr layout) | #362 | re-review |
| WP-T3 Sales, Sales Order | review fixes and Mac review in progress; also U209, U210, U102 (Sales half) | #372 | re-review |
| WP-V3 Approval Isu, Approval Rtn | follow-ups and Mac items in progress | #371 | merge when green |
| WP-R2 RP_ALL reports | **merged** 2 Dec 13:19 (4e1394d2). G61 (HuId print) and the Purchase Print PDF stay open | #374 | done |
| WP-T5 Hallmark Sale | Mac review round queued | #375 | re-review |
| WP-D2 Data Refresh Account (order cancel, sales order, wholesale, ...) | **merged** 2 Dec (ed758309). Second round in progress on a new branch: B44 (Wh Sales Rtn writer posts the party on the wrong side) and the G59 real-year replay | #392; next PR pending | open PR |
| WP-P1 Print content parity | in progress, branch pushed; B132-B136 included | PR pending | open PR |
| WP-T3B Sales Order (split from WP-T3: B210, B212, U222, G06, G07, G18) | queued; starts when a Windows session frees | none yet | start |
| WP-T2F Sales Return follow-up (B211, B214, G202) | queued; starts when a Windows session frees | none yet | start |
| WP-M2F Tag Cancel / Stock Adjust follow-up (B143, U227-U231, U233) | queued after WP-T2F | none yet | start |
| WP-R2F RP_ALL follow-up (U236, G61 HuId print) | queued after WP-M2F | none yet | start |
| WP-P2 WhatsApp share | not started (after WP-P1) | none yet | start after WP-P1 |

**Paused from 13:05 IST on 2 December:** the Windows Kiro account reached its monthly usage limit. Every session above is stopped where it was and resumes when a new account is added; nothing listed is released to the Mac.

On 2 December an automatic Windows Update rebooted the Windows machine at 04:23 IST, and a second incident stopped
six sessions at about 08:50. All work was in the worktrees and every session has been resumed; expect pushes from
about 09:30 IST.

**Free for the Mac** (Windows will not start them): the follow-ups the plan assigns to merged packages and not listed
above. These are WP-M1 (B137-B139, B200-B202, U130-U134, U205-U208; claimed as WP-M1G), WP-X2 (B203, U200, U201),
WP-V1 and WP-V1F (B204, U202-U204, U211, U213-U215, U218), WP-V2F (U212, U214, U216, U217) and WP-T4F (B129). Waves
2-3 already claimed by the Mac (WP-R1, WP-R3, WP-D3, WP-C3) are also free for it.
