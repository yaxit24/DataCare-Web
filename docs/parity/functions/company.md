# Company

Desktop form `MS_COMPANY.cs` (`MDI_FORM.cs:7328-7335`), menu Company; web screen `/masters/companies`, routes
`/company-identity`. In Lite the desktop saves only company 01; the web keeps more than one there, for now without a limit (owner decision, 31 Dec, O5), so
the form is the card of each of the shop's companies and the Lock Date.

## Open and list

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-001 | Opens on a new company: next free code, Retail, Gold, Report Hader Company, cursor in Co Name | MS_COMPANY.cs:5676-5705 | `apps/web/app/(app)/masters/companies/page.tsx:153-182` | SAME | WIN2-QA-3 (Company); apps/web/test/features/modules/companyMaster.mjs (focus.opens-in-company-name) | - |
| CMP-002 | List of companies, Code and Name | MS_COMPANY.cs:5712-5757 | `apps/web/app/(app)/masters/companies/page.tsx:521-560` | SAME | apps/web/test/features/modules/companyMaster.mjs (entry.read-only-list) | - |
| CMP-003 | SEARCH RECORD filters names that begin with the text | MS_COMPANY.cs:6778-6807 | `apps/web/app/(app)/masters/companies/page.tsx:470-486` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (keys.list-and-search); apps/web/test/features/modules/companyMaster.mjs (lookup.state-and-clone.pending) | The row was behind: the search box is typed in by two cases. |
| CMP-004 | Opening a company: double-click or Enter on the row | MS_COMPANY.cs:6270-6299 | `apps/web/app/(app)/masters/companies/page.tsx:532-550` | SAME | apps/web/test/features/modules/companyMaster.mjs (keyboard.enter-opens-company) | The web also opens on one click. |
| CMP-005 | After opening, the boxes can be typed in at once | MS_COMPANY.cs:5759-5846 | `apps/web/app/(app)/masters/companies/page.tsx:135-136` | SAME | apps/web/test/features/modules/companyMaster.mjs (keyboard.full-workflow, keyboard.enter-opens-company) | An opened company can be typed in at once. |
| CMP-006 | Up and Down go to the list; F1 there goes to the search box | MS_COMPANY.cs:6317-6320; MS_COMPANY.cs:6278-6281 | `apps/web/app/(app)/masters/companies/page.tsx:342-354`; `apps/web/app/(app)/masters/companies/page.tsx:537-551` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (keys.list-and-search) | Up and Down from any box; a combo list keeps its own arrows. |
| CMP-007 | "This Company Code already Exist in ..." when a used code is typed | MS_COMPANY.cs:5877-5897 | `apps/web/lib/companyTaken.ts:5-28` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (box.used-code-and-name) | At the box, and again at the save. |
| CMP-008 | "This Company Name already Exist in ..." on leaving Co Name | MS_COMPANY.cs:6604-6624 | `apps/web/lib/companyTaken.ts:5-28` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (box.used-code-and-name) | At the box, and again at the save. |

## Boxes

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-009 | Company Detail boxes, their order and lengths | MS_COMPANY.cs:4180-4502; MS_COMPANY.cs:5937-5957 | `apps/web/app/(app)/masters/companies/page.tsx:30-59`; `apps/api/src/modules/masters/companyIdentity.ts:9-38` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip); apps/api/test/companyIdentity.test.ts (rejects overlong identity without silent loss) | - |
| CMP-010 | Tax Detail: Cst No, Pan No, Dhiran No, Jurisdiction | MS_COMPANY.cs:4850-4935 | `apps/web/app/(app)/masters/companies/page.tsx:47-50`; `apps/api/src/modules/masters/companyIdentity.ts:25-29` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip) | - |
| CMP-011 | Gst No length | MS_COMPANY.cs:4892 | `apps/web/app/(app)/masters/companies/page.tsx:44`; `apps/api/src/modules/masters/companyIdentity.ts:27` | WEB-CHANGE | - | The desktop box takes 30 letters but its column holds 15 (MS_UPDATE.cs:32386), so a longer text fails at the save; the web box stops at 15. |
| CMP-012 | Bank Detail: Bank Name, Branch Name, Bank AcNo, IFSC CODE | MS_COMPANY.cs:4652-4719 | `apps/web/app/(app)/masters/companies/page.tsx:51-54`; `apps/api/src/modules/masters/companyIdentity.ts:30-33` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip) | Printed on bills. |
| CMP-013 | Http Path, Ftp Path and Set | MS_COMPANY.cs:4544-4646; MS_COMPANY.cs:7321-7342 | - | WEB-CHANGE | - | desktop-adaptations.md "Company Url Set". |
| CMP-014 | Work Type, Metal Type, Report Hader lists | MS_COMPANY.cs:5605-5625; MS_COMPANY.cs:5797-5816 | `apps/web/app/(app)/masters/companies/page.tsx:56-60`; `apps/web/app/(app)/masters/companies/page.tsx:319-336`; `apps/api/src/modules/masters/companyIdentity.ts:58-65` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip) | - |
| CMP-015 | State code: Enter fills the state name | MS_COMPANY.cs:7051-7089 | `apps/web/lib/companyMasterKeys.ts:121-129`; `apps/web/app/(app)/masters/companies/page.tsx:310-313` | SAME | apps/web/test/companyMasterKeys.test.ts | Tax: the state code decides the GST type. |
| CMP-016 | An unknown state code opens the State, Code, Short list | MS_COMPANY.cs:7062-7080 | `apps/web/app/(app)/masters/companies/page.tsx:277-281`; `apps/web/app/(app)/masters/companies/page.tsx:682-701` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (lookup.state-list) | State, Code, Short by name. |
| CMP-017 | Enter walks all boxes to Save across the three tabs | MS_COMPANY.cs:6333-6602; MS_COMPANY.cs:7026-7044; MS_COMPANY.cs:7145-7164 | `apps/web/lib/companyMasterKeys.ts:60-145`; `apps/web/app/(app)/masters/companies/page.tsx:254-291` | SAME | apps/web/test/features/modules/companyMaster.mjs (keyboard.full-workflow); apps/web/test/companyMasterKeys.test.ts | - |
| CMP-018 | "Please Insert Co Code ..." and "Please Insert Co Name ..." | MS_COMPANY.cs:6340-6346; MS_COMPANY.cs:6374-6379 | `apps/web/lib/companyMasterKeys.ts:116-125` | SAME | apps/web/test/companyMasterKeys.test.ts; WIN2-QA-3 (Company) | - |
| CMP-019 | Three tabs | MS_COMPANY.cs:4499-4935 | `apps/web/app/(app)/masters/companies/page.tsx:576-604` | SAME | apps/web/test/features/modules/companyMaster.mjs (tabs.one-of-three-shown) | Three tabs, one at a time; the cursor going to a box of another tab opens it. |
| CMP-020 | Capital letters | MS_COMPANY.cs:5862-5875 | `apps/web/app/(app)/masters/companies/page.tsx:224-225`; `apps/api/src/modules/masters/companyIdentity.ts:50-52` | SAME | apps/api/test/companyIdentity.test.ts (preserves all supplied identity fields and desktop casing) | - |
| CMP-021 | Ctrl+O opens Co Type and locks Save until Enter | MS_COMPANY.cs:6321-6326; MS_COMPANY.cs:7121-7131 | `apps/web/app/(app)/masters/companies/page.tsx:230-238`; `apps/web/app/(app)/masters/companies/page.tsx:287-290` | SAME | apps/web/test/features/modules/companyMaster.mjs (keyboard.full-workflow); apps/web/test/companyMasterKeys.test.ts | - |
| CMP-022 | With Old Company Master, only for a new company | MS_COMPANY.cs:7133-7143; MS_COMPANY.cs:5839-5840 | `apps/web/app/(app)/masters/companies/page.tsx:613-632` | SAME | apps/api/test/companyIdentity.db.test.ts (round trips identity, copies the selected master set) | No use in Lite. |
| CMP-023 | F1 or double-click on Co Name: E Invoice Setting box | MS_COMPANY.cs:6359-6370; MS_COMPANY.cs:7253-7309 | `apps/web/app/(app)/masters/companies/page.tsx:257-260` | WEB-CHANGE | - | desktop-adaptations.md "Company credential panels". |
| CMP-024 | Double-click on Gst No: names of data types A, B, C; "Data Type Is Updated...." | MS_COMPANY.cs:7166-7246 | - | WEB-CHANGE | - | The names are used only by editions A and E (MDI_FORM.cs:12555-12630); in Lite they have no effect, so the web does not have the panel (desktop-adaptations.md, WP-FX11). |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-025 | "You Have No Rights....." without the Edit right | MS_COMPANY.cs:5906-5910 | `apps/api/src/routes/companyIdentity.ts:152-159` | SAME | apps/web/test/features/modules/companyMaster.mjs (rights.caption-admin-tenant) | - |
| CMP-026 | More than one company in Lite; Basic refuses a third: "You Cant Creat More Then 2 New Company For DataCare Next Basic Version..." | MS_COMPANY.cs:5911-5925 | `apps/api/src/modules/masters/companyIdentity.ts:90-98`; `packages/core/src/editions.ts:90-109` | WEB-CHANGE | apps/api/test/liteSecondCompany.routes.db.test.ts; apps/api/test/companyIdentity.db.test.ts (applies the edition company limits); packages/core/test/editions.test.ts | Owner decision, 31 Dec (O5): the desktop refuses any code but 01 in Lite; one constant (core COMPANY_LIMIT) holds each edition's limit. desktop-adaptations.md "More than one company in Lite (O5)". |
| CMP-027 | "Enter Company Detail" | MS_COMPANY.cs:5926-5930 | `apps/api/src/modules/masters/companyIdentity.ts:57` | SAME | apps/api/test/companyIdentity.test.ts (requires identity) | - |
| CMP-028 | Company row is written with all boxes | MS_COMPANY.cs:5931-6021 | `apps/api/src/modules/masters/companyIdentity.ts:181-192` | SAME | apps/api/test/companyIdentity.db.test.ts (round trips identity) | - |
| CMP-029 | MAIN_USER of the company row | MS_COMPANY.cs:5826; MS_COMPANY.cs:5967 | `apps/api/src/modules/masters/companyIdentity.ts:181-192` | SAME | apps/api/test/companyIdentity.db.test.ts (round trips identity) | Kept as it was on both. |
| CMP-030 | Company type A or B: books get transfer marks | MS_COMPANY.cs:6033-6041 | `apps/api/src/modules/masters/companyIdentity.ts:225-237` | SAME | apps/api/test/companyIdentity.db.test.ts (applies A/B book effects only to the edited company) | - |
| CMP-031 | Trial date of location 00 moved to today + 10 | MS_COMPANY.cs:6042 | - | WEB-CHANGE | - | desktop-adaptations.md, Licence and registration: no PC licence. |
| CMP-032 | "Data Are Saved." | MS_COMPANY.cs:6043 | `apps/web/app/(app)/masters/companies/page.tsx:429` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip) | - |
| CMP-033 | After Save the form is empty for a new company | MS_COMPANY.cs:6063-6072; MS_COMPANY.cs:5676-5705 | `apps/web/app/(app)/masters/companies/page.tsx:425-430` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (save.clears-for-a-new-company) | Empty form with the next code, the cursor in Co Name. |
| CMP-034 | Company saved by another user in between | MS_COMPANY.cs:5931-5975 | `apps/api/src/modules/masters/companyIdentity.ts:151-156` | WEB-CHANGE | - | The desktop overwrites the other user's save; the web refuses with "Company changed. Open it again before saving or deleting." (desktop-adaptations.md, WP-FX11). |
| CMP-035 | New company: Year Create opens, then the masters are copied | MS_COMPANY.cs:6044-6060 | `apps/api/src/modules/masters/companyIdentity.ts:193-222`; `apps/web/app/(app)/masters/companies/page.tsx:641-679` | SAME | apps/api/test/companyIdentity.db.test.ts (round trips identity, copies the selected master set; derives alternate year); apps/api/test/liteSecondCompany.routes.db.test.ts | Reachable in Lite since O5. A shop made on the web has no location 00 to copy, so the copy takes 01's own location, books and parties, and provisioning adds the rest (desktop-adaptations.md, O5). Year, Opening and Closing Date open on the year of today, as MS_YEAR.cs:1033-1047. |

## Lock Date

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-036 | Double-click on the bottom bar shows the box, with the date in force | MS_COMPANY.cs:7114-7119; MS_COMPANY.cs:5702 | `apps/web/app/(app)/masters/companies/page.tsx:700-732` | SAME | apps/web/test/features/modules/companyMasterLock.mjs (lock-date.set-and-refuse-voucher) | - |
| CMP-037 | Enter sets it for the open company: "Lock Date Is Set..." | MS_COMPANY.cs:7095-7112 | `apps/web/app/(app)/masters/companies/page.tsx:211-223`; `apps/api/src/routes/companyIdentity.ts:101-123` | SAME | apps/web/test/features/modules/companyMasterLock.mjs (lock-date.set-and-refuse-voucher); apps/api/test/companyLockDate.db.test.ts | Money and stock: vouchers up to this date are closed. |
| CMP-038 | A date that is no date | MS_COMPANY.cs:7102-7105 | `apps/web/app/(app)/masters/companies/page.tsx:717-732` | WEB-CHANGE | - | desktop-adaptations.md "Company Lock Date": 31/04 is refused with the same text. |

## Bar

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-039 | Print: Company.RPT of the open company; "You Have No Print Rights....." | MS_COMPANY.cs:6626-6639 | `apps/web/app/(app)/masters/companies/page.tsx:462-468`; `apps/web/app/(app)/masters/companies/page.tsx:473-508`; `apps/api/src/modules/masters/companyIdentity.ts:246-254` | SAME | apps/web/test/features/modules/companyMaster.mjs (print.company-rpt.pending) | The case runs in spite of its name. |
| CMP-040 | Cancel: new company again | MS_COMPANY.cs:6641-6658 | `apps/web/app/(app)/masters/companies/page.tsx:434-441` | SAME | apps/web/test/features/modules/companyMaster.mjs (cancel.pending) | - |
| CMP-041 | "You cant Delete Defoult company..." for 01 | MS_COMPANY.cs:6116-6119 | `apps/web/app/(app)/masters/companies/page.tsx:444-447`; `apps/api/src/modules/masters/companyIdentity.ts:263` | SAME | apps/api/test/companyIdentity.db.test.ts (applies the edition company limits and default deletion refusals) | - |
| CMP-042 | Delete of another company removes its rows at once | MS_COMPANY.cs:6124-6267 | `apps/web/app/(app)/masters/companies/page.tsx:408-416`; `apps/api/src/modules/masters/companyIdentity.ts:256-285` | WEB-CHANGE | - | The web hides the company and purges it after 30 days (desktop-adaptations.md, WP-FX11); the open company is refused (D38). Reachable in Lite since O5 (apps/api/test/liteSecondCompany.routes.db.test.ts). |
| CMP-043 | Delete with no company chosen: "Please Select Company Code For Delete." | MS_COMPANY.cs:6120-6123 | `apps/web/app/(app)/masters/companies/page.tsx:447-451` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (delete.none-chosen) | The button is always live. |
| CMP-044 | Exit and Esc | MS_COMPANY.cs:5848-5852; MS_COMPANY.cs:6313-6316 | `apps/web/app/(app)/masters/companies/page.tsx:339-357`; `apps/web/app/(app)/masters/companies/page.tsx:469-471` | SAME | apps/web/test/features/modules/companyMasterExit.mjs (bar.exit-leaves, keys.escape-leaves-and-captions) | - |
| CMP-045 | Company reset: double-click on the title, "Data Is Reset ok...." | MS_COMPANY.cs:7046-7049; MS_COMPANY.cs:6826-7022 | `apps/web/app/(app)/masters/companies/page.tsx:370-388` | WEB-CHANGE | - | desktop-adaptations.md "Company reset"; apps/web/test/features/modules/companyMasterReset.mjs. Deletes money and stock on both. |
| CMP-046 | A new company opens with State Code 24 and State Gujarat, which can be changed | MS_COMPANY.cs:5633-5700 | `apps/web/lib/newCompany.ts:1-17`; `apps/web/app/(app)/masters/companies/page.tsx:145-147` | WEB-CHANGE | apps/web/test/newCompany.test.ts; apps/web/test/features/modules/companyMaster.mjs (focus.opens-in-company-name) | Owner decision, 31 Dec (O5): the desktop leaves both boxes blank. desktop-adaptations.md "More than one company in Lite (O5)". |

Not reachable in Lite: 5 branches, the UAE labels and panel, the Basic limit of two companies, the Fan and AppScheme copies
(`:6068-6102`), "Reset Compnay" on Ctrl+R (six licences) and the hidden Mail Api box (`:4125-4134`).
