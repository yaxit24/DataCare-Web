# Win(2) desktop-vs-web comparison, batch 4, lane C4 (part 1: Item Opening, Tag Opening, Only Tag Entry, Approval Isu, Approval Rtn; part 2: Tag Cancel, Stock Adjust, Tag Print): developer findings

Full detail behind the plan rows B215, U223-U227 of `orchestration/LITE-FINISH-PLAN.md` and, in part 2 (Tag Cancel / Stock Adjust / Tag Print, verified on `origin/main` 74afeb57), B216 and U228-U233. Lab: 2 Dec 2026, Lite desktop (NextDm Jul 2025, company 01, year 2023-24, working-year date 01/12/2023) against web `main` 71d4c6ed; every claim re-checked on 2 Dec against the Jun 2026 desktop source and `origin/main` e55f7acf. Since the tested build `origin/main` moved two things that matter here: WP-M2 (#359) rebuilt Tag Opening (arithmetic, stones, employee, product-based tag numbers), and WP-X2F (#376) added the modal MS_HELP to `LookupPicker`; findings were narrowed to what still differs. Parties: `C1 RAMESH` (desktop `000203`, web `100203`). Master-data and book-code differences that are not defects (web has an extra `GOLD` item; books `TUR`/`TRR`/`TOP`/`TGN` against desktop `018`/`019`/`000`) are not reported. Full desktop reference specs: [`C4-approval-isu.md`](specs/C4-approval-isu.md), [`C4-approval-rtn.md`](specs/C4-approval-rtn.md), [`C4-tag-opening.md`](specs/C4-tag-opening.md).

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

## Part 2: Tag Cancel, Stock Adjust, Tag Print

Full detail behind the plan rows B216, U228-U233 (lane C4, run 2 of 2 Dec, Tag Cancel / Stock Adjust / Tag Print). Same lab and build as part 1 (web `main` 71d4c6ed tested; claims re-checked on 2 Dec against the Jun 2026 desktop source and `origin/main` 74afeb57). Desktop `TR_TAG_CAN.cs` serves both Tag Cancel (book `TAG CANCEL`) and Stock Adjust (book `STOCK ADJUST`); `csharp_nextdm` has an identical copy. Web `TagCancelForm.tsx` serves both (`mode`). Both menus are Lite. The Crystal viewer does not open on the lab laptop (`Exception from HRESULT: 0x800A5036`, [`C4-tc-view-desk.png`](../evidence/C4/C4-tc-view-desk.png)), so desktop print layouts were not compared. Web line numbers are `origin/main` 74afeb57; desktop line numbers are the source files named. Merged findings: C4-08 + C4-10 -> U228, C4-12 + C4-16 -> U231.

### Index (part 2)

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| B216 | Other > Tag Print | New company has no PRINT_MAST label files: empty Print file Name list, Print refuses | Medium | WP-P1 |
| U228 | Other > Tag Cancel, Stock Adjust | Vch No box: Enter shows "voucher not found", date has no Enter, F1 list is mouse-only | Medium | WP-M2 (follow-up) |
| U229 | Tag Cancel, Stock Adjust | After Save / Update the desktop clears and opens the copies dialog; web keeps the voucher | Low | WP-M2 (follow-up) |
| U230 | Tag Cancel, Stock Adjust | BagWt / Ght% / GhtWt columns shown and stopped on; the desktop hides them by company setup | Low | WP-M2 (follow-up) |
| U231 | Tag Cancel, Stock Adjust | Blank ItCode and unknown Counter / tag open no help; messages off screen; duplicate wording | Medium | WP-M2 (follow-up) |
| U232 | Other > Tag Print | Save / Delete show web-made messages (lead decision) | Low | WP-P1 |
| U233 | Tag Cancel, Stock Adjust | Developer sentence under the title and in the stones panel title | Low | WP-M2 (follow-up) |

---

<a id="b216"></a>
<a id="c4-13"></a>
### B216 / C4-13 — Tag Print: a new company has no PRINT_MAST label files, so the Print file Name list is empty and Print answers "Unknown print file:"

**Severity / owner:** Medium (no label can be printed from a company created on the web; a company cut over from a desktop database carries its rows). The tester said high. WP-P1. Effort M.

**Where:** Other > Tag Print, `/txn/tag-print`, `UT_TAG_PRINT.cs`; the seed in `modules/ops/seedCompany.ts`.

**Scenario:** Desktop: Other > Tag Print: `Print file Name` already shows `BarPrint10`; Book `015`, F1 on Vch No picks `00001` (Only Tag Entry), the grid fills (`ORG00003 ORG 001 D3 9 1 2.000 ...`), Print. Web: Other > Tag Print, Book `TGN`, Enter, Vch No `00001`, Enter (grid fills `ORG000003`), Print.

**Desktop (expected):** Load fills `cboPrintfile` with a blank item and then every `PRINT_MAST` row of the company with `PRINT_TYPE = 'TAG'` (`'QR'` when QR code generation is on), `ORDER BY PRINT_FILE`, and shows the file marked `PRINT_SET_A = 'Y'` (`UT_TAG_PRINT.cs:4925-4957`); `Set` stores the default (`:5636-5655`); Print sends the chosen name to Crystal (`:5209`) and opens the copies dialog `Original / Duplicate / Triplicate`, `View / Print / Exit` (`BtnPrint_Click :5122-5226`). The lab company has TAG `BarPrint10` (Y), `BarSatoPrint` (N), QR `QrPrint10` (Y) and four SALES files. These rows are not inserted by `MS_UPDATE.cs` for TAG (it inserts QR `:21754`, SALES `:22582-22606`, WH SALES `:29107`, RATE CUT `:29115`, B2B `:6312, :6320`, ITEM `:7167, :7194`); they come with the desktop template company (nine default rows listed in `docs/master-parity-plan-2026-09-29/evidence/audit-2026-10-01/desktop-conventions.json`: QR QrPrint10 T Y; RATE CUT RateCutItmBill F Y; SALES SalesBillA4 M Y, SalesBillHz M N, SalesBillVr M N, SalesBillA4Gst T Y; TAG BarPrint10 F Y, BarSatoPrint F N; WH SALES WhSalesBill F Y), and a year create copies the company's rows (`MS_YEAR.cs:1546-1547, :1585-1586`).

**Web (actual):** `tagPrintSetup` reads the same table (`tagPrintScreen.ts:150-175`) and Print refuses a name the table does not hold with `Unknown print file: <name>` (`:200`, `:537`; an empty name is refused too, on purpose, as the desktop hands Crystal a missing file, `tagPrint.mjs:1680`). Nothing inserts rows for a new company: `modules/ops/seedCompany.ts` has no PRINT_MAST and `companyClone.ts:385` only clones an existing company's rows. Tenant default has 0 rows (`SELECT count(*) FROM "PRINT_MAST"` -> 0), so the select holds only the blank option and Print answers the red line `Unknown print file:`. The same table feeds the Sales print choice (`salePrintChoice.ts:70`), Tag Opening label print (`tagOpeningPrint.ts:176`) and the RP_ALL sales layouts (`salesMoreQuery.ts:180`). `orchestration/work/TEMPLATE-MASTERS.md:27` says PRINT_MAST is "9 rows, 0 seeded, desktop-only; web reports use web renderers", which is out of date. Once rows exist the web already prints: four layouts (QrPrint10, BarPrint10, BarPrint13, GhatTagPrnt) and any other file name prints with the BarPrint10 layout (`tagPrint.ts:353-359`), so `BarSatoPrint` is acceptable.

**Needed:** seed the nine default rows with every new company, and copy them in the company clone and year create, so Tag Print opens with `BarPrint10` selected and Print produces the label sheet; keep `Unknown print file:` for a name not in the list. The `seedCompany.ts` edit is shared with G201 / G104 (WP-T3).

**Verify:** create a company; Other > Tag Print shows `BarPrint10`; load Only Tag Entry voucher 00001 and Print: the label sheet opens, no red line.

**Evidence:** C4-13; desktop [`C4-tp-open-desk.png`](../evidence/C4/C4-tp-open-desk.png), [`C4-tp-loaded-desk.png`](../evidence/C4/C4-tp-loaded-desk.png); web [`C4-tp3-open-web.png`](../evidence/C4/C4-tp3-open-web.png), [`C4-tp3-print-web.png`](../evidence/C4/C4-tp3-print-web.png), [`C4-tp-web-print-web.png`](../evidence/C4/C4-tp-web-print-web.png). (The grid's Net 0.000 in the web screens is web data from before B33.)

**Edition check:** the Print file box is on the Lite screen (`UT_TAG_PRINT.cs:4925-4957` has no registration test); only the RFID button and the Print Type box are registration specific (plan U21).

**Related rows:** G14 and G29 (print content, physical printer), G201 / G104 (new-company seed gaps for books), B143 not related.

---

<a id="u228"></a>
<a id="c4-08"></a>
<a id="c4-10"></a>
### U228 / C4-08 + C4-10 — Tag Cancel / Stock Adjust: Enter on the new Vch No shows "voucher not found: 00002" and stays; the F1 voucher list is mouse-only

**Severity / owner:** Medium (every new voucher starts with a red error and a failed request; an old voucher cannot be opened without the mouse). WP-M2 (follow-up). Effort M.

**Where:** Other > Tag Cancel and Other > Stock Adjust, `TagCancelForm.tsx`, `TR_TAG_CAN.cs`.

**Scenario:** open the menu: Vch No holds the next number (`00002`), cursor in it. Press Enter; on the web eight times in a row (`lanes/C4/tc3.mjs`), and on Stock Adjust Vch No `00003` (`sa6.mjs`). Then F1 in Vch No, Down, Down, Enter (`tc7.mjs`).

**Desktop (expected):** Vch No is read-only (designer `:1509`, `CLEAR_DATA` `:4676`; typing `00002` leaves `00003`). Enter runs `DISPLAY_DATA()` (`tVchNo_KeyDown :5667-5688`); a number with no saved voucher takes the else branch `mVchDate.Focus(); EntryMode = "A"` with no message (`:4906-4910`); a saved number loads and goes to Vch Date (`:4895-4904`). Enter in the date runs `SetDate` and puts the cursor on TagNo row 1 (`mVchDate_KeyDown :5707-5719`); Enter in TagNo opens the tag help. F1 (`BtnF1_Click :5475-5504`) opens the modal `DataCare Help` over `BAR_CAN_DATA` of the book: VchNoL 100, VchDateL 120, PartyNameL 300, VchDescL 250, UserL 125; Up / Down move on the list, Enter loads the voucher (`CLEAR_DATA; DISPLAY_DATA; mVchDate.Focus()`), Esc closes ([`C4-tc2-f1list-desk.png`](../evidence/C4/C4-tc2-f1list-desk.png)). Up / Down in the box step to the next / previous saved voucher (`BtnLast_Click` / `BtnFirst_Click :5726-5790`).

**Web (actual):** the box is editable, digits only (`TagCancelForm.tsx:826-829`); Enter calls `load()` (`:830-833`, `:425-441`), the API answers an error and the page shows `voucher not found: 00002` in the red banner under the buttons (`:1112`); the cursor stays in the box, so each Enter repeats the request (console: one 400 per Enter). The date is a native `<input type="date">` (`:878-884`) with no Enter handler; Date, Employee and the grid are reached only by Tab (Vch No, <, >, Load, F1 List, the date's day / month / year / picker, Employee, Vch Desc, TagNo; `tc4.mjs`). F1 toggles an inline table above the grid (`:834-837`, `:928-960`): VchNo, VchDate, PartyName, VchDesc, User and an extra `Lines` column, rows with `onClick` only and no tabindex; focus stays on the F1 List button and Down / Down / Enter do nothing ([`C4-tc3-f1list-web.png`](../evidence/C4/C4-tc3-f1list-web.png)). Up / Down in the box already match the desktop (`:837-844`).

**Needed:** make the box read-only; Enter on a number with no voucher moves to Vch Date quietly (no message, no request); Enter in the date goes to the first TagNo cell; F1 opens the shared `HelpDialog` of WP-X2F (modal, type-ahead, Up / Down, Enter, Esc) with the five desktop columns and no `Lines`, and a pick puts the cursor on Vch Date.

**Verify:** open Tag Cancel, Enter: no red text, no 400 in the network log, cursor in Vch Date; Enter again: cursor in TagNo row 1. F1, Down, Enter loads the second voucher without the mouse.

**Evidence:** C4-08 and C4-10; desktop [`C4-tc2-open-desk.png`](../evidence/C4/C4-tc2-open-desk.png), [`C4-tc2-help-desk.png`](../evidence/C4/C4-tc2-help-desk.png), [`C4-tc2-f1list-desk.png`](../evidence/C4/C4-tc2-f1list-desk.png); web [`C4-tc3-enterwalk-web.png`](../evidence/C4/C4-tc3-enterwalk-web.png), [`C4-sa3-vchno-enter-web.png`](../evidence/C4/C4-sa3-vchno-enter-web.png), [`C4-tc3-f1list-web.png`](../evidence/C4/C4-tc3-f1list-web.png), [`C4-tc3-loaded-web.png`](../evidence/C4/C4-tc3-loaded-web.png).

**Edition check:** no registration branch in `tVchNo_KeyDown`, `DISPLAY_DATA` or `BtnF1_Click`.

**Related rows:** U08 (typed date control), B121 (WP-A2F, shared voucher Date box only; Tag Cancel has its own), U125 / WP-X2F (HelpDialog), B143 (lot boxes), U15 (Approval list).

---

<a id="u229"></a>
<a id="c4-09"></a>
### U229 / C4-09 — Tag Cancel / Stock Adjust: after Save or Update the desktop clears to the next voucher and opens the copies dialog; the web keeps the saved voucher as `Update`

**Severity / owner:** Low. WP-M2 (follow-up). Effort M.

**Where:** Tag Cancel and Stock Adjust, `TagCancelForm.tsx` `save()`.

**Scenario:** Tag Cancel: desktop (2023-24) Enter (Vch No), `01/12/2023` Enter, Enter on TagNo (help), Down Down to `ORG00002`, Enter, Enter, Esc (Employee), Enter (help, `002`), Enter, `C4 TC TWO` in Vch Desc, Alt+S. Web (2026-27): click `TagNo line 1`, `ORG000001`, Enter, Vch Desc `C4 TC TWO`, Save. Stock Adjust: ItCode `ORG`, Counter `001`, Sign `-`, Pcs 1, GrWt 0.500, Esc, Alt+S / Save. Edit: load 00002 (F1), save again.

**Desktop (expected):** no confirmation message. The save ends `CurPrnVch = tVchNo.Text; CLEAR_DATA(); BtnPrint_Click(...)` (`TR_TAG_CAN.cs:5296-5306`; the `CLEAR_DATA(); Close()` branch just above runs when the form was opened from another form): Vch No 00003, date back to today (`02/12/2026`), empty grid, and the `MS_PRINT` dialog with `Original` ticked, `Duplicate`, `Triplicate` and `View`, `Print`, `Exit` (`BtnPrint_Click :5386-5440`; [`C4-tc2-save-desk.png`](../evidence/C4/C4-tc2-save-desk.png), [`C4-sa2-save-desk.png`](../evidence/C4/C4-sa2-save-desk.png)). An edit behaves the same ([`C4-tc2-edit-save-desk.png`](../evidence/C4/C4-tc2-edit-save-desk.png)). Timing: save to dialog 374 ms (Tag Cancel), 311 ms (edit).

**Web (actual):** `save()` reloads what was stored with `open(saved)` and sets `Saved voucher 00002` / `Updated voucher 00002` (`TagCancelForm.tsx:470-500`). The message is rendered under the action bar at the very bottom of the page (`:1112-1121`); at 1366x768 only a sliver shows ([`C4-tc3-saved-web.png`](../evidence/C4/C4-tc3-saved-web.png)). The voucher stays loaded: Vch No `00002`, rows kept, the button reads `Update`, Delete is red, Print is a link to `/api/stock/tag-cancel/00002/print?coBook=TGC&format=html` that opens a tab (`:1088-1100`). No copies dialog. A second Save edits the voucher instead of starting a new one. (Delete does clear, `:512-514`.) Save request 262 ms, update about 150 ms.

**Needed:** after a successful Save or Update clear to the next voucher number (date to the default, empty grid) and show the shared print choice `Original / Duplicate / Triplicate`, `View / Print / Exit` (`SaleReturnPrintMenu.tsx`, `VoucherChrome.tsx`; D8: same content, web layout); show the saved line where it is visible.

**Verify:** save a Tag Cancel on the web: next Vch No, empty grid, print choice shown, and a second Save creates a second voucher.

**Evidence:** C4-09; desktop [`C4-tc2-save-desk.png`](../evidence/C4/C4-tc2-save-desk.png), [`C4-sa2-save-desk.png`](../evidence/C4/C4-sa2-save-desk.png), [`C4-tc2-edit-save-desk.png`](../evidence/C4/C4-tc2-edit-save-desk.png); web [`C4-tc3-saved-web.png`](../evidence/C4/C4-tc3-saved-web.png), [`C4-sa3-saved-web.png`](../evidence/C4/C4-sa3-saved-web.png).

**Edition check:** `BtnSave` / `BtnPrint` have no registration test on this path (only the `MsSoftNoUse` and company type B refusals at the start).

**Related rows:** U224 (Approval, same behaviour), U218 (Cash/Bank update stays loaded), G101 (in-page print adaptation).

---

<a id="u230"></a>
<a id="c4-11"></a>
### U230 / C4-11 — Tag Cancel / Stock Adjust: the grid shows BagWt, Ght% and GhtWt and stops on them; the desktop walks Sign -> Pcs -> GrWt

**Severity / owner:** Low (one extra stop shifts every following value into the wrong cell and can save a voucher with zero weight). WP-M2 (follow-up). Effort M (shared with the column part of U227).

**Where:** `TagCancelForm.tsx` column lists; `TR_TAG_CAN.cs` `MSG_CLEAR`.

**Scenario:** Stock Adjust on both, ItCode `ORG`, then Enter cell by cell. Desktop (`lanes/C4/dwalk.py`): TagNo (Enter) -> ItCode -> Counter -> Design -> Size -> Sign (`-` Enter) -> Pcs (`1` Enter) -> GrWt (`0.500` Enter opens the stones grid, Enter) -> LsWt -> NetWt `0.500` -> Touch -> West% -> Fine `0.500` -> Mrp -> KrCode -> next row. Web: ... Size -> Sign -> **BagWt** -> Pcs -> GrWt -> LsWt -> NetWt -> **GhtWt** -> Touch.

**Desktop (expected):** `MSG_CLEAR` builds every column (`TR_TAG_CAN.cs:2426-2766`) and then, for each column, looks up the company column setup (`DC_Main.RsClDetl`, `BOOK_NAME = 'TAG_CAN_DETL'`, `COL_NAME` = the caption) and sets width 0 when `YES_NO = 'N'`, and replaces the caption with `COL_NEW_NAME` (`:2710-2728`); Enter skips zero-width cells. The source seeds only `Color` and `LCode` as `N` for this book (`MS_UPDATE.cs:25297`, `:29488`); BagWt (col 9), Ght% (14) and GhtWt (15) are hidden by this company's own setup, as on Tag Opening (C4-07). Stock Adjust header: `Sr, TagNo, ItCode, Counter, Design, Size, Sign, Pcs, GrWt, LsWt, NetWt, Touch, West%, Fine, Mrp, KrCode` ([`C4-sa2-rowdone-desk.png`](../evidence/C4/C4-sa2-rowdone-desk.png)); Tag Cancel the same without Sign and with LbrRate, LbrAmt, OthAmt ([`C4-tc2-picked-desk.png`](../evidence/C4/C4-tc2-picked-desk.png)).

**Web (actual):** fixed lists `CANCEL_COLUMNS` (`TagCancelForm.tsx:81-104`) and `adjustColumns` (`:130-160`) with BagWt, Ght% (read-only) and GhtWt, each BagWt / GhtWt cell a stop ([`C4-sa3-row-web.png`](../evidence/C4/C4-sa3-row-web.png)). No voucher grid reads `COL_MAST`; only the Column Settings master page does. Typing the desktop key sequence the first time put `1` into BagWt and `0.500` into Pcs, so the voucher saved with Pcs 1, Gross 0.000, Net 0.000 (`sa4.mjs`; that voucher was deleted through its screen, `sa5.mjs`).

**Needed:** drive the visible columns and captions of both grids from the company column setup (`COL_MAST`, `TAG_CAN_DETL`), shared with U227's column handling, so the Enter order is the desktop's; the demo company has to carry the same hidden rows or the order still differs (decision for the lead).

**Verify:** Stock Adjust row typed `ORG`, Enter x5, `-` Enter, `1` Enter, `0.500` Enter gives Pcs 1, GrWt 0.500, Net 0.500, Fine 0.500.

**Evidence:** C4-11; desktop [`C4-sa2-rowdone-desk.png`](../evidence/C4/C4-sa2-rowdone-desk.png), [`C4-tc2-picked-desk.png`](../evidence/C4/C4-tc2-picked-desk.png); web [`C4-sa3-row-web.png`](../evidence/C4/C4-sa3-row-web.png), [`C4-sa3-walk-web.png`](../evidence/C4/C4-sa3-walk-web.png).

**Edition check:** the hide rule is per company setup, not per edition.

**Related rows:** U227 (Tag Opening Enter order and per-company column hide), U02 (Tag Cancel 7 / Stock Adjust 5 controls past the right edge).

---

<a id="u231"></a>
<a id="c4-12"></a>
<a id="c4-16"></a>
### U231 / C4-12 + C4-16 — Tag Cancel / Stock Adjust cells: blank ItCode, unknown Counter and unknown tag open no help; messages sit off screen; `Duplicate Tag No` wording

**Severity / owner:** Medium (a mistyped tag or counter is not caught until Save, and the operator does not see the stocked tags). The tester filed C4-12 as a bug (B); narrowed here to a UI row. WP-M2 (follow-up). Effort M.

**Where:** `TagCancelForm.tsx` tag, ItCode and Counter cells; `TR_TAG_CAN.cs` `TEXT_ENTRY_KeyDown` (Enter handling per column).

**Scenario:** Stock Adjust, date inside the year (desktop `01/12/2023`, web `02/12/2026`): Enter on blank TagNo moves to ItCode; Enter on blank ItCode; Enter in Counter; ... Sign `-`, Pcs 1, GrWt 0.500, Esc, Alt+S / Save. Tag Cancel: type `ZZZ999` Enter in TagNo; pick `ORG00001` from the help; in row 2 type `ORG00001` Enter (web: `ZZZ999`; `ORG000001` twice; `tc11.mjs`).

**Desktop (expected):**
- ItCode (case 4): Enter on a blank or unknown code finds no `ITEM_MAST` row and opens the item help ItemName, ItCode, Group (`TR_TAG_CAN.cs:4191-4228`; [`C4-sa2-itemhelp-desk.png`](../evidence/C4/C4-sa2-itemhelp-desk.png)).
- Counter (case 5): a blank cell just moves on (`:4229-4233`); a typed code that is not in `TABLE_MAST` of the location opens the counter help `CounterL / CodeL` (`:4234-4258`). The row of [`C4-sa2-rowdone-desk.png`](../evidence/C4/C4-sa2-rowdone-desk.png) shows Counter `001` and the saved line has `TBL_CODE '001'` (SQL), but nothing in this source puts `001` there when the cell is blank, so how that value arrived is open (desktop re-test); a blank cell would save blank (`:5133`).
- Tag (case 1): a typed tag with no `MAIN_STOCK` row summing above 0 opens the modal stocked-tag help TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt (`:3866-3935`; [`C4-tc2-unknown-desk.png`](../evidence/C4/C4-tc2-unknown-desk.png)). The `N` first row in that screenshot is data: Stock Adjust lines without a tag are saved with `TAG_NO = 'N'` (`:5127-5130`), so the lab's "+" line makes an `N` row with stock. A tag already in the grid gives the box `Duplicate Tag No` (button OK) the moment Enter is pressed and the cursor stays (`:3933`; [`C4-tc2-dup-desk.png`](../evidence/C4/C4-tc2-dup-desk.png)). A blank Sign gives `Please Insert Item Sign + or - then Try` (`:4261`), which the web matches.

**Web (actual):** the ItCode picker is not `required`, so Enter on a blank ItCode moves to Counter (`TagCancelForm.tsx:596-612`, [`C4-sa3-walk-web.png`](../evidence/C4/C4-sa3-walk-web.png)); Counter is a plain text input (`:614-632`) with no lookup, so any text is accepted and the line saves with `TBL_CODE ''` (SAJ/00001; the desktop line had `001`). The tag cell is a `LookupPicker` over `available-tags` with the stocked-tag help columns since WP-X2F, so F1 opens the desktop-like help; an unknown typed tag moves on (the item type-ahead opens, [`C4-tc3-unknowntag-web.png`](../evidence/C4/C4-tc3-unknowntag-web.png)) and on leaving the cell `resolveTypedTag` sets `tag not available for issue: ZZZ999` (`:332`), but the line is drawn in the banner at the bottom of the page (`:1112`), off screen at 1366x768, and the stones panel is titled `line 1 - ZZZ999`. Only Save refuses the row (`Row 1: resolve tag ZZZ999 before saving`, `:466`). The duplicate reads `Duplicate Tag No: ORG000001` in the same bottom banner (`:289`; [`C4-tc3-duptag-web.png`](../evidence/C4/C4-tc3-duptag-web.png)).

**Needed:** Enter on a blank ItCode opens the item help (`required`, as WP-X2F does for the Purchase ItCode); a counter lookup that opens the location's counter help for an unknown typed code; Enter on an unknown typed tag opens the stocked-tag help and nothing else; a repeated tag shows `Duplicate Tag No` in a box and keeps the cursor; messages shown at the top or in a box (U100 pins refusals there for the shell).

**Verify:** Stock Adjust, Enter on blank ItCode shows the item list; Tag Cancel TagNo `ZZZ999` Enter opens the tag help; the same tag in two rows gives `Duplicate Tag No`.

**Evidence:** C4-12 and C4-16; desktop [`C4-sa2-itemhelp-desk.png`](../evidence/C4/C4-sa2-itemhelp-desk.png), [`C4-sa2-rowdone-desk.png`](../evidence/C4/C4-sa2-rowdone-desk.png), [`C4-tc2-unknown-desk.png`](../evidence/C4/C4-tc2-unknown-desk.png), [`C4-tc2-dup-desk.png`](../evidence/C4/C4-tc2-dup-desk.png); web [`C4-sa3-walk-web.png`](../evidence/C4/C4-sa3-walk-web.png), [`C4-tc3-unknowntag-web.png`](../evidence/C4/C4-tc3-unknowntag-web.png), [`C4-tc3-duptag-web.png`](../evidence/C4/C4-tc3-duptag-web.png).

**Edition check:** no registration branch in the item, counter or tag cell handlers (`:3855-4290`).

**Related rows:** U225 (the same tag help on Approval Isu), B127 / B203 / U125 (help on blank or unknown Enter, other screens), U100.

---

<a id="u232"></a>
<a id="c4-14"></a>
### U232 / C4-14 — Tag Print: Save without Hm Id Update and Delete show web-made messages; the desktop does nothing

**Severity / owner:** Low; needs a lead decision (the page author kept the messages on purpose). WP-P1. Effort S.

**Where:** Other > Tag Print, `txn/tag-print/page.tsx`, `UT_TAG_PRINT.cs`.

**Scenario:** load Only Tag Entry voucher 00001 (grid filled), `Hm Id Update` unticked, press Save, then Delete.

**Desktop (expected):** `BtnSave_Click` returns at once when `Hm Id Update` is not ticked (`UT_TAG_PRINT.cs:5073-5078`); `BtnDelete_Click` is an empty handler (`:5097-5099`). The only messages on the screen are `Duplicate Tag No`, `This Row Record will Removed permantley ?`, `Please Save This Voucher Then Effect....`, `You Have No Print Rights.....`, `Please First Update Hmid Data and Then print` and `Tag Print Report Default Set`. Alt+S and Alt+D show nothing and leave the grid unchanged ([`C4-tp2-save2-desk.png`](../evidence/C4/C4-tp2-save2-desk.png), [`C4-tp2-delete2-desk.png`](../evidence/C4/C4-tp2-delete2-desk.png)); Alt+P opens the copies dialog ([`C4-tp2-print-desk.png`](../evidence/C4/C4-tp2-print-desk.png)).

**Web (actual):** Save shows the red line `Save writes the Hm Id data only; tick Hm Id Update to change it.` and Delete shows `Delete does nothing on this screen.` (`tag-print/page.tsx:45, :47`, used at `:621, :1022`; [`C4-tp3-save-web.png`](../evidence/C4/C4-tp3-save-web.png), [`C4-tp3-delete-web.png`](../evidence/C4/C4-tp3-delete-web.png)). The page's header comment records both as deliberate ("Save outside Hm Id Update says so (the desktop does nothing)", `:34-38`), but they are not in plan §3 or `desktop-adaptations.md`.

**Needed:** Save without Hm Id Update and Delete do nothing visible, as the desktop; or the lead records the two messages in `desktop-adaptations.md` and the row is closed.

**Verify:** with a voucher loaded, Save and Delete leave the screen unchanged.

**Evidence:** C4-14; desktop [`C4-tp2-save2-desk.png`](../evidence/C4/C4-tp2-save2-desk.png), [`C4-tp2-delete2-desk.png`](../evidence/C4/C4-tp2-delete2-desk.png), [`C4-tp2-print-desk.png`](../evidence/C4/C4-tp2-print-desk.png); web [`C4-tp3-save-web.png`](../evidence/C4/C4-tp3-save-web.png), [`C4-tp3-delete-web.png`](../evidence/C4/C4-tp3-delete-web.png).

**Edition check:** no registration branch in either handler.

**Related rows:** U110 (message texts that are not desktop texts, Only Tag Entry, done).

---

<a id="u233"></a>
<a id="c4-15"></a>
### U233 / C4-15 — Tag Cancel / Stock Adjust: the page shows developer wording

**Severity / owner:** Low. WP-M2 (follow-up). Effort S.

**Where:** `TagCancelForm.tsx` title block, stones panel and grid footer.

**Scenario:** open Other > Tag Cancel and Other > Stock Adjust on the web.

**Desktop (expected):** only the teal title `Tag Cancel` / `Stock Adjust` ([`C4-tc2-open-desk.png`](../evidence/C4/C4-tc2-open-desk.png)).

**Web (actual):** under the title `Desktop TR_TAG_CAN on a TAG CANCEL book. Each tag leaves stock (MAIN_STOCK, ITM_SIGN -) and is recorded in the cancel register with its stones.` and, on Stock Adjust, `Desktop TR_TAG_CAN on a STOCK ADJUST book. Each line adds to stock (Sign +) or takes it out (Sign -); a line needs no tag (MAIN_STOCK I or O).` (`TagCancelForm.tsx:790-799`); the stones panel title reads `Stones / components - line 1 - ORG000001 - TR_TAG_CAN / MSG_IDTL` (`desktopSource`, `:1045`); the grid footer reads `Enter adds a row · Ctrl+D removes one · a tag fills its row from stock` (`:1015`) ([`C4-tc3-open-web.png`](../evidence/C4/C4-tc3-open-web.png), [`C4-sa3-open-web.png`](../evidence/C4/C4-sa3-open-web.png), [`C4-tc3-saved-web.png`](../evidence/C4/C4-tc3-saved-web.png)).

**Needed:** remove the source-code sentence and the `TR_TAG_CAN / MSG_IDTL` part of the panel title; keep the title and the form (same treatment as U31).

**Verify:** both pages show only the title and the form.

**Evidence:** C4-15; desktop [`C4-tc2-open-desk.png`](../evidence/C4/C4-tc2-open-desk.png); web [`C4-tc3-open-web.png`](../evidence/C4/C4-tc3-open-web.png), [`C4-sa3-open-web.png`](../evidence/C4/C4-sa3-open-web.png).

**Edition check:** not applicable (wording).

**Related rows:** U31 (developer wording in Purchase and Tag Opening, WP-T1).

---

## Part 2: still reproduces and rejected

- **Still reproduces (rows already open or merged, seen again unchanged in the tested build):** U02 (Tag Cancel 7 / Stock Adjust 5 controls past the right edge), B143 (lot boxes), U31, U08, U218, U224; B33 and B112 explain the web tag's Net 0 / Fine 0 and the extra component line in the Tag Cancel print ([`C4-tc3-print-web.png`](../evidence/C4/C4-tc3-print-web.png)), data from before the fixes.
- **Rejected:** none. C4-12's claim that the web saves a wrong counter (`TBL_CODE ''`) is not shown wrong by the source (a blank Counter saves blank on the desktop too); only the missing lookup remains (U231).
