# Removed from the tree (30 November 2026)

The owner asked for obsolete material to be removed so that the repository holds only what the remaining Lite work
needs. Nothing is lost: every path below is still in git history. Restore any of it with

    git checkout 412fd35d -- <path>

(`412fd35d` is `main` just before the removal.) Real desktop data and binaries were deliberately **kept** (owner
decision): `DataCareNext.exe`, `NextDm.exe`, `DataCareSetup/`, `DataCareSetup_extracted/`, `unified/database/`,
`extraction_output/`, `new/`, `zip_contents/`.

`docs/master-parity-plan-2026-09-29/validate_plan.py` treats a path listed here as present, so the September plan's
lineage stays checkable.

## Superseded plans and reports (root)

Replaced by `orchestration/LITE-FINISH-PLAN.md`; every open item in them had already been carried forward
(`docs/master-parity-plan-2026-09-29/lineage-register.json`).

- `FUNCTIONAL-PARITY-PLAN-2026-08-02.md`
- `PARITY-AND-GAP-REPORT-2026-08-02.md`
- `FIXES-AND-SCALED-COMPARISON-2026-08-02.md`
- `EXACT-END-TO-END-PARITY-PLAN-2026-08-29.md`
- `DESKTOP-PARITY-EXECUTION-PLAN-2026-08-30.md`
- `PARITY-GAP-ANALYSIS-2026-08-30.md`
- `REMAINING-WORK-AND-WEB-VERIFICATION-2026-08-31.md`
- `DESKTOP-PARITY-IMPLEMENTATION-PLAN-2026-09-01.md`
- `DESKTOP-VS-WEB-RICHNESS-GAP-REPORT-2026-09-01.md`
- `PARITY-EVALUATION-2026-09-28.md`
- `report.md`, `req.md`, `reflection.md`
- `.verify_masters_rbac_gst_memory.md`, `.verify_member_bullion_memory.md`, `.verify_sales_purchase_memory.md`,
  `.verify_stock_mfg_memory.md`
- `REPOSITORY-MANIFEST.md`, `ARTIFACT-MANIFEST.sha256`

## The September parity plan

- `parity-plan-2026-09-10/` — superseded by the 29 September master plan and then by the Lite finish plan. Kept in
  the tree: the evidence JSON registers that `validate_plan.py` and two sales-return journeys still read.

## Duplicates and scratch

- Root `*.rpt` (35 files) and `Report/` — byte-identical copies of `unified/reports/`, which remains.
- `extracted_code/` — identical copy of `unified/src/csharp/` (the desktop source authority, which remains).
- `DataCareNext_Source/` — VB stubs; `unified/src/vbnet/`, `unified/stubs/` — VB stubs.
- `tools/`, `extract_dotnet.py`, `extract_metadata.py` — identical copies of `unified/tools/`.
- `audit/`, `build_test/`, `analyze_coverage.py`, `build_errors.txt`, `dotnet-install.sh` — one-off scratch.
- `unified/docs/` — historical extraction notes.
- `docs/superpowers/`, `docs/WINDOWS_BUILD_GUIDE.md`, `docs/fidelity-acceptance.md`,
  `docs/next1106-target-artifacts.md`, `docs/package-parity.md`, `docs/report-md-review.md`,
  `docs/report-template-parity.md`, `docs/runtime-config-parity.md`, `docs/runtime-smoke-test.md`,
  `docs/windows-build-environment.md` — June–September working notes (the Windows setup now lives in
  `orchestration/SETUP-WINDOWS.md`).

## Paths the September plan's lineage still names

These are listed individually so `validate_plan.py` can match them.

- `parity-plan-2026-09-10/01-current-state-and-gaps.md`
- `parity-plan-2026-09-10/02-implementation-plan.md`
- `parity-plan-2026-09-10/03-verification-and-release.md`
- `parity-plan-2026-09-10/08-plan-reverification.md`
- `parity-plan-2026-09-10/11-current-completion-review.md`
- `parity-plan-2026-09-10/12-execution-addendum.md`
- `parity-plan-2026-09-10/44-implementation-progress-x15-2026-09-29.md`
- `parity-plan-2026-09-10/45-implementation-progress-eval-defects-2026-09-29.md`
- `parity-plan-2026-09-10/46-implementation-progress-x16-2026-09-29.md`
- `parity-plan-2026-09-10/47-implementation-progress-n18-2026-09-29.md`
- `parity-plan-2026-09-10/48-implementation-progress-n19-2026-09-30.md`
