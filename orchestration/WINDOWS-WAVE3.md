# Windows session brief (20 Dec 2026): the live Lite desktop + real data

You are the Windows lane of the DataCare desktop Lite -> web rebuild (repo yaxit24/DataCare-Web). The Mac
session builds and merges the rest; you do what only the live desktop and the real databases can settle.
Main is at 296/327 plan rows (90.5%). Plan: orchestration/LITE-FINISH-PLAN.md (read each row in full).

## Rules (same as the Mac)
- Desktop is the authority: copy the desktop by default; only architecture changes (web, one DB for all years,
  no offline-only mechanics), each recorded in docs/handbook/web/desktop-adaptations.md.
- Never push to main, never force-push, no reset --hard / clean -f / --no-verify. Branch `agent/win-...`, stage by name.
- Real customer data never goes into commits. Local replay is fine; commit only aggregates (counts, totals, match %).
- Plan row IDs you add: 200+ range (Mac uses 100-199). Tick a row only with evidence (desktop citation or desktop
  screenshot in orchestration/compare/evidence/, plus a test).
- CI static gates to run before pushing (web/): pnpm typecheck:tests; pnpm --filter @datacare/api build &&
  node scripts/check-kernel-conformance.mjs (core round()/toIsoDate/formatDesktopDate only, never Math.round);
  pnpm docs:refs; pnpm advisories; pnpm runtime:check; pnpm register:check; node scripts/generate-edition-table.mjs --check;
  node scripts/check-size-budget.mjs (never raise a ceiling: extract); node scripts/check-browser-test-coverage.mjs
  --base origin/main --head HEAD; prettier; python3 docs/tools/docs_check.py; python3 docs/master-parity-plan-2026-09-29/validate_plan.py.
- Route count in web/apps/api/test/routePolicy.test.ts = main's count + routes you add.
- Open a PR per package; the Mac's merge bot merges green PRs. Commit trailer + PR footer as usual.

## Do NOT touch (Mac is working on these now)
Voucher Number hooks (lib/useNextVoucherNo, lib/useSaleNextNumber) and feature-test voucher fills; screen layout /
action bar / date inputs / first focus (U02 U04 U08 U102 U104); Data Refresh Old Field verdicts (G48); open PRs
#445 #449 #452 #454.

## Your work, in order
1. Real-data rows (replay Next24/Next25 .mdf/.BAK from DataCareSetup_extracted/DataCareNextS/SqlData/ or the owner's
   live DB): B26 (part 1: replay oracle's linked-purchase step; OLD_GL/OLD_GL_AMT), B29, B42, G45, G49, G59, G61, G109.
2. G47 Stock repair (merged #448, switched OFF by D11): run the stock check against a real year; when it shows no
   `differs` for an area, add that area to STOCK_REFRESH_VERIFIED with the replay evidence (aggregate only).
3. Desktop confirmations raised by Mac agents (answer each in its plan row with a screenshot):
   - U225 Approval Isu TagNo help: does the first `N` (untagged) row appear? (depends on the MAIN_STOCK row the
     desktop writes for a tag-less Stock Adjust line, TR_TAG_CAN.cs:5115-5200 / TR_APR_ISU.cs:4750-4762).
   - G111 Silver Hz print JmUdFineSlHz: are rows with no item kept by `{ITEM_MAST.IT_TYPE} <> 'G'`?
   - G114 GST (T book) exchange credit note SalesRtnA4Gst: only returned lines, or issue lines too?
   - B44 Wh Sales Return legs with CO_SET.TRAD_FINE = N vs Y (one-sided fine leg 11/13 on N).
   - B144 Wh Sales approval import: does the desktop copy KR_TOUCH, KR_WEST_PRC, KR_FINE, BAG_WT, LBR_PRC?
4. Owner/hardware: G29 (label printer), G30 (master-list print layouts + SafeStkRpt), G43.
5. Final side-by-side QA of every Lite menu (49) at 1366x768 against the web (main), recording each difference as a
   new plan row (B2xx/U2xx/G2xx) with desktop screenshot + web screenshot; this is the "is it done" check.

Report each package as a PR: rows done/open with the reason, tests, evidence paths.
