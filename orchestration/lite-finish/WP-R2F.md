# WP-R2F — RP_ALL reports follow-up (after merged WP-R2)

Split from WP-R2 by the Windows main agent on 2 December 2026 to run in parallel. The plan is the source of truth; if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-r2f-rp-all-follow-up` (own worktree, from `origin/main`) |
| Port slot | `PARITY_TEST_PORT=56010`, `PARITY_API_PORT=56011`, `PARITY_WEB_PORT=56012`, `PARITY_TEST_PROJECT=wp-r2f` |
| Files you own | `modules/reports/rpAll*`, the HuId Report and RP_ALL report pages, their tests |
| Closes | U236, G61 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

WP-R2 merged on 2 December (#374) with G61 (HuId print) left open. Also confirm with the desktop source whether Purchase Report has a PDF print (the owner asked); implement it if the desktop has one, else say so in the PR.

The rows as they stand in the plan (read the full row there, with its evidence):

- | [ ] U236 | **HuId Report: Pcs and its Total print with three decimals (`1.000`, `3.000`); the desktop grid shows whole numbers.** Desktop `GridView1` shows stored values and sums Qty and Pcs with format `{0}` (`RP_HUID.cs:2068-2078`): Pcs `1`, footer `2` (`C7-huid-stocktag-year-desk.png`). Web: `reports/huid/HuidGrid.tsx:19-27` prints every value as the server returns it, so the numeric(x,3) Pcs column reads `1.000` and the total `3.000`, like a weight. Show Pcs (and Qty) as whole numbers in the grid and its Total row; the weight columns keep the stored three-decimal scale (web-wide weight format, D19). Verify: HuId Report, In Tag, three tags: Pcs 1, 1, 1 and Total 3. Evidence: [WIN2-BATCH-5 #c7](compare/findings/WIN2-BATCH-5.md#c7)-10 (`C7-huid-stocktag-year-desk.png`, `C7-r2-huid-in-tag-web.png`) | S | WP-R2 (follow-up) |
- | [ ] G61 | Approval Rpt / HuId | Split from G58 (WP-R2). (1) Approval Rpt printed decimals: `extraction_output/rpt_xml/Apr*.xml` carry no number format and the `.rpt` files are binary (Q08), so the web prints 3/2/0 places (D19) and the browser case `output.numeric-display-precision` stays blocked until a desktop run (K04). (2) HuId print: BtnPrint stages TAG_STOCK_PRINT and opens TagHuIdRpt (RP_HUID.cs:2189-2240): groups PR_CODE then GR_CODE, TagNo, Pcs, Gr Wt, Net Wt, HuId1-4 with their weights, group and product "TOTAL :" and a report total (TagHuIdRpt.xml); the web HuId export prints the screen grid instead. | S | WP-R2 |

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55760'; $env:PARITY_API_PORT='55761'; $env:PARITY_WEB_PORT='55762'; $env:PARITY_TEST_PROJECT='wp-r2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55761"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-R2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-R2F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-R2F.md (this brief) first.
Work only in this worktree on branch agent/wp-r2f-rp-all-follow-up.
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour; tick a plan row only when it is fully done and tested.
Do not edit files owned by other work packages; if you must, keep the change minimal and say so in the PR.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
