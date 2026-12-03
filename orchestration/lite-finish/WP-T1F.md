# WP-T1F — Purchase / Purchase Rtn follow-up (after WP-T1, PR #362)

Split from WP-T1 by the Windows main agent on 2 December 2026 to run in parallel. The plan is the source of truth; if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t1f-purchase-follow-up` (own worktree, from `origin/main`) |
| Port slot | `PARITY_TEST_PORT=56020`, `PARITY_API_PORT=56021`, `PARITY_WEB_PORT=56022`, `PARITY_TEST_PROJECT=wp-t1f` |
| Files you own | `modules/purchase/*`, `txn/purchase*`, `txn/purchase-return`, their tests |
| Closes | B205, B207, U219, U220, G200 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

Start from main after PR #362 merged. Also take every WP-T1 row that is still unticked on main after #362 merged, except B42 (Purc_Rtn_Ledr layout; it needs the real-year replay under D11 and stays open). B205 (labour by L Type) shares the calculation with the Sales twin B120, owned by WP-T3: change the shared helper only in a backward-compatible way and say so in the PR. B207 asks to verify on the June 2026 desktop source first.

The rows as they stand in the plan (read the full row there, with its evidence):

- | [ ] B205 | **Purchase labour ignores the line's L Type and always charges on Net weight.** The web Making/g cell maps to `per_gram` → 'N' (`labourDesktop.ts:199-200`, `purchase.ts:831`), so 12 × 123.45 = 1,481. The desktop line L Type comes from `MsLbrType` = CO_SET.LBR_TYPE (blank → 'G', `MS_OPNCOMP.cs:664, :733-735`; `TR_PURC.cs:6506`); G charges on Gross (`TR_PURC.cs:7449-7463`: G = GrWt, N = NetWt + GhtWt) → 12.345 × 123.45 = **1,524**. DB: web 041/00005 LBR_TYPE `N` 1,481.00; desktop 041/00004 `G` 1,524. Verify: item 999, Gr 12.345, Oth 0.345, Net 12, rate 6,012.5, labour 123.45 → PR_DETL LBR_TYPE 'G', LBR_AMT 1,524, TOT 67,613; PR_DATA TOT 69,641. **High** (purchase cost and ledger). | Win(2) compare 1 Dec (C2-01): SQL both sides | S–M | WP-T1 |
- | [ ] B207 | **(verify on the 2026 desktop) Purchase bill discount: web AC_DATA debits Purchase net − discount and writes no discount legs.** The source credits the party TOT + DISC (key 01), debits Purchase NET_AMT (09) and adds party Dr / book slot-5 Cr for the discount (keys 27/28) (`Ac_Ledr.cs:377, :414, :462-464`); web `purchasePosting.ts:52-66` debits 570,200 and has no discount pair, while the web's own ROJ_MEL for the same voucher shows Purchase 571,200 + DISCOUNT Cr 1,000 — the web ledger and day book disagree. Not seen on the old 2020 desktop build (it lacked these rows too); confirm on the Jun 2026 desktop before fixing. Verify: purchase with discount 1,000 → AC_DATA Purchase Dr = NET_AMT, discount pair present, ledger = day book. High if confirmed. | Win(2) compare 1 Dec (C2 verifier, from source) | S | WP-T1 |
- | [ ] U219 | **Purchase: Enter after Supplier walks extra boxes instead of entering the grid.** On `main` the header is VchNo → Date → Ref No (bound to the bill no) → Supplier as on the desktop (fixed by #369); after Supplier the web walks Name → a second Bill No box → Tax % → Discount → Inter-state (a select that ignores Enter), the desktop goes straight to the item grid (`TR_PURC.cs:14441-14473, :15664`; web `purchase/page.tsx:370-377, :438-478`). Remove the duplicate Bill No box. Verify: Supplier `100206` Enter → focus on Item, line 1. Medium. | Win(2) compare 1 Dec (C2-05) | S | WP-T1 |
- | [ ] U220 | **Purchase item row: Oth Wt and L Type cells missing, West % / Labour Amt off the Enter path, no live totals panel** (purchase twin of U209). West % and Labour Amt exist only in the collapsed "Item row N desktop fields"; Oth Wt is missing (ITM_OTH_WT saved 0 vs desktop 0.345); no Net/Disc/Tax/Tcs/Rof/Total panel beside the grid (`PurchaseEntryForm.tsx:126-161, :531-544`). Verify: the B205 line shows Oth Wt and L Type in the Enter path and Tax 2,028.39 / Total 69,641 without scrolling. Medium. | Win(2) compare 1 Dec (C2-06) | M | WP-T1 |
- | [ ] G200 | Purchase | **No tag grid on the plain Purchase screen** (generated Tag No, Counter, HuId …; `TR_PURC.cs:13149-13168, :13297-13396`). The API already writes BAR_DETL for tag lines (`purchase.ts:1380`) and Purchase HM creates tags, so the gap is screen-side. (An empty tag row → WITH_STOCK 'N' is source behaviour.) Verify: 2 tag rows → 2 BAR_DETL and 2 MAIN_STOCK rows with generated numbers. Win(2) C2-07. | M | WP-T1 |

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55640'; $env:PARITY_API_PORT='55641'; $env:PARITY_WEB_PORT='55642'; $env:PARITY_TEST_PROJECT='wp-t1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55641"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T1F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T1F.md (this brief) first.
Work only in this worktree on branch agent/wp-t1f-purchase-follow-up.
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour; tick a plan row only when it is fully done and tested.
Do not edit files owned by other work packages; if you must, keep the change minimal and say so in the PR.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
