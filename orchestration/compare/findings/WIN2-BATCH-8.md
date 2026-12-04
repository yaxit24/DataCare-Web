# Win(2) desktop-vs-web comparison, batch 8, lane C5 masters re-run on Lite (Party, Address, Product, Group, Item, AutoItem, Employee, Tax, Party Opening, Daily Rate): re-check results, no new findings

Detail behind the re-check sentences added to rows B201, B202, U200, U201, U205, U207 and U208 of `orchestration/LITE-FINISH-PLAN.md`. Lab: 2 Dec 2026, Lite desktop (NextDm Jul 2025, company 01) against web `main` build 1b7f9b08 (masters rework WP-M1G #401 included; `origin/main` 632e24df has no later change to a master, party, item, daily-rate or ac-opbl file); every claim re-checked on 2 Dec against the Jun 2026 desktop source `unified/src/csharp/DataCareNext/` (the `csharp_nextdm` copies are the same for these forms).

The tester was cut off by a usage limit at 20:09: `findings/C5.md` holds the first run's findings C5-01 .. C5-20 (old Pro 2020 desktop) unchanged and one new finding, C5-21 (rejected below). The Lite results were taken from the tester's trace outputs and 114 `l2-*` screenshots. No C5 finding was confirmed as new, so this batch uses no new plan ids.

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| none | | no new rows | | |

---

## Re-check on Lite (existing rows)

| Row | Finding | Result | Detail |
|---|---|---|---|
| U200 | C5-02 | still reproduces | Item opens with the Pr Code list dropped down over Gr Code .. Unit Name ([`l2-items-open-web.png`](../evidence/C5/l2-items-open-web.png)); the Lite desktop opens clean ([`l2-item-open-desk.png`](../evidence/C5/l2-item-open-desk.png)). |
| U201 | C5-03 | still reproduces, narrowed | Product: desktop `X`, web `C5 LITES PRODX` ([`l2-product-opened-x-desk.png`](../evidence/C5/l2-product-opened-x-desk.png)). Party on the web now selects the text and typing `x` gives `X` (`party/page.tsx:427`). |
| B201 | C5-06 | code fixed, data blocks the check | Web units come from `SELECT DISTINCT coalesce(UNIT_NAME,'') ... ORDER BY 1` (`itemMaster.ts:296-309`) and the form takes index 0 (`items/page.tsx:135-156`), as `AddCboItem` (`MS_ITEM.cs:3631-3648`). The web company has blank-unit items (GOLD, SILVR), so the first entry is blank; clean them. |
| B202 | C5-16 | fixed | `C5@Lite.Com` typed in Address Email shows `c5@lite.com` and saves. |
| U205 | C5-08 | fixed | Item form and the fixed bar fit 1366x768 ([`l2-items-open-web.png`](../evidence/C5/l2-items-open-web.png)). |
| U207 | C5-15 | fixed | Party Opening list Sr., AcGr, Account Name, Dr Balance, Cr Balance, Total, Differenc ([`l2-popen-open-web.png`](../evidence/C5/l2-popen-open-web.png)); desktop not run on Lite. |
| U208 | C5-19 | fixed | Party fixed action bar visible ([`l2-party-open-web.png`](../evidence/C5/l2-party-open-web.png)). |
| B200, B31, U206 | C5-04/07/17/20, C5-11, C5-12 | not re-checked | No saved-row SQL compare and no Daily Rate run on Lite. |

## Rejected (do not fix from this lab)

- C5-01, C5-05 (Item Ght % / Oth Dtl Rate Type and Enter stops): the Lite desktop draws both boxes ([`l2-item-open-desk.png`](../evidence/C5/l2-item-open-desk.png)), `MS_ITEM.cs:3559-3601, :3716-3725`.
- C5-09 (duplicate Pr + Gr question): the Lite desktop asks the same Yes/No question as the web ([`l2-item-dup-msg-desk.png`](../evidence/C5/l2-item-dup-msg-desk.png), `MS_ITEM.cs:3473`).
- C5-10 (Employee Day Hour): present on the Lite desktop ([`l2-emp-open-desk.png`](../evidence/C5/l2-emp-open-desk.png), `MS_EMP.cs:1714`).
- C5-13 (Party tab layout): the Lite desktop layout equals the web's ([`l2-party-open-desk.png`](../evidence/C5/l2-party-open-desk.png), [`l2-party-open-web.png`](../evidence/C5/l2-party-open-web.png)).
- C5-14 (Party Opening Dm columns): hidden by the company column setup (`COL_MAST` book `AC_OPBL`, `TR_AC_OPBL.cs:1617-1657`), not a screen difference; not re-run on Lite.
- C5-18 (Tax % lost on the last grid row): desktop defect reproduced on Lite ([`l2-tax-r1-desk.png`](../evidence/C5/l2-tax-r1-desk.png), `MS_TAX.cs:1284, :1886`); the web keeps the value. Record as an adaptation if the owner wants it written down.
- C5-21 (Party: the web has an Lcs No box the Lite desktop screen lacks): `tLcsNo` is visible in the source and resx (`MS_ACCT.cs:3854, :4621, :7825, :9630`; no `Visible` change at `:5973-5989`; tab index 17) and the web follows it (`party/page.tsx:154, :200`). The running NextDm.exe (12 Jul 2025) is older than the Jun 2026 source (its Pan No box is full width, the resx gives 220 px).

## Not covered by the Lite run

- Party: photo, A/D/S buttons, edit, delete, Print, saved-row compare.
- Address: Mobile duplicate result (screenshots exist, nothing written), delete, search, saved-row compare.
- Product: blank name, save, delete, duplicate results not written.
- Group: saved-row compare (B200), ITEM_MAST propagation.
- Item: delete and print results, saved-row compare, stock-use refusal.
- AutoItem: web trace stops at the group pick; no Lite save compare.
- Employee: web trace stops at the account help; Lite save not compared.
- Tax: search, delete, duplicate refusals.
- Party Opening: Lite desktop not run (web open only).
- Daily Rate: not run on Lite (desktop or web).
- Timings and Lite message texts were not recorded.
