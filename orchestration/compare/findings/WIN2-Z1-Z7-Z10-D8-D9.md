# Win(2) lanes Z1, Z7, Z10, D8 and D9 (31 Dec 2026 - 1 Jan 2027)

One findings page for five Win(2) lanes. Desktop: NextDm Lite, user abc, company 01, location 00, year 2023-24, mock data only.
Desktop source: `unified/src/csharp_nextdm/DataCareNext/` (NextDm). Web source: `web/apps/...` on `origin/main`.
SQL on both sides was read-only. Pictures are in [`win2-z1-d9/`](win2-z1-d9/). They are PNGs only. Mobiles, the company
GSTIN and the desktop's Service End date are masked. All names are lab names.

Outcomes decided on #480:

| Item | Outcome |
|---|---|
| Z1-B376 (new company posts gold to SALES / PURCHASE) | Fixed, #717 |
| Z1-B377, Z1-B378 (and B388) | Fixed, #723 |
| Z1-G346 (Wh Sales balance labels) | Stays as it is (look only) |
| B394 (reopened bill and its Old Gold purchase, D8) | Fixed, #737, as option (a) |
| G359 (odd-paise GST on the bill) | SAME |
| G360 (linked old-gold purchase date on a back-dated bill) | WEB-CHANGE by owner decision 2B. No code change. Recorded in `docs/handbook/web/desktop-adaptations.md` |
| Sales Reg and UPI (G361) | Kept as the desktop: SAME. `SalesSumm.xml:239` has `SL_DATA.UPI_AMT` with UseCount 0 |
| Z7 full test runs | No new product fault besides B396 (#733) |

## Z1: one jeweller's day beside the desktop

Web Lite built from main d9404d051, later ea851a79c (with #706) for steps 6 and 7. Desktop 01 2023-24.
Same vouchers typed on both sides. Web company 03 is new (made in step 1). Desktop company 01.

### Step 1: new company

Web, Company > New: code 03 offered, state 24, year 2026-2027, Co Name `Z1 KESAR JEWELLERS`, With Old Company Master
blank, Save: "Data Are Saved." ([`Z1-1-company-saved-web.png`](win2-z1-d9/Z1-1-company-saved-web.png)).
Company 03 had 00003 SALES GOLD A/C and 00008 PURCHASE GOLD A/C. But its gold groups (916, FGL, GO, ORD) and gold book
slot 1 still named SALES / PURCHASE. So a gold sale posted Cr SALES, where the desktop posts Cr 00003.
Older company 01: all AC_DATA before and after opening it were identical. Old postings did not move.

**Z1-B376 [B]** New company made on the Company screen posts gold sales / purchases to SALES / PURCHASE, not 00003 / 00008.
- Desktop: installer groups and books link 00003 / 00008 (findings D7 number 5). The Company screen copies 01's rows
  (`MS_YEAR.cs:1557-1591`).
- Web (then): the clone of 01 (`companyIdentity.ts:202-211`, `companyClone.ts:480-486`) carried 01's SALES / PURCHASE links.
- Outcome: fixed in #717 (handbook "New company with no old company (B376)").

### Step 2: a user with fewer rights (web)

User Create: Z1CLERK, all 49 Lite menus ticked by default (as the desktop, `MS_USER.cs:2017/2033`). Unticked Delete Sales,
View Tax, Print Purchase; "Data Are Update." ([`Z1-2-rights-after-web.png`](win2-z1-d9/Z1-2-rights-after-web.png)).

| Screen, as Z1CLERK | Result |
|---|---|
| Master > Tax | "You Have No Rights....." |
| Company > Settings | "Only an administrator can open Settings." (decided: admin only) |
| User Create | "You Have No Rights....." for the grid; "Change my password" offered |
| Purchase 041/00001, Print | "You Have No Print Rights....." but under the bottom button bar at 1366x768 ([`Z1-2-clerk-pur-print2-web.png`](win2-z1-d9/Z1-2-clerk-pur-print2-web.png)) |
| Sales SL/00001, Delete | First "Are You Sure To Delete This Voucher now?", then 403 and "You Have No Rights....." below the page ([`Z1-2-clerk-sale-delete2-web.png`](win2-z1-d9/Z1-2-clerk-sale-delete2-web.png), scrolled: [`Z1-2-clerk-sale-delete-scrolled-web.png`](win2-z1-d9/Z1-2-clerk-sale-delete-scrolled-web.png)). Voucher kept |

**Z1-B377 [U]** The rights refusal was not visible at 1366x768, and Sales Delete asked "Are You Sure" before refusing.
- Desktop: Delete refuses before the question (`TR_SALE.cs:16124-16127`; question at `:16130`). Print: box
  "You Have No Print Rights....." (`TR_PURC.cs:13545-13548`). A MsgBox is always in front.
- Outcome: fixed in #723.

### Step 3: settings (web only)

Sales Lbr% shown, HuId hidden, Print menu starts on Print, Employee must be entered Yes. Saved and kept on reload
([`Z1-3-settings-changed-web.png`](win2-z1-d9/Z1-3-settings-changed-web.png)). Put back at day end. Desktop settings untouched.

### Step 4: daily rate

| | Desktop (Rate Master) | Web (Daily Rate) |
|---|---|---|
| Date | typed 31/01/2024 | 31/12/2026 |
| Keys | date, Gold Rate 70000, Silver Rate 80000, grid | same order, same focus |
| Grid | 916 64400, FGL 70000, GO 64400, FSL 800, SL 640 (+ lab groups) | 916 64400, FGL 70000, GO 64400, FSL 800, SL 640 |
| Save | "Data Are Saved." | "Data Are Saved." |

SAME. [`Z1-4-rate-filled-desk.png`](win2-z1-d9/Z1-4-rate-filled-desk.png), [`Z1-4-rate-filled-web.png`](win2-z1-d9/Z1-4-rate-filled-web.png).
A save with no price writes no row and still says "Data Are Saved." on both sides (SAME, not a finding).

### Step 5a: purchase with a stone

Book 041, ref Z1/INV/001, ORG, WthStk N, Pcs 1, Gross 10; stone SN 1 pc 2.5 Con% 0.2 Rate 1000; Touch 92, Rate 7000, L Rate 300.

| Figure | Desktop 041/00018 | Web 041/00001 |
|---|---|---|
| Oth Wt / Net Wt / Fine | 0.500 / 9.500 / 8.740 | 0.5 / 9.5 / 8.74 |
| Metal / L Amt / Oth Amt | 61,180.00 / 3,000.00 / 2,500.00 | 61,180 / 3,000 / 2,500 |
| Net / GST 3% / Total | 66,680.00 / 2,000.40 / 68,680.00 | 66,680.00 / 2,000.40 / 68,680.00 |
| AC_DATA | Cr 000229 68,680.00; Dr **00008** 66,680.00; Dr 00085 2,000.40 | Cr 100201 68,680.00; Dr **PURCHASE** 66,680.00; Dr GSTINPUT 2,000.40 |

Same figures; account -> B376. Both books are 0.40 out of balance in the same way (not a web fault).
[`Z1-5-pur-ready-desk.png`](win2-z1-d9/Z1-5-pur-ready-desk.png), [`Z1-5-pur-ready-web.png`](win2-z1-d9/Z1-5-pur-ready-web.png).

### Step 5b: Tag Opening with a stone

ORG, GrWt 5, stone 1 g Con% 0.2 Rate 1000, LType G, LbrRate 400. Both: LsWt 0.200, NetWt 4.800, LbrAmt 2,000.00
(400 x GrWt), OthAmt 1,000.00. SAME. Print Menu focus follows PRINT_FORM_BTN (desktop E, web P after step 3).

### Step 5c: sale of the tag (stone, less weight, Lbr%)

| Figure | Desktop 026/00042 | Web SL/00001 |
|---|---|---|
| ItAmt (4.800 x 6440) | 30,912.00 | 30,912.00 |
| LbrRate / LbrAmt / OthAmt | 644.00 / 3,220.00 / 1,000.00 | 644.00 / 3,220.00 / 1,000.00 |
| Net / GST / Total / Os | 35,132.00 / 1,053.96 / 36,186.00 / 36,186.00 | same |
| AC_DATA | Cr **00003** 35,132.00 | Cr **SALES** 35,132.00 |

Same money; account -> B376. Web typed Lbr% 10; desktop (Lbr% column hidden) typed LbrRate 644 (`TR_SALE.cs:18112-18115`).
[`Z1-5-sale-ready-desk.png`](win2-z1-d9/Z1-5-sale-ready-desk.png), [`Z1-5-sale-ready-web.png`](win2-z1-d9/Z1-5-sale-ready-web.png).

### Step 5d: Wh Sales with balance labels

ORG 1 pc GrWt 2 Touch 92, fine 1.840. With Employee must be entered = Yes the web refused the save: "Please Select
Employee Code and Try......" (setting works).

| State | Desktop 034/00012 | Web WHS/00001 |
|---|---|---|
| New, no party | `: Amt` `: Gold` `: Silvr` ([`Z1-5-wh-open-desk.png`](win2-z1-d9/Z1-5-wh-open-desk.png)) | no labels ([`Z1-5-wh-open-web.png`](win2-z1-d9/Z1-5-wh-open-web.png)) |
| Party picked | `36186.00 : Dr`, `: Gold`, `: Silvr` ([`Z1-5-wh-party-desk.png`](win2-z1-d9/Z1-5-wh-party-desk.png)) | `36186.00 : Dr Amt`, `0.000 : Gold`, `0.000 : Silvr` ([`Z1-5-wh-party-web.png`](win2-z1-d9/Z1-5-wh-party-web.png)) |
| Line entered | Closing `1.840 : Dr Gold` | Closing `1.840 : Dr Gold` |
| After Save, Print Menu closed | focus in Vch No | no field has focus ([`Z1-5-wh-after-esc-web.png`](win2-z1-d9/Z1-5-wh-after-esc-web.png)) |

**Z1-G346 [U]** Labels: nothing before a party, and 0.000 where the desktop shows only the unit
(`TR_FINE_SL_PR.cs:3882-3890`, `:2916-2959`). Outcome: **stays** (look only).

**Z1-B378 [U]** Wh Sales: after Save and Esc on the Print Menu no field has the focus (desktop: Vch No).
Outcome: fixed in #723.

### Step 5e: A / B switch

Web Ctrl+B: badge B, the sale is not on the Sales Report; Ctrl+A: listed; Ctrl+C: All, listed. As O8 says. Desktop Lite:
Ctrl+A/B/C do nothing (D7).

### Step 6: half-made entries in six menus (web only)

Cash Received, Bank Received, Approval Isu, Tag Opening, Sales Order and Wh Sales typed and left unsaved, one after another.
An amber dot marks each waiting menu ([`Z1-6-all-held-menu-web.png`](win2-z1-d9/Z1-6-all-held-menu-web.png)). Switched back
in another order: every box came back. Saved in a third order: WHS 00002, TOP 00002, BKR 00001, Sales Order 00001,
RCT 00001, TUR 00001. Nothing lost, nothing saved twice, each number the next free one. Desktop: N/A (one form at a time).

### Step 7: day end (same four vouchers)

| Figure | Desktop | Web | Result |
|---|---|---|---|
| Z1 SUPPLIER ONE | Cr 68,680.00 | Cr 68,680.00 | same |
| Z1 CUSTOMER ONE (sale + Wh Sales) | Dr 36,186.00, Dr Gold 1.840 | Dr 36,186.00, Dr Gold 1.840 from these two (screen 21,186.00 / 2.760 with step 6) | same |
| Sales account | 00003 Cr 35,132.00 | SALES A/C Cr 35,132.00 | account differs -> B376 |
| Purchase account | 00008 Dr 66,680.00 | PURCHASE A/C Dr 66,680.00 | account differs -> B376 |
| GST output / input | 00085 Cr 1,053.96 / Dr 2,000.40; SGST = CGST halves | GST Cr 1,053.96 / GSTINPUT Dr 2,000.40; same halves | same |
| Rounding left in the books | 0.40 / 0.04 | 0.40 / 0.04 | same |
| Stock, tag | in 1/5.000/4.800, sold | in 1/5.000/4.800, sold | same |
| Stock, loose ORG Wh Sales | out 1/2.000, fine 1.840 | out 1/2.000, fine 1.840 | same |

No money, weight, stock or tax difference. The only difference was the account (B376, now fixed).
The two ledger screen pictures are not included here because they show the lab mobiles unmasked.

## Z7: full test runs on main (Win(2))

Main 459dc6df9. Fresh databases on the native Postgres (never the lab database). No product or test code changed.

### API tests (`apps/api`, `vitest run`, files serially)

`Test Files 3 failed | 720 passed (723)`, `Tests 3 failed | 8934 passed (8937)`, 84 min.

| Failure | Alone | Verdict |
|---|---|---|
| `backupRestoreRoute.db.test.ts:863` (restore re-reads the file) - `path` undefined, POSIX mode check | fails | LAB-SETUP / Windows (upload folder, POSIX modes) |
| `dataImport.db.test.ts:548` (20,000 tags in budget) - 30,429 ms vs 30,000 | passes | timing on this laptop |
| `releaseCandidateIdentity.test.mjs:350` - lookup with backslash paths (test lines 342-349) | fails | Windows test portability, not a product fault (CI is Linux) |

### Browser feature shards (Lite)

| Shard | Result |
|---|---|
| f1 | 619 passed, 2 failed (`sales-invoice.rough.sixty-lines-gujarati-paste` speed; `company-master.metal-rates.dated-row-edit-delete`) |
| f2 | 546 passed, 7 failed (the laptop slept mid-shard; after it page loads failed and saved sessions answered 401) |
| f3 | 565 passed, 0 failed |
| f4 | 598 passed, 0 failed (fresh database) |
| f5 | 13 passed, 0 failed |
| f6 | 14 passed, 0 failed |
| beyond-lite | 95 passed, 0 failed |

Re-run alone on a fresh database: all 9 failed cases PASS.

| Case | Verdict |
|---|---|
| 7 f2 cases | laptop (Windows idle sleep) |
| `sales-invoice.rough.sixty-lines-gujarati-paste` | laptop timing (speed rule missed in full shards only) |
| `company-master.metal-rates.dated-row-edit-delete` | real, small, flaky fault: **B396** (Del acted on the other row after the list refresh: rows keyed by index `masters/[name]/page.tsx:520`, list query without ORDER BY `master.service.ts:633`). Fixed in #733, after this build |

Local note: one database per shard. A second shard on the same database stops at the start-of-run wipe
(`company_backup_run ... backup records are immutable`). CI gives every shard a fresh database, so not a fault.

Totals: API 8,937 tests, 3 failed, none a product fault. Browser 2,450 cases passed, 9 failed, all 9 pass alone.
**No new product fault besides B396 (#733).**

## Z10: every refusal in plain words (inventory)

Base `origin/main` ea851a79c. Scan of `web/apps/api/src/**/*.ts` (no tests): 491 places, 185 distinct codes.
What the operator reads: `lib/api.ts:257-261` passes a refusal through `withPlainMessage` (`lib/plainErrors.ts`); screens show
`body.message || body.error || e.message`. So a reply without `message` shows its code as it is.

Three gaps the table does not show:
1. Documents opened in a new tab (`lib/openDocument.ts:11`) show a refusal as raw JSON, e.g. `{"error":"pdf-renderer-busy"}`.
2. Downloads (`lib/api.ts:410`, `:487`) skip `withPlainMessage`.
3. `ApiError.message` is the code (`api.ts:36-41`); screens that print `e.message` alone show the code.

### Lite-reachable codes that reach the operator as a bare code (41)

Paths are under `web/apps/api/src/`. "New text" is the desktop's MsgBox text where the desktop has the same refusal, else a proposed sentence.

| # | Code | Where | Lite screens | Reads today | New text |
|---|---|---|---|---|---|
| 1 | `book-unavailable` | `modules/auth/businessScope.ts:310` | every voucher and report that names a book | the code | "This book is closed or not in use at this location. Choose another book, or set it in use again in Company > Books." |
| 2 | `company-unavailable` | `businessScope.ts:65`, `:138`; `app.ts:989`; `routes/companyIdentity.ts:132` | any screen; Company | the code | "This company is not open to you any more. Sign out and open a company you may use." |
| 3 | `year-unavailable` | `businessScope.ts:106`, `:147`, `:182`; `sessionContextSelection.ts:322` | any screen | the code | "This year is not available for this company. Open the company again and choose another year." |
| 4 | `location-unavailable` | `businessScope.ts:85`, `:89`, `:141` | any screen | the code | "This location is not available to you. Open the company again and choose another location." |
| 5 | `scope-mismatch` | `businessScope.ts:342-347`; `sessionContextCommand.ts:300` | any screen held on another scope | the code | "This page is for another company, location or year than the one now open. Nothing was saved. Reload the page." |
| 6 | `scope-incomplete` | `businessScope.ts:333`; `cashBankReport.ts:323`; `gstReport.ts:85`, `:113` | any screen; Cash Bank, Gst Report | the code | "No company year is open. Open the company again, then try again." |
| 7 | `edition-unavailable` | `modules/rbac/editionGate.ts:40`, `:53`, `:82` | zoom into a non-Lite voucher; Ledger Report | the code | "This screen is not part of the Lite edition." |
| 8 | `forbidden` (no message) | `app.ts:686`; `routes/backupRestore.ts:88`; `routes/txn.ts:963`; `routes/voucherNavigation.ts:68` | Data Backup, voucher Prev/Next | the code | "You Have No Rights....." (`TR_PURC.cs:5488`); print: "You Have No Print Rights....." (`MS_ACCT.cs:6694`) |
| 9 | `missing-fields` | `app.ts:781` | Login with an empty box | the code | "Enter the company, the user name and the password." |
| 10 | `session-expired` | `modules/auth/session.ts:138`, `:200` | any screen | the code | the signed-out sentence of `plainErrors.ts:28-34` |
| 11 | `session-revoked` | `session.ts:136`, `:198`, `:226` | any screen | the code | the signed-out sentence |
| 12 | `last-day-lock-invalid` | `app.ts:1085` | opening a company | the code | "The last-day lock in Company > Settings is not set correctly. Ask the administrator to correct it, then open the company again." |
| 13 | `password-reset-required` | `app.ts:656` | any screen after a reset | the code | "Your password must be changed first. Sign out and sign in again to change it." |
| 14 | `user-not-found` | `modules/auth/passwordAccount.ts:72`, `:111` | User Create | the code | "This user no longer exists. Reload the user list." |
| 15 | `account-not-found` | `routes/accountLedger.ts:181`; ledger print modules | Ledger Report and prints | the code / raw JSON | "Party Code not found." (Cash Bank's text) |
| 16 | `invalid-date` (code-only) | `modules/reports/gstReport.ts:75`; `cashBankReport.ts:222`, `:226` | Gst Report | the code | "Date Not Valid..." (`DC_Main.cs:1632`) |
| 17 | `voucher-not-found` | `routes/cashBankGrid.ts:97`, `:121` | Cash/Bank Received, Payment | the code | "No Record Found...." (`RP_GST.cs:2671`) |
| 18 | `sale-not-found` | `routes/txn.ts:1475` | Sales print | the code | "No Record Found...." |
| 19 | `sales-return-not-found` | `routes/txn.ts:7307` | Sales Return print | the code | "No Record Found...." |
| 20 | `contra-not-found` | `routes/txn.ts:7258` | Contra Entry print | the code | "No Record Found...." |
| 21 | `purchase-return-not-found` | `routes/purchaseReturn.ts:123` | Purchase Rtn | the code | "No Record Found...." |
| 22 | `bill-not-found` | `routes/purchasePrint.ts:53` | Purchase print | the code | "This Bill Record Is Not Found..." (`TR_BILL_TO.cs:5708`) |
| 23 | `tag-opening-not-found` | `routes/tagOpening.ts:102` | Tag Opening, Only Tag Entry | the code | "No Record Found...." |
| 24 | `order-not-found` | `routes/txn.ts:2199`, `:2234` | Sales Order print | the code | "No Record Found...." |
| 25 | `tag-image-not-found` | `routes/txn.ts:4474`; `routes/approval.ts:641` | Tag Stock, Tag Opening, Approval Isu | the code | "This tag has no image." |
| 26 | `no-bills` | `routes/rpAllReport.ts:159` | Sales / Purchase Rpt bill print | the code | "No Record Found...." |
| 27 | `no-zoom-target` | `modules/reports/voucherZoom.ts:161` | zoom from Ledger / HUID / Stock | the code | "This line has no voucher to open (the stock is merged)." |
| 28 | `csv-not-emitted` | `gstReport.ts:174` | Gst Report CSV of EXEMP / DOCS | the code | "The desktop makes no CSV for this section. Use Print or Excel." |
| 29 | `pdf-renderer-busy` | `modules/reports/render.ts:419` | every print | code / raw JSON | "The printer service is busy. Try again in a moment." |
| 30 | `pdf-render-timeout` | `render.ts:421` | every print | as 29 | "The print took too long and was stopped. Try again, or print a shorter period." |
| 31 | `pdf-renderer-unavailable` | `render.ts:422`; `modules/documents/voucherPrint.ts:62` | every print | as 29 | "Printing is not working on the server just now. Try again; report it if it goes on." |
| 32 | `pdf-too-large` | `render.ts:384` | every print | as 29 | "This print is too large for one PDF. Print a shorter period or fewer rows." |
| 33 | `html-too-large` | `render.ts:171`, `:323` | every print | as 29 | as 32 |
| 34 | `report-too-large-for-pdf` | `routes/txn.ts:4388` | report PDF exports | the code | as 32 |
| 35 | `order-report-spec-unavailable` | `routes/txn.ts:2210` | Sales Order print | the code | "The order print layout is missing on the server. Report it." |
| 36 | `internal-error` | `routes/dataRefreshContract.ts:154` | Data Refresh | the code | "The data refresh stopped on a server fault. Try again; report it if it happens again." |
| 37 | `session-command-conflict` | `sessionContextCommand.ts:392`; `sessionContextSerializableCommand.ts:396` | any save, two at once | the code | "Another change was being saved at the same moment, so this one was not saved. Press Save again." |
| 38 | `preview-snapshot-conflict` | `sessionContextReadSnapshot.ts:353` | Data Refresh / Import preview | the code | "The data changed while the preview was being read. Press Preview again." |
| 39 | `book-data-type-unavailable` | `modules/shared/bookPolicy.ts:263` | vouchers / reports on a book of the other data type | the code | "This book is of the other data type and cannot be used here. Choose another book." |
| 40 | `data-type-not-allowed` | `modules/auth/dataTypeAccess.ts:57` | data-type switch | the code | "You may not open this data type. Ask the administrator." |
| 41 | `feature-unavailable` | `dataTypeAccess.ts:55` | data-type switch | the code | "This company does not use data types." |
| 42 | `PurchaseValidationError` (G364, added 1 Jan 2027) | `modules/purchase/purchaseDesktopRows.ts` `soldTagKeptMessage` | Purchase edit that changes or drops a sold tag | "tag … is already issued: its item, pieces and weights cannot be changed or removed" | "Tag … is already sold or issued, so its weight, pieces and item cannot be changed and its line cannot be removed. Nothing was saved. The rate, the party and the other lines can still be changed." (WEB-CHANGE, decided by the Mac, 1 Jan 2027) |
| 43 | `backup-schema-mismatch` 409 (G375, added 1 Jan 2027; was `CompanyBackupValidationError` 400) | `modules/ops/backupSchemaStamp.ts` `schemaMismatchError`, called by `backupRestoreOps.ts` (preview, restore) and `backupRestoreEngine.ts` (before staging, after the locks) | Restore Data (Check File, Restore) | "live database schema does not exactly match the backup manifest" | "This backup was made on {dd/MM/yyyy}, before or after a change to HemaCloud's database, so it cannot be restored here. Nothing was changed. Keep the file and ask support." "before" alone when the file's migration stamp is a known earlier name (decided by the Mac, 1 Jan 2027) |
| 44 | `CompanyBackupValidationError` 400, kind or version (G375) | `modules/ops/backupManifest.ts` `assertBackupEnvelope` | Restore Data | "unsupported company backup kind or version" | "This file is a HemaCloud file of a kind or version this system cannot restore. Nothing was changed. Keep the file and ask support." |
| 45 | `CompanyBackupValidationError` 400, fingerprint (G375) | `modules/ops/backupManifest.ts` `assertBackupEnvelope` | Restore Data | "backup schema fingerprint is invalid" | "This backup file is damaged or was changed after it was made, so it cannot be restored. Nothing was changed. Keep the file and ask support." |

Already a sentence today (no change): `invalid-credentials`, `weak-password`, `current-password-invalid`, `context-stale`,
`session-invalid`, `unauthenticated`, `transaction-timeout`, `invalid-data`, `company-busy`, `forbidden` with a message,
the Cash Bank and Gst Report codes their screens map, the `*-not-found` codes of the masters, backup, data import and
Data Refresh codes, and the report-contract codes.
Not reachable from a Lite menu: the Pro screens' codes (repair, quotation, invoice, journal and others).
Not reachable by an operator: programmer-contract and server-fault codes. For these and any other code with no sentence,
the proposed fallback is "The server refused this (<code>). Nothing was saved. Reload the page and try again; report it if
it happens again."

Plan for step 2 (after #712): a `PLAIN_TEXT` table of the 41 rows in `plainErrors.ts`, the signed-out list gets
`session-expired` / `session-revoked`, `ApiError` takes the filled message, downloads go through `withPlainMessage`, a test
that every listed code maps to a sentence. The new-tab gap (1) is left for a later lane.

## D8: B394 on the desktop (a reopened Sales bill and its Old Gold purchase)

Desktop 01 2023-24, all bills 02/02/2024, F1GLD 8 g @6000 + labour 550/g = Total 53,972. Bills exported through the .NET
Crystal route (the in-app View fails on this laptop, LAB-SETUP).

Short answer: **the desktop does not make a second Old Gold purchase when a saved bill is reopened.** A new amount in the
Old Gold cell opens TR_PURC in old-gold mode and **loads the purchase already linked to the bill**
(`PR_DATA.SL_BILL_NO / SL_BILL_DBCD`, `TR_PURC.cs:13724-13741`). The operator edits that purchase; the same 043 number is
rewritten ([`D8-A2-purchase-reopened-desk.png`](win2-z1-d9/D8-A2-purchase-reopened-desk.png)). On that path the cell,
Bill O/S, the print and the ledger agree. A second purchase exists only if the operator forces it (Cancel in the purchase
tab, new voucher, pick the bill in Sl Bil No's help): bill C.

### Bill A: named party 000230, linked purchase edited

| Step | Screen | Print (SalesBillA4Gst) | DB |
|---|---|---|---|
| 1 save (OG 20,000 = 043/00008) | Old Gold 4.000 / 20,000.00; Os 33,972.00 | Gold 20,000.00; Bill Outstanding 33,972.00; Ledger Op 16,186.00 Dr / Cl 70,158.00 Dr ([`D8-A1-print-desk.png`](win2-z1-d9/D8-A1-print-desk.png)) | SL_DATA OLD_GL_AMT 20000, BILL_OS 33972; party Dr 53,972, Cr 20,000; closing 70,158 Dr |
| 2 reopen, cell 5000, 043/00008 reloaded and edited to 5,000 | 1.000 / 5,000.00; Os 48,972.00 | Gold 5,000.00; Bill Outstanding 48,972.00; Op 31,186.00 Dr / Cl 85,158.00 Dr ([`D8-A2-print-desk.png`](win2-z1-d9/D8-A2-print-desk.png)) | only 043/00008, now 5,000; party Dr 53,972, Cr 5,000; closing 85,158 Dr |
| 5 saved again unchanged | same | same | nothing moved |

### Bill B: cash party 00045, linked purchase edited

| Step | Screen | Print | DB |
|---|---|---|---|
| 1 save (OG 20,000 = 043/00009, party 00050) | 4.000 / 20,000.00; Upi / Cash 33,972.00; Os 0 | Cash Amount 33,972.00; Gold 20,000.00; O/S 0.00 | SL_DATA CASH_AMT 53972 (full total), BILL_OS 0; cash on hand net +33,972 |
| 2 reopen, 043/00009 reloaded, edited to 5,000 | 1.000 / 5,000.00; Upi / Cash 48,972.00 | Cash Amount 48,972.00; Gold 5,000.00; O/S 0.00 ([`D8-B2-print-desk.png`](win2-z1-d9/D8-B2-print-desk.png)) | 043/00009 = 5,000; cash net +48,972 |
| 5 saved again unchanged | same | same | nothing moved |

The rpt's cash for 00045 is TOT_AMT - ADV_AMT - OLD_GL_AMT - OLD_SL_AMT - KASAR_AMT, so the printed cash follows the cell.

### Bill C: named party 000227, forced second purchase

| Step | Screen | Print | DB |
|---|---|---|---|
| 1 save (OG 20,000 = 043/00010) | 4.000 / 20,000.00; Os 33,972.00 | - | party 38,936.56 Cr -> 4,964.56 Cr |
| 2 reopen, 043/00010 loads, **Cancel**, new 043/00011 5,000 linked to 00045 ([`D8-C2-purchase-after-cancel-desk.png`](win2-z1-d9/D8-C2-purchase-after-cancel-desk.png)) | **1.000 / 5,000.00 (new purchase alone)**; Os 48,972.00; closing label 10,035.44 Dr ([`D8-C2-before-save-desk.png`](win2-z1-d9/D8-C2-before-save-desk.png)) | Gold 5,000.00; **Bill Outstanding 48,972.00**; Ledger Op 58,936.56 Cr / **Cl 4,964.56 Cr** ([`D8-C2-print-desk.png`](win2-z1-d9/D8-C2-print-desk.png)) | PR_DATA 00010 20,000 + 00011 5,000, both linked; party Cr 20,000 + Cr 5,000; closing **9,964.56 Cr** (right) |
| 5 saved again unchanged | same | same | nothing moved |

In bill C the printed bill asks 48,972; the customer owes 53,972 - 25,000 = 28,972, so it **over-asks by 20,000**.
The ledger is right. This only happens when the operator forces a second purchase.

Other desktop facts (record only): the reload's opening label subtracts SUM(PR_DATA.TOT_AMT) of all linked purchases
(`TR_SALE.cs:14274-14287`); print balances use MsAcBal at the sale's date and time (`DC_Main.cs:1451-1476`,
`TR_SALE.cs:16073`); a cash sale's URD party becomes 00050 (`TR_PURC.cs:13727-13730`).

Outcome: **B394 fixed in #737 as option (a)**: a reopened bill edits its linked Old Gold purchase; several linked purchases
are all counted; a purchase left out is never removed.

## D9: two prints and the Sales Register with UPI

Desktop 01 2023-24, bills exported through the .NET Crystal route with OpAmt / ClAmt from the exact MsAcBal query
(`DC_Main.cs:1451-1476`). The ribbon working date (`MsSysDate`, session only, `MDI_FORM.cs:11008`) stood at 28/12/2026,
outside the year; a 043 saved on it is refused ("Voucher Date Not In Current Year", `TR_PURC.cs:12427-12431`). For the
run it was set to 03/02/2024 in the app and put back at the end. No Windows clock or setting changed.

### Check 1: odd-paise GST (G359)

Sale 026/00046, 03/02/2024, party 000228 (Gujarat). Net 66,367.00, GST 3% = 1,991.01, Total 68,358.00.

| Where | Figure |
|---|---|
| Print ([`D9-C1-print-desk.png`](win2-z1-d9/D9-C1-print-desk.png)) | **CGST : 1.50% : 995.51**, **SGST : 1.50% : 995.51**; Total 68358.00; no tax total, no HSN table |
| SL_DATA | TAX_AMT 1991.01; CGST_TAX = SGST_TAX = 995.505 (double 0x408F1C0A3D70A3D7) |
| AC_DATA | one tax row: 00085 Cr 1,991.01 |
| TAX_DATA | SR 1 SGST 995.505; SR 2 CGST 995.505 |

**G359: SAME.** Crystal rounds the decimal value (995.51), as the web does (`core/money.ts:30` half-up).
Side fact: TOT_AMT 68,358 against NET + TAX 68,358.01 with ROF_AMT 0, so the voucher's AC_DATA is 0.01 out of balance.

### Check 2: old gold from a new sale, normal path

Working date 03/02/2024. Sale 026/00047, party 000222, Total 33,732. Old Gold 9000 opened 043/00012, date 03/02/2024,
time 08:36:29. Sale saved at 08:39:21.

| | Purchase 043/00012 | Sale 026/00047 |
|---|---|---|
| Print | Total 9000.00, **Bill Outstanding 9000.00**, no balance lines ([`D9-C2-purc-print-desk.png`](win2-z1-d9/D9-C2-purc-print-desk.png)) | Gold 9000.00, Bill Outstanding 24732.00, **Ledger Op 44658.20 Dr / Cl 78390.20 Dr** ([`D9-C2-print-desk.png`](win2-z1-d9/D9-C2-print-desk.png)) |
| AC_DATA 000222 | Cr 9000 @ 08:36:29 | Dr 33732 @ 08:39:21 |

The purchase is earlier, so both Opening and Closing include the 9,000 Cr. **SAME as the web (P2).**

### Check 3: back-dated sale (G360)

Working date 03/02/2024. Sale 026/00048, party 000228, **Vch Date typed 02/02/2024**. Old Gold 9000 opened 043/00013 with
**Vch Date 03/02/2024** (MsSysDate, not the sale's date) ([`D9-C3-purchase-open-desk.png`](win2-z1-d9/D9-C3-purchase-open-desk.png)).

| | Purchase 043/00013 | Sale 026/00048 |
|---|---|---|
| Date saved | **2024-02-03 08:43:16** | 2024-02-02 08:44:48 |
| Screen before save | - | Os 24,732.00; closing label **29,232.00 Dr** ([`D9-C3-sale-before-save-desk.png`](win2-z1-d9/D9-C3-sale-before-save-desk.png)) |
| Print | Invoice Date 03/02/2024, Bill Outstanding 9000.00 ([`D9-C3-purc-print-desk.png`](win2-z1-d9/D9-C3-purc-print-desk.png)) | **Ledger Op 4500.00 Dr / Cl 38232.00 Dr** ([`D9-C3-print-desk.png`](win2-z1-d9/D9-C3-print-desk.png)) |
| AC_DATA 000228 | Cr 9000 @ 02-03 08:43:16 | Dr 33732 @ 02-02 08:44:48 |

The printed Closing (4,500 + 33,732 = 38,232 Dr) **leaves the 9,000 out**; with it, 29,232 Dr. The web dates the linked
purchase on the sale's date and keeps it in. **G360: DIFFERENT, decided WEB-CHANGE (owner decision 2B), no code change.**
Desktop source: TR_PURC CLEAR_DATA sets the date from MsSysDate (`TR_PURC.cs:11530-11531`). Web:
`linkedOldPurchaseSale.ts:466` writes the purchase with the sale's `vchDate`.

### Check 4: edit path (a)

Sale 026/00049, party 000230, saved first without old gold (08:47:47), reopened, Old Gold 9000 opened a new 043/00014
(08:48:40). Print: Ledger Op 85158.00 Dr / Cl 118890.00 Dr ([`D9-C4-print-desk.png`](win2-z1-d9/D9-C4-print-desk.png)).
The sale keeps its first time, the purchase is later, so the 9,000 is out of both (real balance 109,890 Dr).
**SAME as the web (P2).**

### Check 5: Sales Register with UPI

Sale 026/00050, party 000228, Total 80,958: UPI grid AcCode 00075 BANK A/C 40,000 ([`D9-c5f-desk.png`](win2-z1-d9/D9-c5f-desk.png)),
Cash 40,958, Os 0. Reports > Sales Report > Sales Reg (`RP_ALL.cs:7654-7750`, rpt SalesSumm), exported through .NET
([`D9-C5-salesreg-desk.png`](win2-z1-d9/D9-C5-salesreg-desk.png)).

| Bill 026/00050 | Value |
|---|---|
| Register row | TOT_AMT 80958.00, **CASH 40958.00**, Bank -, Os Amt -. **No UPI column and no Card column** |
| Row check | 40,958 + 0 + 0 against 80,958 with Os 0: 40,000 missing |
| Day totals | TOT_AMT 216780.00, CASH 40958.00, Old Gold 18000.00, Os Amt 117822.00; the UPI is in no total |
| SL_DATA | CASH_AMT 40958, CHQ_AMT 0, CARD_AMT 0, **UPI_AMT 40000**, BILL_OS 0 |
| AC_DATA | bank 00075 Dr 40,000 / party Cr 40,000 (the ledger does post the UPI) |

The desktop Sales Register drops UPI. Outcome: **kept as the desktop (SAME)**.

### P2 (source reading for the two prints, 1 Jan)

- **Odd-paise GST.** Desktop: `TR_SALE.cs:15110-15123` halves TAX_AMT without rounding into FLOAT columns; one tax leg
  `'09'` (`Ac_Ledr.cs:61-172`); TAX_DATA SR 1 / 2 = TAX_AMT / 2 (`Ac_Tax.cs:92-96`); the bill prints `{SL_DATA.CGST_TAX}`
  (`SalesBillA4Gst.xml:2240`) and `{SL_DATA.SGST_TAX}` (`:2282`), no tax total. Web: `core/calc.ts:243-259` gstSplit,
  `sales.ts:1368-1369`, one leg in `salePosting.ts`, TAX_DATA in `shared/taxDataRows.ts:59-62`; print
  `documents/docChrome.ts:366-377` through `core/money.ts:30` gives 995.51. The web-only HSN table is an existing web
  addition. D9 check 1 confirmed SAME.
- **Purchase print "Bill Outstanding".** Desktop `PurcBillA4Gst.xml:2390-2403` prints `{PR_DATA.BILL_OS}`; BILL_OS =
  total - cash - chq - card - kasar (`TR_PURC.cs:12612`, `:15091`); the sale never touches it (`TR_SALE.cs:15840-15851`).
  Web `purchase/purchasePrint.ts:221`, `purchase.ts:1127`. SAME (9000.00).
- **Sale "Ledger Closing Bal".** Desktop MsAcBal (`DC_Main.cs:1451-1478`, `<` / `<=` on ENTRY_TIME); a new sale's time is
  Now at Save (`TR_SALE.cs:14885-14888`), an edit keeps it (`:14089`); the 043 takes MsSysDate and the time at form open
  (`TR_PURC.cs:11530-11531`, saved `:12651`). Web: same query (`sales/salePrintChoice.ts:219-243`); the linked purchase is
  written first in the sale's transaction with the sale's date. Normal path SAME, edit path SAME, back-dated path
  DIFFERENT (G360, confirmed by D9).

### G361 (Sales Reg source)

- Desktop: `RP_ALL.cs:7722` `BtnSalesReg_Click` opens `SalesSumm.rpt`, which binds SL_DATA directly. Money columns in
  `extraction_output/rpt_xml/SalesSumm.xml`: CASH = `@CSH_AMT` = `{SL_DATA.CASH_AMT}` (586), Bank = `@Crd_amt` =
  `{SL_DATA.CHQ_AMT}` (584), Les:Adv, Old Gold, Old Sl, Kasar, Os Amt = BILL_OS. **`SL_DATA.UPI_AMT` has UseCount="0"
  (line 239)** and `CARD_AMT` too (line 177): neither is printed.
- The sale saves UPI in its own column (`TR_SALE.cs:15253` `UPI_AMT = MSG2_TOTAL[12,1]`) and it lowers BILL_OS
  (`:19385/19390`), so a fully paid UPI bill has Os 0 and its row does not add up.
- Web: `modules/reports/rpAll/salesLayouts.ts:172-211` (salesSummLayout) has the same columns, no UPI, no Card;
  `salesQuery.ts:54` chqAmt = CHQ_AMT; print form `printForms.ts:42-48` has no UPI field.
- Verdict: the desktop also leaves UPI out; the web is the SAME. Kept as the desktop.

## Pictures

35 PNGs in [`win2-z1-d9/`](win2-z1-d9/): 18 of Z1, 7 of D8, 10 of D9. Z7 and Z10 have none. Each was looked at before it
was added: mobiles, GSTIN and the Service End date are masked, and no Windows taskbar shows. The PDFs, texts and HTML of
these lanes stay on the laptop (the desktop PDFs are unmasked).
