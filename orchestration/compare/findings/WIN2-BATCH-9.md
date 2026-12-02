# Win(2) desktop-vs-web comparison, batch 9, lane C3 cash, bank, contra and fine jv re-run on Lite (Cash Received, Cash Payment, Bank Received, Bank Payment, Contra Entry, Fine Jv Entry): developer findings

Full detail behind the plan rows U241-U243 of `orchestration/LITE-FINISH-PLAN.md`, and the re-check lines appended to B204, B38, B141, G101, U202-U204 and U211-U218. Lab: 1 Dec 2026 first run on the old Pro 2020 desktop (rows B204, U202-U204, U211-U218, see `WIN2-BATCH-1-2.md`), 2 Dec 2026 re-run on the Lite desktop (NextDm Jul 2025, company 01, year 2023-24, the operator types a 2023 date because the software date 02/12/2026 is outside the year) against web `main` build 1b7f9b08 (contains WP-V1F #377 and WP-V2G #391); every claim re-checked on 2 Dec against the Jun 2026 desktop source `unified/src/csharp/DataCareNext/` (`TR_CASH.cs`, `TR_CONTRA.cs`, `Ac_Ledr.cs`) and `origin/main` 632e24df. Since 1b7f9b08 `main` changed the cited screens only by the Ledger zoom line (WP-S2 #411).

The tester was cut off by a usage limit at 20:09 on 2 Dec. Everything below was verified; what was not covered is listed at the end. Money rows of the four cash/bank vouchers (CASH_DATA, AC_DATA legs 101-106, ROJ_MEL_DATA, TEMP_BOOK_DATA) are equal on both apps apart from the recorded book, code, year and text-case differences.

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| U241 | Tran 1 > Bank Received, Bank Payment | Enter order and Clearing Date default differ from the desktop bank grid | Medium | WP-V1F |
| U242 | Tran 1 > Contra Entry, Tran 2 > Fine Jv Entry | After Save: Voucher No is a placeholder, the date stays, focus is not in Voucher No | Low | WP-V2G (follow-up) |
| U243 | Tran 2 > Fine Jv Entry | Enter stops on the read-only Cr/Dr of the next row; Esc does not reach Employee | Low | WP-V2G (follow-up) |

---

<a id="c3-14"></a>
### C3-14 U241 Bank Received / Payment: the Enter order and the Clearing Date default differ from the desktop bank grid

**Severity / owner:** Medium (a Chq Ac Name or Bank Name typed from muscle memory lands in the wrong box; cheque details are the legal record). WP-V1F. Effort S.

**Where:** Transaction > Bank Received and Bank Payment, `/txn/receipt?mode=BANK` and `/txn/payment?mode=BANK`, `TR_CASH.cs`.

**Scenario:** keyboard only. Desktop: Bank Received, Vch No `00002` selected, Enter, `08122023`, Enter, `000201` Enter, `c3l br's one` Enter, `HDFC` Enter, `c3l ramesh` Enter, `123456` Enter, Clearing Dt shows `08/12/2023` (selected) Enter, `2000` Enter, `15` Enter, `5` Enter, Esc, Save. Web: Voucher No, Enter, `08122026`, Enter, Enter on Employee, `100201` Enter, then Enter repeatedly with the focus logged.

**Desktop (expected):** AcCode, It Desc (the box under the grid), Bank Name, Chq Ac Name, Chq No, Clearing Dt (default the voucher date, selected), Amount, Charges, Kasar, next row. The Ac Name cell is skipped; Employee is reached only with Esc. Source: `tItDesc_KeyDown` `TR_CASH.cs:3757-3781` (BANK REC and BANK PAY go to `tbankName`), `tbankName_KeyDown` `:3729-3750`, `tChqPrintName_KeyDown` `:3699-3712` (stores cells 11 and 12, then `MSG.Col = 3`, the Chq No cell), grid columns `MSG_CLEAR` `:1754-1772`, Clearing Dt = `mVchDate` (`:1866`). A Bank Payment fills Chq Ac Name with the party name on the pick (`:2297-2300`). The Lite desktop has only the grid layout.

**Web (actual):** after the party the focus runs Party Name, Cheque No, Clearing Date (empty), Amount, Charges, Narration, Chq Ac Name, Bank Name, PAN, Kasar, with Voucher No, Date and Employee before the party; the grid takes Party, Name, Amount, Kasar, Remark. `PaymentForm.tsx` JSX order on main: Employee `:476`, Party `:482`, Party Name `:499`, Cheque No `:505`, Clearing Date `:514` (`clrDate` starts `''`, `:75`), Amount `:525`, Charges `:535`, Narration `:571`, Chq Ac Name `:581`, Bank Name `:590`, PAN `:601`, Kasar `:605`. Left empty, the save still posts the voucher date (CLR_DATE `2026-12-08T18:30:00Z`), so the stored value matches; the operator cannot see it.

**Needed:** in BANK mode, single party and grid, the order after the party is Narration, Bank Name, Chq Ac Name, Cheque No, Clearing Date, Amount, Charges, Kasar. Clearing Date shows the voucher date on open and follows a change of the voucher date until typed over. Employee is skipped by Enter (Esc reaches it), the read-only Name is not a stop, PAN is not a tab stop (the desktop has none; it only refuses over the cash limit). Same rule as U203 for Cash Received.

**Fix hint:** `PaymentForm.tsx` box order and the `clrDate` default from `vchDate`; `CashBankGrid.tsx` for the grid mode.

**How to verify:** with the keystrokes above the focus path is AcCode, Remark, Bank Name, Chq Ac Name, Chq No, Clearing Date (showing 08/12/2026), Amount, Charges, Kasar, next row; the saved CASH_DATA row has BANK_NAME `HDFC`, CHQ_PRINT_NAME `C3L RAMESH`, CHQ_NO `123456`, BANK_CHARGES 15, KASAR_AMT 5.

**Evidence:** desktop [`C3L-bankrec-s2-desk.png`](../evidence/C3/C3L-bankrec-s2-desk.png) (cursor in Bank Name after the remark), [`C3L-bankrec-s5-desk.png`](../evidence/C3/C3L-bankrec-s5-desk.png) (all boxes filled, Clearing Dt 08/12/2023), [`C3L-bankrec-esc-desk.png`](../evidence/C3/C3L-bankrec-esc-desk.png) (Employee focused after Esc); web [`C3L-bankrec-open-web.png`](../evidence/C3/C3L-bankrec-open-web.png), [`C3L-bankrec-walk-web.png`](../evidence/C3/C3L-bankrec-walk-web.png), [`C3L-bankpay-walk-web.png`](../evidence/C3/C3L-bankpay-walk-web.png), [`C3L-bankrec-saved-web.png`](../evidence/C3/C3L-bankrec-saved-web.png).

**Edition check:** the layout is decided by `FormMainBook` BANK REC / BANK PAY only (`TR_CASH.cs:3767-3774`); no `MsSoftType` branch except the F1 remark help.

**Related rows:** U203 (Cash Received order), U117 (done, added the boxes), B204 (saved values, fixed), U211 (text case).

---

<a id="c3-16"></a>
### C3-16 U242 Contra / Fine Jv: after Save the screen is not cleared like the desktop

**Severity / owner:** Low (the operator cannot see the next voucher number and the next entry starts on the old date). WP-V2G (follow-up). Effort S.

**Where:** Transaction > Contra Entry `/txn/contra` and Extratran > Fine Jv Entry `/txn/fine-jv`, `TR_CONTRA.cs`.

**Scenario:** save one Contra (DR `BANK` 5000, CR `CASH` 5000) and one Fine Jv (Gold, DR `100201` 5.500, CR `100202` 5.500) on both apps and look at the screen right after the save.

**Desktop (expected):** `CLEAR_DATA` (`TR_CONTRA.cs:2349-2418`) runs after the save: boxes blank, Vch Date back to the software date, Time now, Day, Vch No = the book's next number as a real value (`00003`), one blank row, Vch No focused (`:2417`), then the print box (`BtnPrint_Click`, `:2902`).

**Web (actual):** Contra: banner `Contra posted — Voucher #1`, grid empty, Voucher No a grey placeholder `00001` (should read `00002`, `contra/page.tsx:294`), Vch Date stays `09/12/2026` (`resetFormKeepResult`, `:228-262`, does not reset `vchDate`), focus in Employee with its list open; the voucher print shows in the page. Fine Jv: banner `Posted — Fine JV #3`, Voucher No placeholder `00001` although FJV 00001-00003 exist (`fine-jv/page.tsx:314`), date stays `10/12/2026`, focus stays in the DrFine cell, no print (G101); after a new save only rows, command key and clock are reset (`:285-291`).

**Needed:** after every save, Delete and Cancel on both screens: Voucher No holds the next number as its value (selected, focused), the date is today, the grid is blank. Not part of this row: the Fine Jv print (G101), the placeholder as such (B38).

**Fix hint:** reuse the Cash/Bank `numberAfterSave` and `writeNumber` logic (`PaymentForm.tsx:30, :130`) in both pages and reset `vchDate` in `resetFormKeepResult` and after a Fine Jv save.

**How to verify:** save a Contra; Voucher No reads the next number, the date is today, the focus is in Voucher No. Same for Fine Jv.

**Evidence:** desktop [`C3L-contra-saved-desk.png`](../evidence/C3/C3L-contra-saved-desk.png) (Vch No 00003, date 02/12/2026, print box), [`C3L-finejv-saved-desk.png`](../evidence/C3/C3L-finejv-saved-desk.png); web [`C3L-contra-saved-web.png`](../evidence/C3/C3L-contra-saved-web.png), [`C3L-finejv-saved-web.png`](../evidence/C3/C3L-finejv-saved-web.png), [`C3L-finejv-open-web.png`](../evidence/C3/C3L-finejv-open-web.png).

**Edition check:** `CLEAR_DATA` has no edition branch.

**Related rows:** B38, U116 (Cash/Bank done), G101, U216 (Time and Day).

**Verifier note:** the tester also reported that the Fine Jv Time is not refreshed after a save; the code calls `restartClock()` after a new save (`fine-jv/page.tsx:289`), so that part is not part of this row.

---

<a id="c3-17"></a>
### C3-17 U243 Fine Jv: Enter stops on the read-only Cr/Dr of the next row, and Esc does not reach Employee

**Severity / owner:** Low. WP-V2G (follow-up). Effort S.

**Where:** Extratran > Fine Jv Entry, `/txn/fine-jv`, `TR_CONTRA.cs`.

**Scenario:** web: Vch No, Enter, date, Enter (Item Type), Enter (Cr/Dr row 1), Enter, `100201` Enter, `t` Enter (CrFine row 1), Enter (DrFine row 1), `1.000`, Enter, then Enter again and Esc in several cells. Desktop: Fine Jv Entry, Vch No Enter, `10122023` Enter, Enter, Enter, `000201` Enter, Enter, `c3l fj's A` Enter, Enter, `5.500` Enter, `000202` Enter, Enter, `c3l fj b` Enter, `5.500` Enter, Enter, Esc.

**Desktop (expected):** after DrFine of row 1 the cursor goes straight to AcCode of row 2 (`000202` landed there); after the last Enter, Esc leaves the cell and focuses Employee ([`C3L-finejv-esc-desk.png`](../evidence/C3/C3L-finejv-esc-desk.png): 3 rows, totals 5.500 / 5.500, Employee focused). Source: `TR_CONTRA.cs:2032-2075` (row append, `MSG.Col = 2`) and `:2974-2994` (`TR_CONTRA_KeyDown` Esc: close if nothing typed, else leave the cell and focus `tEmpCode`).

**Web (actual):** Enter on DrFine row 1 focuses `Cr/Dr row 2`, a read-only input showing `CR` (`fine-jv/page.tsx:137` `focusLater('Cr/Dr row ' + (i + 2))`, input `:472-478`), and needs one more Enter to reach AcCode. Esc in a Fine Jv cell does nothing; the page has no Escape handler, where Contra's goes to Employee (`contra/page.tsx:272-279` `formKey`). The append case (Enter on the last row) already focuses AcCode (`:134-136`).

**Needed:** Enter after the last Fine cell of a row goes to the next row's AcCode, skipping the read-only Cr/Dr (as Contra's `amountKey` does); Esc moves to Employee when the entry was touched and closes the form when untouched. Why: a trained operator types a Fine Jv without looking at the screen.

**Fix hint:** `fine-jv/page.tsx` `fineKey` and a `formKey` like `contra/page.tsx:272`; `lib/contraKeys.ts` `fineEnter`.

**How to verify:** with the desktop key list above the Fine Jv fills with no Tab or mouse, and Esc ends in Employee.

**Evidence:** desktop [`C3L-finejv-item-desk.png`](../evidence/C3/C3L-finejv-item-desk.png) (cursor on Cr/Dr row 1), [`C3L-finejv-item2-desk.png`](../evidence/C3/C3L-finejv-item2-desk.png) (AcCode), [`C3L-finejv-esc-desk.png`](../evidence/C3/C3L-finejv-esc-desk.png); web [`C3L-finejv-walk-web.png`](../evidence/C3/C3L-finejv-walk-web.png), [`C3L-finejv-esc-web.png`](../evidence/C3/C3L-finejv-esc-web.png).

**Edition check:** Contra and Fine Jv share `TR_CONTRA`; only the date handler differs for Fine Jv; no edition branch.

**Related rows:** U108 (marked done; this is its remainder), U212 (Contra, fixed).

---

## Re-check of the earlier rows on Lite / 1b7f9b08 (2 Dec)

| Plan row | Finding | State on 1b7f9b08 | Evidence |
|---|---|---|---|
| B204 | C3-07 | Fixed: Bank Name, Chq Ac Name, Chq No, charges saved in BANK mode; payee filled on a Bank Payment pick | web BKR/00002, BKP/00002 SQL |
| U202 | C3-01 | Still reproduces: no book balance label on any cash/bank screen | [`C3L-cashrec-open-desk.png`](../evidence/C3/C3L-cashrec-open-desk.png), [`C3L-cashrec-open-web.png`](../evidence/C3/C3L-cashrec-open-web.png) |
| U203 | C3-03 | Still reproduces (Cash Received order) | [`C3L-cashrec-party-desk-desk.png`](../evidence/C3/C3L-cashrec-party-desk-desk.png), [`C3L-cashrec-multi-walk-web.png`](../evidence/C3/C3L-cashrec-multi-walk-web.png) |
| U204 | C3-04 | Time and Day still missing; next Voucher No fixed | [`C3L-cashrec-open-web.png`](../evidence/C3/C3L-cashrec-open-web.png) |
| U211 | C3-02 | Still reproduces on Cash/Bank; fixed on Contra and Fine Jv | [`C3L-cashrec-esc-desk-desk.png`](../evidence/C3/C3L-cashrec-esc-desk-desk.png), SQL |
| U212 | C3-05 | Fixed (Contra grid by Enter, Esc to Employee) | [`C3L-contra-walk-web.png`](../evidence/C3/C3L-contra-walk-web.png) |
| U213 | C3-06 | Confirm text fixed; `Delete Success.` still missing | [`C3L-cashpay-delok-desk.png`](../evidence/C3/C3L-cashpay-delok-desk.png), [`C3L-cashpay-deleted-web.png`](../evidence/C3/C3L-cashpay-deleted-web.png) |
| U214 | C3-08 | Fixed on Contra and Fine Jv; Cash/Bank still has no `<` `>` | [`C3L-contra-open-web.png`](../evidence/C3/C3L-contra-open-web.png) |
| U215 | C3-10 | Still reproduces | [`C3L-cashrec-zero-desk.png`](../evidence/C3/C3L-cashrec-zero-desk.png) |
| U216 | C3-11 | Fixed (Time, Day, CrFine, DrFine) | [`C3L-finejv-open-web.png`](../evidence/C3/C3L-finejv-open-web.png) |
| U217 | C3-12 | Fixed (no red chip) | [`C3L-contra-open-web.png`](../evidence/C3/C3L-contra-open-web.png), [`C3L-contra-saved-web.png`](../evidence/C3/C3L-contra-saved-web.png) |
| U218 | C3-13 | Fixed on Cash/Bank (checkbox still open) | [`C3L-cashpay-edit-saved-web.png`](../evidence/C3/C3L-cashpay-edit-saved-web.png) |
| B141 | C3-09 | Cash/Bank Employee still reproduces | log `Enter on empty employee -> Party account` |
| B38 | C3-16 | Cash/Bank fixed; Contra and Fine Jv still placeholder | [`C3L-contra-saved-web.png`](../evidence/C3/C3L-contra-saved-web.png), [`C3L-finejv-open-web.png`](../evidence/C3/C3L-finejv-open-web.png) |
| G101 | C3-16 | Fine Jv still shows no print after a save | [`C3L-finejv-saved-web.png`](../evidence/C3/C3L-finejv-saved-web.png) |

## Rejected

- **C3-15 (Contra book `CON` seeded inward, a saved Contra writes no AC_DATA rows).** Recorded in `docs/handbook/web/desktop-adaptations.md:339-347`: `Contra_Ledr` posts only for `MAIN_BOOK CONTRA` with `BOOK_INOUT O` (`Ac_Ledr.cs:842-846`), the desktop's own default book "Contra Entry 1" (`MS_UPDATE.cs:19789`) is inward as is the web's `CON`, and the book is set to Outword in Books. Book 017 of the demo is the Party Opening book (`TR_AC_OPBL.cs:3324`). B108 is done. Whether the web seed should be outward is a product call for the lead.

## Not covered by the tester (cut off 20:09 on 2 Dec)

- The Lite voucher table for Bank Payment, Contra and Fine Jv was never filled in (no voucher numbers or contents recorded).
- The Lite coverage section was not refreshed: Bank Payment was re-checked only for the payee and the walk; no re-check of B109 (Fine Jv F1 list total), of Fine Jv edit and delete on the desktop, of B118 (stale payee after a cheque save), of the F1 lists of the four cash/bank menus on Lite, of timing on Lite.
- Lock-date and cash-limit refusals (shared `CO_SET`, source-checked only), the voucher prints and the cheque print (Crystal Reports runtime missing on the lab laptop), the Ledger and Cash Bank rows for these vouchers (Cash Bank opened once).
- Noted but not web findings: Bank Payment leg numbers 105-108 on the running desktop against 107-110 in `Ac_Ledr.cs` (the web follows the source, D13); Contra / Fine Jv AC_DATA.IT_DESC blank and HD_VCH_NO `00001` on the running desktop; Fine Jv DrFine `5.125` shown as `5.13` on the desktop.
