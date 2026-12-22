# Company

Desktop form `MS_COMPANY.cs` (`MDI_FORM.cs:7328-7335`), menu Company; web screen `/masters/companies`, routes
`/company-identity`. In Lite only company 01 can be saved, so the form is the shop's own name, address, tax and bank card and the
Lock Date.

## Open and list

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-001 | Opens on a new company: next free code, Retail, Gold, Report Hader Company, cursor in Co Name | MS_COMPANY.cs:5676-5705 | `apps/web/app/(app)/masters/companies/page.tsx:135-160` | SAME | WIN2-QA-3 (Company); apps/web/test/features/modules/companyMaster.mjs (focus.opens-in-company-name) | - |
| CMP-002 | List of companies, Code and Name | MS_COMPANY.cs:5712-5757 | `apps/web/app/(app)/masters/companies/page.tsx:494-533` | SAME | apps/web/test/features/modules/companyMaster.mjs (entry.read-only-list) | - |
| CMP-003 | SEARCH RECORD filters names that begin with the text | MS_COMPANY.cs:6778-6807 | `apps/web/app/(app)/masters/companies/page.tsx:443-459` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (keys.list-and-search); apps/web/test/features/modules/companyMaster.mjs (lookup.state-and-clone.pending) | The row was behind: the search box is typed in by two cases. |
| CMP-004 | Opening a company: double-click or Enter on the row | MS_COMPANY.cs:6270-6299 | `apps/web/app/(app)/masters/companies/page.tsx:505-523` | SAME | apps/web/test/features/modules/companyMaster.mjs (keyboard.enter-opens-company) | The web also opens on one click. |
| CMP-005 | After opening, the boxes can be typed in at once | MS_COMPANY.cs:5759-5846 | `apps/web/app/(app)/masters/companies/page.tsx:124-127`; `apps/web/app/(app)/masters/companies/page.tsx:371` | DIFFERENT | - | Desktop: the boxes can be typed in at once (`MS_COMPANY.cs:5759-5846`). Web shows the company read-only until Edit is pressed. ([audit](../web-change-audit.md), class D.) Recorded until then as: desktop-adaptations.md "Company opens on a new company (U273)": the web shows the company read-only until Edit is pressed. |
| CMP-006 | Up and Down go to the list; F1 there goes to the search box | MS_COMPANY.cs:6317-6320; MS_COMPANY.cs:6278-6281 | `apps/web/app/(app)/masters/companies/page.tsx:312-324`; `apps/web/app/(app)/masters/companies/page.tsx:510-524` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (keys.list-and-search) | Up and Down from any box; a combo list keeps its own arrows. |
| CMP-007 | "This Company Code already Exist in ..." when a used code is typed | MS_COMPANY.cs:5877-5897 | `apps/web/lib/companyTaken.ts:5-28` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (box.used-code-and-name) | At the box, and again at the save. |
| CMP-008 | "This Company Name already Exist in ..." on leaving Co Name | MS_COMPANY.cs:6604-6624 | `apps/web/lib/companyTaken.ts:5-28` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (box.used-code-and-name) | At the box, and again at the save. |

## Boxes

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-009 | Company Detail boxes, their order and lengths | MS_COMPANY.cs:4180-4502; MS_COMPANY.cs:5937-5957 | `apps/web/app/(app)/masters/companies/page.tsx:28-57`; `apps/api/src/modules/masters/companyIdentity.ts:7-36` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip); apps/api/test/companyIdentity.test.ts (rejects overlong identity without silent loss) | - |
| CMP-010 | Tax Detail: Cst No, Pan No, Dhiran No, Jurisdiction | MS_COMPANY.cs:4850-4935 | `apps/web/app/(app)/masters/companies/page.tsx:45-48`; `apps/api/src/modules/masters/companyIdentity.ts:23-27` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip) | - |
| CMP-011 | Gst No length | MS_COMPANY.cs:4892 | `apps/web/app/(app)/masters/companies/page.tsx:42`; `apps/api/src/modules/masters/companyIdentity.ts:25` | WEB-CHANGE | - | The desktop box takes 30 letters but its column holds 15 (MS_UPDATE.cs:32386), so a longer text fails at the save; the web box stops at 15. |
| CMP-012 | Bank Detail: Bank Name, Branch Name, Bank AcNo, IFSC CODE | MS_COMPANY.cs:4652-4719 | `apps/web/app/(app)/masters/companies/page.tsx:49-52`; `apps/api/src/modules/masters/companyIdentity.ts:28-31` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip) | Printed on bills. |
| CMP-013 | Http Path, Ftp Path and Set | MS_COMPANY.cs:4544-4646; MS_COMPANY.cs:7321-7342 | - | WEB-CHANGE | - | desktop-adaptations.md "Company Url Set". |
| CMP-014 | Work Type, Metal Type, Report Hader lists | MS_COMPANY.cs:5605-5625; MS_COMPANY.cs:5797-5816 | `apps/web/app/(app)/masters/companies/page.tsx:54-58`; `apps/web/app/(app)/masters/companies/page.tsx:289-306`; `apps/api/src/modules/masters/companyIdentity.ts:56-63` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip) | - |
| CMP-015 | State code: Enter fills the state name | MS_COMPANY.cs:7051-7089 | `apps/web/lib/companyMasterKeys.ts:121-129`; `apps/web/app/(app)/masters/companies/page.tsx:280-283` | SAME | apps/web/test/companyMasterKeys.test.ts | Tax: the state code decides the GST type. |
| CMP-016 | An unknown state code opens the State, Code, Short list | MS_COMPANY.cs:7062-7080 | `apps/web/app/(app)/masters/companies/page.tsx:249-253`; `apps/web/app/(app)/masters/companies/page.tsx:631-650` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (lookup.state-list) | State, Code, Short by name. |
| CMP-017 | Enter walks all boxes to Save across the three tabs | MS_COMPANY.cs:6333-6602; MS_COMPANY.cs:7026-7044; MS_COMPANY.cs:7145-7164 | `apps/web/lib/companyMasterKeys.ts:60-145`; `apps/web/app/(app)/masters/companies/page.tsx:226-263` | SAME | apps/web/test/features/modules/companyMaster.mjs (keyboard.full-workflow); apps/web/test/companyMasterKeys.test.ts | - |
| CMP-018 | "Please Insert Co Code ..." and "Please Insert Co Name ..." | MS_COMPANY.cs:6340-6346; MS_COMPANY.cs:6374-6379 | `apps/web/lib/companyMasterKeys.ts:116-125` | SAME | apps/web/test/companyMasterKeys.test.ts; WIN2-QA-3 (Company) | - |
| CMP-019 | Three tabs | MS_COMPANY.cs:4499-4935 | `apps/web/app/(app)/masters/companies/page.tsx:493-532` | DIFFERENT | - | Desktop has three tabs (`MS_COMPANY.cs:4499-4935`). Web shows the three parts under each other. ([audit](../web-change-audit.md), class D.) Recorded until then as: The three parts stand under each other, in the desktop order (desktop-adaptations.md, WP-FX11). |
| CMP-020 | Capital letters | MS_COMPANY.cs:5862-5875 | `apps/web/app/(app)/masters/companies/page.tsx:196-197`; `apps/api/src/modules/masters/companyIdentity.ts:48-50` | SAME | apps/api/test/companyIdentity.test.ts (preserves all supplied identity fields and desktop casing) | - |
| CMP-021 | Ctrl+O opens Co Type and locks Save until Enter | MS_COMPANY.cs:6321-6326; MS_COMPANY.cs:7121-7131 | `apps/web/app/(app)/masters/companies/page.tsx:202-210`; `apps/web/app/(app)/masters/companies/page.tsx:259-262` | SAME | apps/web/test/features/modules/companyMaster.mjs (keyboard.full-workflow); apps/web/test/companyMasterKeys.test.ts | - |
| CMP-022 | With Old Company Master, only for a new company | MS_COMPANY.cs:7133-7143; MS_COMPANY.cs:5839-5840 | `apps/web/app/(app)/masters/companies/page.tsx:562-581` | SAME | apps/api/test/companyIdentity.db.test.ts (round trips identity, copies the selected master set) | No use in Lite. |
| CMP-023 | F1 or double-click on Co Name: E Invoice Setting box | MS_COMPANY.cs:6359-6370; MS_COMPANY.cs:7253-7309 | `apps/web/app/(app)/masters/companies/page.tsx:229-232` | WEB-CHANGE | - | desktop-adaptations.md "Company credential panels". |
| CMP-024 | Double-click on Gst No: names of data types A, B, C; "Data Type Is Updated...." | MS_COMPANY.cs:7166-7246 | - | WEB-CHANGE | - | The names are used only by editions A and E (MDI_FORM.cs:12555-12630); in Lite they have no effect, so the web does not have the panel (desktop-adaptations.md, WP-FX11). |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-025 | "You Have No Rights....." without the Edit right | MS_COMPANY.cs:5906-5910 | `apps/api/src/routes/companyIdentity.ts:147-154` | SAME | apps/web/test/features/modules/companyMaster.mjs (rights.caption-admin-tenant) | - |
| CMP-026 | "You Cant Creat New Company For DataCare Next Lite Version" | MS_COMPANY.cs:5911-5915 | `apps/api/src/modules/masters/companyIdentity.ts:90-98` | SAME | apps/api/test/companyIdentity.db.test.ts (applies Lite and default deletion refusals) | - |
| CMP-027 | "Enter Company Detail" | MS_COMPANY.cs:5926-5930 | `apps/api/src/modules/masters/companyIdentity.ts:55` | SAME | apps/api/test/companyIdentity.test.ts (requires identity) | - |
| CMP-028 | Company row is written with all boxes | MS_COMPANY.cs:5931-6021 | `apps/api/src/modules/masters/companyIdentity.ts:144-155` | SAME | apps/api/test/companyIdentity.db.test.ts (round trips identity) | - |
| CMP-029 | MAIN_USER of the company row | MS_COMPANY.cs:5826; MS_COMPANY.cs:5967 | `apps/api/src/modules/masters/companyIdentity.ts:144-155` | SAME | apps/api/test/companyIdentity.db.test.ts (round trips identity) | Kept as it was on both. |
| CMP-030 | Company type A or B: books get transfer marks | MS_COMPANY.cs:6033-6041 | `apps/api/src/modules/masters/companyIdentity.ts:185-197` | SAME | apps/api/test/companyIdentity.db.test.ts (applies A/B book effects only to the edited company) | - |
| CMP-031 | Trial date of location 00 moved to today + 10 | MS_COMPANY.cs:6042 | - | WEB-CHANGE | - | desktop-adaptations.md, Licence and registration: no PC licence. |
| CMP-032 | "Data Are Saved." | MS_COMPANY.cs:6043 | `apps/web/app/(app)/masters/companies/page.tsx:402` | SAME | apps/web/test/features/modules/companyMaster.mjs (fields.complete-round-trip) | - |
| CMP-033 | After Save the form is empty for a new company | MS_COMPANY.cs:6063-6072; MS_COMPANY.cs:5676-5705 | `apps/web/app/(app)/masters/companies/page.tsx:398-403` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (save.clears-for-a-new-company) | Empty form with the next code, the cursor in Co Name. |
| CMP-034 | Company saved by another user in between | MS_COMPANY.cs:5931-5975 | `apps/api/src/modules/masters/companyIdentity.ts:114-119` | WEB-CHANGE | - | The desktop overwrites the other user's save; the web refuses with "Company changed. Open it again before saving or deleting." (desktop-adaptations.md, WP-FX11). |
| CMP-035 | New company: Year Create opens, then the masters are copied | MS_COMPANY.cs:6044-6060 | `apps/api/src/modules/masters/companyIdentity.ts:156-183`; `apps/web/app/(app)/masters/companies/page.tsx:590-628` | SAME | apps/api/test/companyIdentity.db.test.ts (round trips identity, copies the selected master set; derives alternate year) | Not reachable in Lite. |

## Lock Date

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-036 | Double-click on the bottom bar shows the box, with the date in force | MS_COMPANY.cs:7114-7119; MS_COMPANY.cs:5702 | `apps/web/app/(app)/masters/companies/page.tsx:649-681` | SAME | apps/web/test/features/modules/companyMasterLock.mjs (lock-date.set-and-refuse-voucher) | - |
| CMP-037 | Enter sets it for the open company: "Lock Date Is Set..." | MS_COMPANY.cs:7095-7112 | `apps/web/app/(app)/masters/companies/page.tsx:183-195`; `apps/api/src/routes/companyIdentity.ts:100-122` | SAME | apps/web/test/features/modules/companyMasterLock.mjs (lock-date.set-and-refuse-voucher); apps/api/test/companyLockDate.db.test.ts | Money and stock: vouchers up to this date are closed. |
| CMP-038 | A date that is no date | MS_COMPANY.cs:7102-7105 | `apps/web/app/(app)/masters/companies/page.tsx:666-681` | WEB-CHANGE | - | desktop-adaptations.md "Company Lock Date": 31/04 is refused with the same text. |

## Bar

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| CMP-039 | Print: Company.RPT of the open company; "You Have No Print Rights....." | MS_COMPANY.cs:6626-6639 | `apps/web/app/(app)/masters/companies/page.tsx:435-441`; `apps/web/app/(app)/masters/companies/page.tsx:446-481`; `apps/api/src/modules/masters/companyIdentity.ts:206-214` | SAME | apps/web/test/features/modules/companyMaster.mjs (print.company-rpt.pending) | The case runs in spite of its name. |
| CMP-040 | Cancel: new company again | MS_COMPANY.cs:6641-6658 | `apps/web/app/(app)/masters/companies/page.tsx:407-414` | SAME | apps/web/test/features/modules/companyMaster.mjs (cancel.pending) | - |
| CMP-041 | "You cant Delete Defoult company..." for 01 | MS_COMPANY.cs:6116-6119 | `apps/web/app/(app)/masters/companies/page.tsx:417-420`; `apps/api/src/modules/masters/companyIdentity.ts:217` | SAME | apps/api/test/companyIdentity.db.test.ts (applies Lite and default deletion refusals) | Company 01 is the only one in Lite. |
| CMP-042 | Delete of another company removes its rows at once | MS_COMPANY.cs:6124-6267 | `apps/web/app/(app)/masters/companies/page.tsx:381-389`; `apps/api/src/modules/masters/companyIdentity.ts:216-233` | WEB-CHANGE | - | The web hides the company and purges it after 30 days (desktop-adaptations.md, WP-FX11). Not reachable in Lite. |
| CMP-043 | Delete with no company chosen: "Please Select Company Code For Delete." | MS_COMPANY.cs:6120-6123 | `apps/web/app/(app)/masters/companies/page.tsx:420-424` | SAME | apps/web/test/features/modules/companyMasterBox.mjs (delete.none-chosen) | The button is always live. |
| CMP-044 | Exit and Esc | MS_COMPANY.cs:5848-5852; MS_COMPANY.cs:6313-6316 | `apps/web/app/(app)/masters/companies/page.tsx:309-327`; `apps/web/app/(app)/masters/companies/page.tsx:442-444` | SAME | apps/web/test/features/modules/companyMasterExit.mjs (bar.exit-leaves, keys.escape-leaves-and-captions) | - |
| CMP-045 | Company reset: double-click on the title, "Data Is Reset ok...." | MS_COMPANY.cs:7046-7049; MS_COMPANY.cs:6826-7022 | `apps/web/app/(app)/masters/companies/page.tsx:340-358` | WEB-CHANGE | - | desktop-adaptations.md "Company reset"; apps/web/test/features/modules/companyMasterReset.mjs. Deletes money and stock on both. |

Not reachable in Lite: 5 branches, the UAE labels and panel, the Basic limit of two companies, the Fan and AppScheme copies
(`:6068-6102`), "Reset Compnay" on Ctrl+R (six licences) and the hidden Mail Api box (`:4125-4134`).
