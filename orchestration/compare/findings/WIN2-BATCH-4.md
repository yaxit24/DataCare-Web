# Win(2) desktop-vs-web comparison, batch 4, lane C4 (part 1: Item Opening, Tag Opening, Only Tag Entry, Approval Isu, Approval Rtn): developer findings

Full detail behind the plan rows B215, U223-U227 of `orchestration/LITE-FINISH-PLAN.md` (part 2 of lane C4, Tag Cancel / Tag Print / Stock Adjust, follows in the same file). Lab: 2 Dec 2026, Lite desktop (NextDm Jul 2025, company 01, year 2023-24, working-year date 01/12/2023) against web `main` 71d4c6ed; every claim re-checked on 2 Dec against the Jun 2026 desktop source and `origin/main` e55f7acf. Since the tested build `origin/main` moved two things that matter here: WP-M2 (#359) rebuilt Tag Opening (arithmetic, stones, employee, product-based tag numbers), and WP-X2F (#376) added the modal MS_HELP to `LookupPicker`; findings were narrowed to what still differs. Parties: `C1 RAMESH` (desktop `000203`, web `100203`). Master-data and book-code differences that are not defects (web has an extra `GOLD` item; books `TUR`/`TRR`/`TOP`/`TGN` against desktop `018`/`019`/`000`) are not reported. Full desktop reference specs: [`C4-approval-isu.md`](specs/C4-approval-isu.md), [`C4-approval-rtn.md`](specs/C4-approval-rtn.md), [`C4-tag-opening.md`](specs/C4-tag-opening.md).

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| B215 | Extratran > Approval Isu | Row does no Net Wt / Fine / Labour amount / L Type arithmetic; typed edits and tag-less lines save fine 0, amount 0 | Medium | WP-V3 |
| U223 | Master > Item Opening | Grid wider than 1366 px; LbrAmt, OthAmt, NetAmt and totals off screen | Low | WP-M1 (follow-up) |
| U224 | Approval Isu / Rtn | After Save the desktop clears and opens the copies dialog; web keeps the voucher | Low | WP-V3 |
| U225 | Approval Isu | TagNo help: blank Enter, `N` untagged row, `Duplicate Tag No` on pick | Medium | WP-V3 |
| U226 | Approval Isu / Rtn | Enter order: Employee / Vch Desc before the lines; read-only boxes are tab stops | Low | WP-V3 |
| U227 | Master > Tag Opening, Only Tag Entry | Enter order starts at Tag No; no LCode / LType cells; L Type default | Low | WP-M2 (follow-up) |

---

<a id="b215"></a>
### B215 — Approval Isu: the row does no Net Wt, Fine, Labour amount or default L Type arithmetic; typed edits and tag-less lines save fine 0 and amount 0

**Severity / owner:** Medium (the stock-out row, the approval report and the printed slip carry fine 0 / amount 0 for those lines). WP-V3. Effort M.

**Where:** Extratran > Approval Isu, `/txn/tour` (`ApprovalVoucherForm kind="issue"`), `TR_APR_ISU.cs`.

**Scenario:** a tag with Design D1, Size 8, 1 pc, Gross 5.250, Less 0.250, labour rate 450, L Type G, party `C1 RAMESH`. Desktop: Master > Tag Opening saved the tag (ORG00002, Oth 100). Tran 2 > Approval Isu: Vch No Enter, Vch Date `01/12/2023` Enter, Party Code Enter (help), `C1 RAMESH`, Enter; TagNo Enter (help), `ORG00002`, Enter; Esc (to Employee); Alt+S. Web: Sidebar Extratran > Approval Isu, Party Code `100203` Enter, TagNo `ORG000001` Enter, the tag fills; type Net `5`, Enter; Vch Desc `C4 ISSUE TEST`; Save.

**Desktop (expected):** every cell left runs `CommPassTotal` (`TR_APR_ISU.cs:3724`):

- NetWt (col 17) = GrWt - LsWt, 3 decimals, when Gross changed since last worked out or both Ls and Gr are non-zero (`:3955-3992`).
- Fine (col 22) = (Net + GhtWt) x (Touch + West%) / 100, or Net + GhtWt when Touch + West% is 0 (`:4008-4067`).
- ItAmt by rate type, `Math.Round(x, 0)` (`:4184-4196`); with a Lbr% the LbrRate = Rate x Lbr% / 100 (`:4207`).
- LbrAmt by L Type: P = Pcs x rate; N = Net x rate, or (Net + GhtWt) x rate unless `MsLbrWithGht = 'N'`; K = (Net + GhtWt) x rate / 1000; every other letter (G) = GrWt x rate; `Math.Round(x, 0)`, which rounds half to even (`:4228-4270`). 5.250 x 450 = 2362.5, shown 2362.
- NetAmt = ItAmt + LbrAmt + OthAmt + Mrp - LDiscAmt, 1 decimal (`:3942`).
- L Type of a new row = the company setting `MsLbrType` (`:3413`), `G` on the tested company; a picked tag or issue line copies its own `LBR_TYPE` (`:4665`).
- KrNwt = GrWt - KrLs (`:3979`).

After the tag is chosen the row reads Net 5.000, Fine 5.000, LType G, LbrRate 450.00, LbrAmt 2362.0, total row 5.250 / 0.250 / 5.000 / 5.000 / 2362.0. Saved (book 018, vch 00001) APR_DETL ITM_NWT 5, ITM_FINE 5, LBR_TYPE G, LBR_AMT 2362, OTH_AMT 100, NET_AMT 2462, KR_NET_WT 5, KR_FINE 5; MAIN_STOCK (ITM_SIGN `-`, TR_TYPE `O`) ITM_NWT 5, ITM_FINE 5, LBR_AMT 2362, OTH_AMT 100, KR_NWT 5, KR_FINE 5. The print shows Net Amount 2462.00.

**Web (actual):** the picked tag fills Gross 5.25, Net 0, Fine 0, LbrRate 450, LbrAmt 0, NetAmt 0, L Type blank; typing Net `5` Enter leaves Fine 0 (header `Net 5 g · Fine 0 g`). Saved APR_DETL TUR/00003: ITM_NWT 5.000, ITM_FINE 0, LBR_TYPE '', LBR_AMT 0, NET_AMT 0, KR_NET_WT 0, KR_FINE 0; MAIN_STOCK ITM_FINE 0, LBR_AMT 0; print Net Amount 0.00. Code: `web/apps/web/components/ApprovalGrid.tsx:281-296` (`set` recomputes only NetAmt, and only when an amount cell changes), `:228-233` (`approvalFine` returns a non-empty typed Fine before the formula), `:306-372` (`fillTag` copies the tag's stored values), blank row L Type `''` (`:114`); `web/apps/api/src/modules/tour/approvalRows.ts:332, :361-375` (writes the row as it is, KR_NET_WT / KR_FINE as typed). The tester's tag was made by the web before B33 was fixed, so its own Net, Fine and LbrAmt were already 0; a tag made by the fixed Tag Opening carries worked values, so the tag pick itself is right on `main`. What still fails: a typed Gross, Less, Rate or Lbr rate change, an item-picked (tag-less) line, a tag from before B33.

**Needed:** work the row as the desktop on blur/Enter of each cell (rules above), let a stored Fine give way to the formula when Net, Touch, West or Ght change, default L Type from the setting, and save the worked columns (ITM_FINE, LBR_TYPE, LBR_AMT, NET_AMT, KR_NET_WT, KR_FINE) in APR_DETL and MAIN_STOCK. **Why:** stock fine, the approval report and the party's printed slip are wrong for any line that is not a pure tag pick.

**Fix hint:** `ApprovalGrid.tsx` (a `recalcLine` beside `approvalNetAmount`, called from `set` for the cells that feed it; reuse the rounding helper of `tagOpeningGrid.ts`, `roundHalfEven`), `approvalFine`; `modules/tour/approvalRows.ts` (KR_* from the worked values).

**Verify:** create a tag in the fixed Tag Opening (Gr 5.25, Ls 0.25, Lbr 450, type G), pick it in Approval Isu: row Net 5.000, Fine 5.000, L Type G, LbrAmt 2362.00. Then type Gross 6 on the row: Net 5.750, LbrAmt 2700. Save, then `SELECT "ITM_NWT","ITM_FINE","LBR_TYPE","LBR_AMT","NET_AMT","KR_NET_WT","KR_FINE" FROM "APR_DETL" WHERE "CO_BOOK"='TUR' AND "VCH_NO"='<n>'` and the same columns of `"MAIN_STOCK"`: fine and amounts match the row; print Net Amount equals the sum. Desktop: `SELECT ITM_NWT,ITM_FINE,LBR_TYPE,LBR_AMT,NET_AMT,KR_NET_WT,KR_FINE FROM APR_DETL WHERE CO_BOOK='018' AND VCH_NO='00001'`.

**Evidence:** C4-02; desktop [`C4-ai-before-save-desk.png`](../evidence/C4/C4-ai-before-save-desk.png), [`C4-ai-after-save2-desk.png`](../evidence/C4/C4-ai-after-save2-desk.png), print [`C4-ai-view-desk.png`](../evidence/C4/C4-ai-view-desk.png); web [`C4-ai-tagfilled-web.png`](../evidence/C4/C4-ai-tagfilled-web.png), [`C4-ai-fullgrid-web.png`](../evidence/C4/C4-ai-fullgrid-web.png), [`C4-ai-web-after-save-web.png`](../evidence/C4/C4-ai-web-after-save-web.png), [`C4-ai-web-print-popup-web.png`](../evidence/C4/C4-ai-web-print-popup-web.png).

**Edition check:** no `MsSoftType` / registration test on the cited lines (`CommPassTotal :3724-4314`, `BtnSave_Click :6007-6445`); the grid columns used are the Lite columns. The `MsSoftType` terms in the file (`:2437, :7516, :8100`) are elsewhere.

**Related rows:** B33 (Tag Opening arithmetic, done), B112 (fake component row, done), B115 (Approval Rtn party), G27 / G28 (return side), U226 (Enter order).

---

<a id="u223"></a>
### U223 — Item Opening: the grid is wider than 1366 px; LbrAmt, OthAmt, NetAmt and their totals are off screen

**Severity / owner:** Low. WP-M1 (follow-up). Effort S.

**Where:** Master > Item Opening, `/txn/item-opening`, `TR_ITM_OPBL.cs`.

**Scenario:** 1366x768 on both. Desktop: Master > Item Opening, It Type `Gold`, Enter. Web: sidebar Master > Item Opening, choose `Gold`.

**Desktop (expected):** 17 grid columns (Sr, ItCode, Item Name, Rtype, Pcs, GrWt, NetWt, Touch, West%, Fine, Rate, ItmAmt, LType, LRate, LbrAmt, OthAmt, NetAmt; ItType hidden) with widths of 450-2300 twips (`TR_ITM_OPBL.cs:694-783`, about 1130 px) all fit, and the Total row under the grid ends with the NetAmt total (63793.00).

**Web (actual):** the table sits in a panel with `overflowX: auto` (`web/apps/web/app/(app)/txn/item-opening/page.tsx:482`); number cells are 72 px, the name 160 px (`:521`), so the table is 1277 px in a 1088 px panel: LbrAmt is cut in half, OthAmt and NetAmt (and the NetAmt total) need a horizontal scroll.

**Needed:** all 16 visible columns and the Total row visible at 1366x768 without horizontal scrolling (number cells about 60 px); when the page does scroll, the cell that gets focus is scrolled into view. **Why:** the operator checks NetAmt and the Total after each row; hidden columns are skipped or mistyped.

**Fix hint:** `item-opening/page.tsx:521` widths and the cell font; the shared sidebar takes 232 px, so keep the grid compact (U02 handles the shared shell only).

**Verify:** at 1366x768, Gold chosen: in the page, `const t=document.querySelector('table[aria-label="Item opening grid"]'); t.parentElement.scrollWidth <= t.parentElement.clientWidth` and the NetAmt header and total are in the screenshot. No SQL (display only).

**Evidence:** C4-01; desktop [`C4-io-walk-desk.png`](../evidence/C4/C4-io-walk-desk.png); web [`C4-io-gold-web.png`](../evidence/C4/C4-io-gold-web.png), [`C4-io-after-save-web.png`](../evidence/C4/C4-io-after-save-web.png).

**Edition check:** Item Opening has no registration branch (`TR_ITM_OPBL.cs:1032-1245` reads only user rights and theme). Desktop shows the same columns for every edition.

**Related rows:** U02 (per-screen overflow stays with each lane; its list names Sales/Purchase only), G38 (Item Opening book 000 note, done).

---

<a id="u224"></a>
### U224 — Approval Isu / Rtn: after Save the desktop clears the form and opens the copies dialog; the web keeps the voucher with a "Saved" banner

**Severity / owner:** Low. WP-V3. Effort M.

**Where:** Approval Isu `/txn/tour`, Approval Rtn `/txn/tour-return`, `ApprovalVoucherForm.tsx`.

**Scenario:** finish the B215 scenario and Save (desktop Alt+S, web Save). Return: desktop Tran 2 > Approval Rtn, Vch Date `01/12/2023`, Enter on Isu No opens the pending list, Enter, Enter (`All Item In This Voucher Import?` Yes), Alt+S; web `Original Issue Vch No` `00003`, Load lines, Party Code `100203`, Save.

**Desktop (expected):** no confirmation message. After the stock writes the screen clears at once (next Vch No 00002, party and grid empty) and a dialog with check boxes `Original` (ticked), `Duplicate`, `Triplicate` and buttons `View`, `Print`, `Exit` opens; `View` shows the Crystal report `Approval Issue` / `Approval Return`. Source: `TR_APR_ISU.cs:6430-6445` (`CurPrnVch = tVchNo.Text; CLEAR_DATA(); BtnPrint_Click(...)`); when the form was opened from another form (`FormVchNo` set) it clears and closes instead.

**Web (actual):** banner `Saved — Approval Issue #3` / `Saved — Approval Return #2`, the voucher stays on screen, the button changes to `Update #00003`, Delete is enabled, no copies dialog; Print is a separate button that opens `/api/tour/00003/print?coBook=TUR&format=html` in a popup (`web/apps/web/components/ApprovalVoucherForm.tsx:215-218` status, `:243-249` print, `:501` button).

**Needed:** after a successful Save, reset to a new voucher (next Vch No, empty party and lines) and open the shared print choice (copies Original / Duplicate / Triplicate, View / Print / Exit; D8: same content, web layout) as Sales does. **Why:** a trained operator saves and hands the slip over with the same keystrokes; staying on the saved voucher invites a second Save that edits it.

**Fix hint:** the save handler in `ApprovalVoucherForm.tsx`: call `reset()` and the shared print dialog used by Sales / Sales Return (U20 added it for the return).

**Verify:** save an issue: the form shows the next Vch No with empty lines and the print choice appears. `SELECT max("VCH_NO") FROM "APR_DATA" WHERE "CO_BOOK"='TUR'` equals the number printed.

**Evidence:** C4-03; desktop [`C4-ai-after-save2-desk.png`](../evidence/C4/C4-ai-after-save2-desk.png), [`C4-ai-view-desk.png`](../evidence/C4/C4-ai-view-desk.png), [`C4-ar-view-desk.png`](../evidence/C4/C4-ar-view-desk.png); web [`C4-ai-web-after-save-web.png`](../evidence/C4/C4-ai-web-after-save-web.png), [`C4-ar-web-saved-web.png`](../evidence/C4/C4-ar-web-saved-web.png).

**Edition check:** the print call is not registration dependent (`BtnSave_Click :6430-6445`).

**Related rows:** U20 (same for Sales Return, done), G101 (Cash/Bank/Fine Jv), U100 (messages).

---

<a id="u225"></a>
### U225 — Approval Isu: TagNo help differs: blank Enter does not open it, no `N` untagged row, `Duplicate Tag No` only at Save, no message for a tag not in stock

**Severity / owner:** Medium. WP-V3. Effort S.

**Where:** Approval Isu, TagNo cell, `ApprovalGrid.tsx`.

**Scenario:** Party `C1 RAMESH`; desktop TagNo cell Enter. Web: click `TagNo line 1`, Enter on the empty box; then type `ORG0`; pick the same tag on two lines; type an unknown tag.

**Desktop (expected):** Enter on an empty TagNo opens `DataCare Help` with columns TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt, listing every tag in stock plus a first row `N` per item (untagged stock, here ORG 2.000 / 2.000). Choosing a tag already in the voucher shows the box `Duplicate Tag No` at once (`TR_APR_ISU.cs:4795-4823, :5005`). The row is filled in full.

**Web (actual):** the picker now opens a modal help on F1 or an unknown code with TagNo, DesignNoL, ItNameL, ItCodeL, GrWt, NetWt, Mrp (`web/apps/web/lib/lookupHelp.ts:95-105`, since WP-X2F). Differences left: Enter on a blank TagNo does not open it, because `LookupPicker` opens help on a blank code only for a `required` box (`LookupPicker.tsx:52-54`) and `ApprovalGrid.tsx:431-438` does not pass it; the list has no `N` row (`web/apps/api/src/modules/masters/lookup.ts:323-400`); a repeated tag is accepted on screen and refused by the API at Save (`Duplicate Tag No`, 400 from `POST /api/tour/issue`); an unknown tag (`ORG000002`, cancelled) stays in the cell with no message.

**Needed:** blank Enter opens the help; add the `N` row per item with untagged stock (the grid already turns tag `N` into a tag-less line, `ApprovalGrid.tsx:147`); show `Duplicate Tag No` when the same tag is chosen twice in the voucher; a message when the typed tag is not in stock. **Why:** the operator picks the piece by design and weight, and loose stock is issued through the `N` line.

**Fix hint:** pass `required` on the TagNo `LookupPicker`; extend `lookupAvailableTags` with the `N` rows when `help=Y`; duplicate check in the `onPick` / `onChange` path of `ApprovalGrid.tsx`.

**Verify:** Enter on an empty TagNo: the list shows design and weights and an `N` row; choose a tag on two lines: `Duplicate Tag No`.

**Evidence:** C4-04; desktop [`C4-ai-taghelp-desk.png`](../evidence/C4/C4-ai-taghelp-desk.png), [`C4-ai-msg1-desk.png`](../evidence/C4/C4-ai-msg1-desk.png); web [`C4-ai-tagpick-web.png`](../evidence/C4/C4-ai-tagpick-web.png), [`C4-ai-web-duptag-web.png`](../evidence/C4/C4-ai-web-duptag-web.png), [`C4-ai-web-dup-save-web.png`](../evidence/C4/C4-ai-web-dup-save-web.png).

**Edition check:** no registration branch in the TagNo help (`TR_APR_ISU.cs` TEXT_ENTRY_KeyDown); Lite uses the book APR ISU only.

**Related rows:** G27 / G28 (return side), U125 (HelpDialog on LookupPicker), B32 (blank Enter in mandatory pickers).

---

<a id="u226"></a>
### U226 — Approval Isu / Rtn: Enter order: Employee and Vch Desc come before the lines on the web, after them on the desktop; read-only boxes are tab stops

**Severity / owner:** Low. WP-V3. Effort S.

**Where:** Approval Isu and Approval Rtn headers, `ApprovalVoucherForm.tsx`.

**Scenario:** open both screens and press Enter / Tab through the header.

**Desktop (expected):** Vch No (Enter loads a saved number; F1 list, Up last, Down first) -> Vch Date -> [Isu No / year / book on the return] -> Party Code (F1 list, name read-only) -> grid -> Esc from the grid -> Employee (code, then name) -> Vch Desc -> Save, then `< >`, Whatsapp, Print, Save, Cancel, Delete, Exit. Time and day sit beside the date, display only (`TR_APR_ISU.cs:7188-7212, :7222-7240, :7355, :7467, :7504-7512, :6694-6710`).

**Web (actual):** Vch No, Load, Book list, Vch Date, Hidden Vch No, Time, Day, Year, Location, Party Code, Party Name, Employee Code, Employee Name, Vch Desc, then the grid (Item, Tag, Pcs, Gross, Net Wt, Touch%, Fine); on the return also Issue book, Original Issue Year, Original Issue Vch No, Load lines. About 45 Tab stops (`web/apps/web/components/ApprovalVoucherForm.tsx:279-445`; read-only inputs `:328, :334, :340, :346, :352` stay focusable). U06 covers only the Book box overlapping the date.

**Needed:** Enter order Vch No -> Date -> Party -> first line -> (Esc) Employee -> Vch Desc -> Save; Hidden Vch No, Time, Day, Year, Location skipped. **Why:** 20+ Tab presses per voucher; operators trained on the desktop Enter flow.

**Fix hint:** move the Employee / Vch Desc block under the grid, add `tabIndex={-1}` to the read-only inputs, route Enter from Date to Party and from Party to the first TagNo.

**Verify:** from Vch No, Enter reaches Party in 2 presses and the first TagNo in 3; Esc in the grid goes to Employee.

**Evidence:** C4-05; desktop [`C4-ai-after-party-desk.png`](../evidence/C4/C4-ai-after-party-desk.png), [`C4-ai-before-save-desk.png`](../evidence/C4/C4-ai-before-save-desk.png); web [`C4-ai-tabwalk-open-web.png`](../evidence/C4/C4-ai-tabwalk-open-web.png), [`C4-ar-tabwalk-open-web.png`](../evidence/C4/C4-ar-tabwalk-open-web.png).

**Edition check:** header controls are the same for every edition (`TR_APR_ISU.cs` InitializeComponent `:1622+`).

**Related rows:** U06, U15 (voucher navigation), U104 (focus on open), G25 / G26.

---

<a id="u227"></a>
### U227 — Tag Opening / Only Tag Entry: the Enter order starts at Tag No then Item and has no LCode / LType cells; the desktop starts at ItCode and defaults L Type from the company setting

**Severity / owner:** Low. WP-M2 (follow-up). Effort S.

**Where:** Master > Tag Opening and Only Tag Entry, `/txn/tag-opening`, `TR_TAG_OPBL.cs`.

**Scenario:** desktop Master > Tag Opening, Vch Date `01/12/2023` Enter, It Type `Gold` Enter, then Enter on each cell noting the cursor. Web: `txn/tag-opening`, click the first Tag No cell and press Enter.

**Desktop (expected):** ItCode (Enter on a blank cell opens `ItemName | ItCode | Group` for the It Type: 999 GOLD, GOLD ORNAMETNS, OLD GOLD) -> TagNo (filled by itself: `ORG00003`) -> Counter (Enter opens help `MAIN STOCK`) -> Design -> Size -> HuId -> Pcs (default 1) -> GrWt (a non-zero value jumps to the stones grid, Esc returns) -> LsWt -> NetWt (`5.000`, filled) -> LCode -> LType (default the company setting `MsLbrType`, `G` on the tested company) -> LbrRate -> LbrAmt -> OthAmt -> PrCost -> MMargin -> MainMrp -> Mrp -> Image -> KrCod -> next row. Column order and visibility come from the column list `MSG_CLEAR` (`TR_TAG_OPBL.cs:5060-5230`; hide rules from the company's `RsClDetl` table, BOOK_NAME `TAG_DETL`); LType default `:5555`, `:8174`. Header: Vch No (F1), Vch Date, time, day, It Type, Print file Name + Set; below the grid HuWt / HuId2-4, Employee, Vch Desc, Lable Skip, image buttons, `< >` and Exel. Save button `Save`.

**Web (actual):** on `main` after WP-M2: Tag No (auto) -> Item -> Ctr (`001`) -> Design -> Size -> Pcs (1) -> Gross -> Ls Wt -> Net -> Touch% -> Fine (read-only) -> Lbr% -> LbrRate -> OthAmt -> MRP (`web/apps/web/app/(app)/txn/tag-opening/page.tsx:1131-1200`). L Type, LCode and LbrAmt are only in the Full grid / desktop fields panel and the blank row's L Type is `''` (`:317`), so a typed labour rate has no type until one is chosen there. Touch% and Fine show on every company, where the desktop hides Touch / West / Fine by the company column setup. The save button reads `Load Opening Stock` (`:1313`). Since the tested build WP-M2 added the stones grid (G103), Employee and Vch Desc (G34), the Net / labour arithmetic (B33) and the Item Type combo; those are no longer open.

**Needed:** Enter order ItCode -> TagNo -> Counter -> Design -> Size -> HuId -> Pcs -> GrWt (then stones) -> LsWt -> NetWt -> LCode -> LType (default from the setting) -> LbrRate -> LbrAmt -> OthAmt ...; the item cell opens the item list with the product group; honour the company's column setup; button named `Save`. **Why:** the trained operator's keystroke sequence is the same on both screens, and a labour rate without a type gives a wrong LbrAmt (default gross).

**Fix hint:** `tag-opening/page.tsx` column order, `blank()` defaults (`lbrType`), the visible cells; `tagOpeningGrid.ts` already has `labourAmount(line, lbrWithGht)`.

**Verify:** with the keystrokes above the cursor visits the cells in the listed order on both apps; a new row shows L Type `G` (or the setting). After Save: `SELECT "TAG_NO","LBR_TYPE","LBR_RATE","LBR_AMT" FROM "BAR_DETL" WHERE "CO_BOOK"='TOP' AND "VCH_NO"='<n>'` (desktop `SELECT TAG_NO,LBR_TYPE,LBR_RATE,LBR_AMT FROM BAR_DETL WHERE CO_BOOK='000' AND VCH_NO='<n>'`) shows `G`, 450, 2362 for Gr 5.25.

**Evidence:** C4-07; desktop [`C4-to-itcode-help-desk.png`](../evidence/C4/C4-to-itcode-help-desk.png), [`C4-to-after-walk-desk.png`](../evidence/C4/C4-to-after-walk-desk.png), [`C4-to-open-desk.png`](../evidence/C4/C4-to-open-desk.png); web [`tag-open-filled-web.png`](../evidence/C4/tag-open-filled-web.png), [`C4-to-enterwalk-web.png`](../evidence/C4/C4-to-enterwalk-web.png), [`C4-to-open-web.png`](../evidence/C4/C4-to-open-web.png).

**Edition check:** the column hide rules are per company setup, not per edition; the stones grid exists in every edition. The `SSRegSrNo` checks at `:5043, :5460, :9166, :10125` are other registrations.

**Related rows:** G103, G34 / G35 and B33 (done in WP-M2), U21 (It Type combo, done), U31 (developer wording `Tag Opening Balance — barcoded opening stock (Tag No auto-generates when blank)`).

---

## Still reproduces (duplicates of existing rows, C4 re-checked on `origin/main` e55f7acf)

None of C4-01..07 is a plain duplicate. Related open rows seen again unchanged: B115 (Approval Rtn does not take the party from the issue), G27, G28, U06, U15 (Approval), U31 (developer wording in Tag Opening).

## Rejected

- **C4-06 (generated tag numbers have 6 digits, no location digit):** true at the tested build 71d4c6ed, built since. WP-M2 (#359, B124): `modules/stock/tagOpeningNumbers.ts` makes PR_CODE + TAG_TYPE + location digit (when LC_CODE is not `00`) + a 5-digit serial per product and tag type (`TR_TAG_OPBL.cs:9696-9785`), used for Tag Opening and Only Tag Entry (`stockVoucherLifecycle.ts:547`). The tester's rule was also partly wrong: the serial is the highest `BAR_DETL.TAG_SRNO` of that product and tag type, not `SRNO_MAST.TAG_SRNO`. Note for the lead: Purchase (`purchase.ts:775`), Karigar (`karigar.ts:1211`) and Tag Split (`tagSplit.ts:679`) still use `nextTagNoTx` with a 3-letter item prefix; C4 did not test them.
