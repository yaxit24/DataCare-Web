# Lite finish: work package briefs

One file per work package of [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md). Each brief holds the package's
items (with desktop evidence and size), the files it owns, its dependencies, its port slot, the exact commands to
run, and a prompt to paste into a Kiro session. The briefs are generated from the plan; when the plan changes,
regenerate them (the generator logic is described below) or edit the plan and the brief together.

| Also here | |
|---|---|
| [`ORDER.md`](ORDER.md) | What must land before what, and the merge order |
| [`PORTS.md`](PORTS.md) | One isolated test stack per session |
| [`DATA-REFRESH-RECIPES.md`](DATA-REFRESH-RECIPES.md) | Desktop builders, source tables, web writers and traps per voucher family |

## Packages

| Wave | Package | Scope | Open items | Port slot |
|---|---|---|---|---|
| 0 | [WP-A1](WP-A1.md) | Hygiene: Lite menu Purchase Rpt route; Lite-edition test tenant + a Lite browser pass and probe; adaptations doc consolidation; stale catalog texts; flaky/portable test fixes | 6 | 1 |
| 0 | [WP-A2](WP-A2.md) | Shared transaction shell for 1366×768: compact header band, grid gets the space, one bottom action bar (Print, Save, Cancel, Delete, Exit + Alt mnemonics), compact F-key strip, initial focus on the first field, one typed date control | 6 | 2 |
| 0 | [WP-X1](WP-X1.md) | Shared save guards + per-voucher USER_UPDATE/DELETE override, adopted by every writer | 8 | 3 |
| 1 | [WP-T1](WP-T1.md) | Purchase + Purchase Rtn writers/screens | 8 | 4 |
| 1 | [WP-T2](WP-T2.md) | Sales Return | 6 | 5 |
| 1 | [WP-T3](WP-T3.md) | Sales + Sales Order | 6 | 6 |
| 1 | [WP-T4](WP-T4.md) | Wh Sales | 5 | 7 |
| 1 | [WP-T5](WP-T5.md) | Hallmark Sale (D14, high priority) | 4 | 8 |
| 1 | [WP-X2](WP-X2.md) | Shared lookup and help: LookupPicker blank Enter, width, MS_HELP behaviour; sidebar active state; party balance banner | 6 | 24 |
| 1 | [WP-X3](WP-X3.md) | Business time zone: one "now" for voucher dates, VCH_TIME and ENTRY_TIME in the company's zone | 2 | 25 |
| 1 | [WP-V1](WP-V1.md) | Cash/Bank vouchers | 5 | 9 |
| 1 | [WP-V2](WP-V2.md) | Contra, Fine Jv, Order Cancel | 4 | 10 |
| 1 | [WP-V3](WP-V3.md) | Approval Isu + Rtn | 6 | 11 |
| 1 | [WP-M1](WP-M1.md) | Masters + Party Opening + Daily Rate | 7 | 12 |
| 1 | [WP-M2](WP-M2.md) | Tag Opening / Only Tag Entry / Tag Cancel / Stock Adjust | 8 | 13 |
| 1 | [WP-C1](WP-C1.md) | Company, Year Create, Balance TrFr, Books, User Create | 8 | 14 |
| 2 | [WP-R1](WP-R1.md) | Ledger Report, Stock Report, Tag Stock | 6 | 15 |
| 2 | [WP-R2](WP-R2.md) | RP_ALL family: Sales, Purchase, Approval, Order reports | 4 | 16 |
| 2 | [WP-R3](WP-R3.md) | Cash Bank report (rebuild from RP_CASH_BANK) + Gst prints | 2 | 17 |
| 2 | [WP-D1](WP-D1.md) | Data Refresh Account: enable Apply for Purchase and Sales; new families purchase-return, sales-return (recipes 1–2) | 2 | 18 |
| 2 | [WP-D2](WP-D2.md) | Data Refresh Account: order-cancel, sales-order, wholesale (+ rate cut, tour sales), wholesale-return (recipes 3–6) | 1 | 19 |
| 2 | [WP-D3](WP-D3.md) | Data Refresh Stock check (preview), Old Field classification, undo of a run | 2 | 20 |
| 3 | [WP-P1](WP-P1.md) | Print content parity (D8): purchase/sales-return/order/Wh variants, master prints, Tag Print labels | 6 | 21 |
| 3 | [WP-C3](WP-C3.md) | Data Backup restore; Lite Soft import against a real `.mdb` (K02) | 2 | 22 |
| 3 | [WP-P2](WP-P2.md) | WhatsApp share button (D6) | 1 | 23 |

## Launching a package (main agent)

1. Check its dependencies in `ORDER.md` are merged (a later package may start reading and writing tests earlier).
2. `git worktree add ..\wt\<wp-id> -b <branch from the brief> origin/main`
3. Open the worktree in Kiro, paste the brief's prompt, and note the session in your tracking table.
4. When its pull request is open: review against the desktop (plan §10.3), run its tests locally, merge in
   `ORDER.md` order.

## Regenerating the briefs

```
python3 orchestration/tools/gen-lite-briefs.py .
```

It reads the plan's item tables (§5–§7: rows `| [ ] <ID> | … | <WP> |`) and the work-package tables of §9
(`| WP-… | scope | files owned | closes |`, ranges such as `G40–G44` expanded). Keep that table shape when editing
the plan. The index table above is maintained by hand.
