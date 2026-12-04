# Win(2) desktop-vs-web comparison, batch 13, C6 company utilities on Lite (Claude tester)

Full detail behind the plan rows U245, U246 and G207-G209 of `orchestration/LITE-FINISH-PLAN.md`. Lab: 2 Dec 2026, the Lite desktop (NextDm Jul 2025, company 01, year 2023-24, title bar `ABC - L`) against the web `main` 1b7f9b08 (company 01 Demo Jeweller, year 2026-27). Menus: Company tab, Company, Year Create, Balance TrFr, Books, User Create, Data Refresh, Data Backup, and Other > Data Import. Every finding was checked against the desktop source `unified/src/csharp/DataCareNext/` and `origin/main`. Scratch objects created on purpose: book `C61` "C6 TEST" and user `C6USER` on both apps. Nothing else was saved; Create, Transfer, Apply, Backup and Restore were not pressed.

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| G207 | Company > Balance TrFr | Bill Os Trfr (open credit bills) is not carried | Medium | WP-C1F |
| G208 | Company > Balance TrFr | Bill Orna Isu (bills with the ornament not yet issued) is not carried | Low | WP-C1F |
| G209 | Company > Balance TrFr | Item Lot Trfr (open lots) is not carried | Low | WP-C1F |
| U245 | Company > Year Create | No Cancel and no Exit button | Low | WP-C1F |
| U246 | Company > Company | No Exit button | Low | WP-C1F |

---

<a id="c6-01"></a>
### C6-01 G207-G209 Balance TrFr: the Lite desktop shows 15 buttons, the web 5; three of the other ten are Lite gaps

**Severity / owner:** medium (carry-over of open items at year end). WP-C1F.

**Where:** Company > Balance TrFr (`BtmSchm.cs`, form MS_BAL_TRFR), web `/company/balance-transfer`.

**Scenario:** open the screen in the last year of the company. Both apps show `There Are Not Found New Year Please Creat New Year And Try....` first, then the Transfer Year box. Nothing was pressed.

**Desktop (expected):** Ac Balence, Item Stock, Tag Stock, Sales Order, Approval, Scheme, Dhiran, Loan (left); Bill Os Trfr, Time Ldr Trfr, Bill Orna Isu, Reparing Trfr, Vp Trfr, Order Traking, Item Lot Trfr (middle); Bullion Trfr (right). The source has no `MsSoftType` condition on them; only Bill Orna Isu (`MsOsBillOrnaIsu = 'N'`, `BtmSchm.cs:2081-2084`; blank means Y, `MS_OPNCOMP.cs:1144-1147`), Jadtar and Mfg are conditional.

**Web (actual):** Ac Balance, Item Stock, Tag Stock, Sales Order, Approval, plus Exit and Cancel (`balanceTransfer.ts:53-82`).

**Which are Lite gaps:** Lite scope is the 49 `SM_TYPE 'L'` menus (`web/apps/web/lib/liteMenus.ts`; plan section 1; `desktop-adaptations.md`: features no Lite business can reach are left dormant). A transfer is a gap only when a Lite menu writes the table it carries.
- Bill Os Trfr: Lite Sales writes `BILL_OS_DATA` for every named customer (`sales.ts:1990-1992`); the web's bill-wise outstanding reads the session year only (`reports.ts:228-232`). G207.
- Bill Orna Isu: Lite Sales stores `ORNA_ISU` (`sales.ts:1482`); the button copies the bills still `N`, for a company with that setting. G208.
- Item Lot Trfr: Lite Purchase, Sales, Stock Adjust and Tag Cancel write `LOT_DETL`. G209.
Each row first asks to prove whether the readers already span years (single database); if so the row closes with a record in `desktop-adaptations.md`.

**Visible on the Lite desktop but out of Lite scope (open owner note, no row):** Scheme, Dhiran, Loan, Time Ldr Trfr (OP_LDR feeds Debit Ageing, hidden in Lite), Reparing Trfr, Vp Trfr, Order Traking, Bullion Trfr. Their menus are not in the Lite list; the desktop form shows the buttons because it has no edition condition. Decision open: keep them hidden on the web (as now) or show them disabled.

**Verify:** create a next year in a company with an unpaid credit bill, a bill with the ornament not issued and an open lot; press Ac Balance and the new buttons; the next-year reports show the same open figures.

**Evidence:** [`C6-baltr-afterok-desk.png`](../evidence/C6/C6-baltr-afterok-desk.png), [`C6-baltr-open-desk.png`](../evidence/C6/C6-baltr-open-desk.png), [`C6-baltr-open-web.png`](../evidence/C6/C6-baltr-open-web.png).

**Edition check:** screenshot shows the Lite desktop; no edition condition on the buttons.

**Related rows:** G42 (Item Stock average touch), B125 / B126 (done). None of them lists these buttons.

---

<a id="c6-02"></a>
### C6-02 U245, U246 Year Create has no Cancel and no Exit; Company has no Exit

**Severity / owner:** low. WP-C1F. Effort S.

**Where:** Company > Year Create (`/masters/year-create`) and Company > Company (`/masters/companies`).

**Scenario:** open each screen on both apps.

**Desktop (expected):** the bottom bar of every form: Print, Save, Cancel, Delete, Exit. Year Create opens with 2026-2027 / 01/04/2026 / 31/03/2027; Cancel recomputes those (`MS_YEAR.cs:993-1055`); Exit `BtnExit_Click` :922; Esc closes (:951-957). Company Exit: `MS_COMPANY.cs:5991`.

**Web (actual):** Year Create has Print and a "Create Year" button only; Esc is the only way out (`year-create/page.tsx:173-176`). Company has New, Edit, Save, Cancel, Delete, Print, no Exit. The shared bar of U04 (WP-A2) has not reached these two pages. Year Create Delete is a recorded adaptation.

**Verify:** type 2030-2031 in Year Create, Cancel restores the defaults; Exit and Alt+X leave both pages.

**Evidence:** [`C6-year-open-desk.png`](../evidence/C6/C6-year-open-desk.png), [`C6-year-open-web.png`](../evidence/C6/C6-year-open-web.png), [`C6-company-open-desk.png`](../evidence/C6/C6-company-open-desk.png), [`C6-company-open-web.png`](../evidence/C6/C6-company-open-web.png).

**Edition check:** no edition condition on these buttons.

**Related rows:** U04 (action bar, extended), U19 / U124 (Year Create session and defaults, done).

---

## Reference specs (desktop side, from the source)

- [`specs/C6-company.md`](specs/C6-company.md): Company Master: fields, keys, save into CO_MAST, delete, Lite refusal of a second company.
- [`specs/C6-year-create.md`](specs/C6-year-create.md): Year Create: boxes, defaults, Save creates a whole new year database and exits the program.
- [`specs/C6-balance-trfr.md`](specs/C6-balance-trfr.md): Balance TrFr: the 15 buttons, what each copies into the next year, edition and rerun behaviour.
- [`specs/C6-data-refresh.md`](specs/C6-data-refresh.md): Data Refresh: the six Lite buttons, Account and Stock rebuild order, rights and messages.
- [`specs/C6-data-backup.md`](specs/C6-data-backup.md): Data Backup: path, file names, the two BAK files, the hidden Restore.
- [`specs/C6-data-import.md`](specs/C6-data-import.md): Data Import: how the hidden menu is reached and the Lite Soft five-step import (source only).

## Matching results (not findings)

- Books: C61 "C6 TEST" saves on both apps with `Data Are Saved.`, BOOK_DATA (CUR_USE Y, MAIN_BOOK OTH INC, ITM_TYPE A, BOOK_INOUT I, BOOK_TYPE F, DATA_TYPE A) and three BOOK_DETL rows. The Data type select in Lite is an owner decision (`books.mjs:650-654`); the other differences are data (web demo chart, location, user).
- User Create: C6USER saves with `User Are Created.`, a LOGIN_MAST row (CATG U) and USER_SET rows with all four rights Y. Recorded differences: minimum password length and hash, the inert Data types panel, USER_SET for two locations, Menu Update (Q02).
- Company: the three tabs show the same Lite fields; Http/Ftp path (Q03) and Lock Date are recorded.
- Balance TrFr first message, Data Refresh and Data Backup screens and texts match the source and the recorded adaptations (Q16-Q19, U103).

## Not covered

- The Data Import desktop screen: the menu is hidden (`MDI_FORM.cs:11872-11875`), Ctrl+O shows it only when the Estimate Reset entry exists (`:12598-12603`); the saved picture [`C6-import-open-desk.png`](../evidence/desktop/C6-import-open-desk.png) is a 1-pixel strip, so there is no usable desktop picture and no finding.
- Pressing Create Year, any Transfer button, Apply, Backup or Restore (forbidden). The behaviour of the carries on a real next year (none exists in Next23) is therefore from the source only.
- Data Refresh Print-right difference (desktop checks it in Account and Stock only, the web needs it for six actions) is source only and was not filed.

## Incident

The tester's stray Exit click, meant for the Books form, closed another lane's empty "Sales 2" Estimate tab on the desktop. The estimate was empty, no prompt appeared and nothing was saved; "Purchase 1" stayed open. A coordinate click while the Books tab was not yet open landed in a Sales grid cell (nothing typed).
