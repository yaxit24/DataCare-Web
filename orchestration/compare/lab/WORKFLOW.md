# Win(2) cross-module workflow QA (from 21 Dec 2026): read with LAB.md and FINALQA.md

Menu-by-menu QA (FINALQA.md, lanes Q1-Q6) proves each screen. This lane proves the **business workflows across
menus** behave the same on the web as on the Lite desktop: the same chain of operator actions must leave the same
books, stock, outstanding and reports. Only architectural differences are allowed (web, one DB for all years, no
offline-only mechanics), each recorded in `docs/handbook/web/desktop-adaptations.md`.

Run each chain **identically on both apps** (same parties, items, weights, rates, money; dates inside each app's year:
desktop 2023-24, web 2026-27), through the GUIs as an operator (keyboard, real buttons), with your own lane-prefixed
masters (e.g. party `W1 KAPADIA`, item rate from the day's Daily Rate). After **every step** compare, by SQL on both
sides (`scripts\sql-desktop.ps1`, `scripts\sql-web.cjs`): the voucher rows, AC_DATA legs, ROJ_MEL_DATA, MAIN_STOCK /
BAR_DETL / tag status, BILL_OS / outstanding, and at the end the **reports** on both screens (Ledger Report of each
party and of cash/bank/sales/purchase/GST accounts, Stock Report, Tag Stock, Sales/Purchase reports, Gst Report,
Cash Bank, Order/Approval reports). The two apps start from different data, so compare **deltas** (report before vs
after the chain) and the rows the chain wrote, not absolute totals.

Chains (do them in order; stop a chain at the first divergence that blocks it, record it, continue with the next):
1. **Stock in**: Daily Rate -> Purchase of tagged gold (labour, hallmark) + an untagged lot -> Tag Opening / Only Tag
   Entry for the lot -> Tag Print preview -> Tag Stock / Stock Report deltas.
2. **Approval round trip**: Approval Isu of two tags to a party -> Approval Rtn of one -> sale of the other from the
   approval (if the Lite desktop offers it) -> Approval Rpt, Tag Stock.
3. **Order to sale**: Sales Order with advance (cash) -> Sale against the order (advance adjusted) with an old-gold
   (URD) purchase and card + cash settlement -> Sales Return of one line -> Cash Received for the balance -> Order
   Report, party ledger, BILL_OS, Gst Report.
4. **Wholesale / fine**: Wh Sales with fine and rate cut to a trade party -> Fine Jv -> Cash/Bank receipt -> party
   ledger in money and fine.
5. **Corrections**: edit and delete across the chain (delete a sale that has a return, an order that has a sale, a
   purchase whose tag was sold): the desktop refusal texts and what each app leaves behind.
6. **Day end**: Contra cash -> bank, Cash Bank report, day book (ROJ_MEL) for the day, Stock Adjust of a broken
   piece, Tag Cancel; then the Stock and Ledger reports again.

Findings: LAB.md format (desktop expected with source line in `unified/src/csharp/DataCareNext/`, web actual with
file:line, needed, how to verify) and both screenshots. Severity: high = books/stock/outstanding/report numbers differ;
medium = workflow blocked or a step needs a workaround; low = look. Check each finding against the plan
(`git -C C:/Users/DELL/datacare-web show origin/main:orchestration/LITE-FINISH-PLAN.md`) and the latest
`orchestration/compare/findings/WIN2-*.md`: a known open row gets "still open", never a new finding.
Write `C:\Users\DELL\datacare-lab\findings\WF-<lane>.md` as you go (per chain: steps, the delta table desktop vs web,
verdict, findings). Screenshots `WF-<chain>-<n>-desk.png` / `-web.png` in `C:\Users\DELL\datacare-lab\evidence\workflow\`.
Rules: as FINALQA.md (desktop lock, never destructive company operations or settings changes, never edit repos, no
secrets, one browser, memory tight).
