# Dependencies and merge order

Coding is parallel; **merging is the bottleneck** (each pull request's CI takes about 40 minutes, and a few files
conflict every time — plan §10.4). This file fixes what must land before what, and the order the main agent merges
in, so parallel sessions do not block each other.

## Dependency graph

```
wave −1  Windows smoke test (main agent)
   │
wave 0   WP-A1 hygiene ─┐
         WP-X1 guards  ─┼──► (A2 and X1 must be merged before wave-1 screens/writers are finished)
         WP-A2 shell   ─┘
   │
wave 1   WP-T1 purchase      WP-V1 cash/bank     WP-M1 masters
         WP-T2 sales return  WP-V2 contra/fine/OC WP-M2 tags/stock adjust
         WP-T3 sales + order WP-V3 approval      WP-C1 company utilities
         WP-T4 wholesale     WP-T5 hallmark sale (after WP-T3 for sales.ts)
         WP-X3 time zone     WP-X2 lookup/help (shared files: merge these two first in wave 1)
   │
wave 2   WP-R1 ledger/stock/tag reports
         WP-R2 RP_ALL reports ............ needs WP-T2 merged (return variant reads RTN_* columns)
         WP-R3 cash bank report + GST prints
         WP-D1 refresh: purchase/sales apply, purchase-return, sales-return ... needs WP-T1, WP-T2 merged
         WP-D2 refresh: order-cancel, sales-order, wholesale, wholesale-return  needs WP-T3, WP-T4, WP-V2 merged
         WP-D3 stock refresh check, Old Field, undo
   │
wave 3   WP-P1 print content .............. needs WP-T1, WP-T2, WP-T3, WP-T4 merged
         WP-C3 backup restore, Lite Soft import
         WP-P2 WhatsApp share button (last)
   │
wave 4   verification (plan §12) — main agent plus 3–4 sessions fixing what it finds
```

Sessions of a later wave may **start** before their dependencies merge (read, write tests, draft), but they rebase on
`origin/main` and finish only after the dependency is merged.

## Merge order

Inside a wave, merge in this order (smallest blast radius and fewest shared files first). A pull request is merged
when: it is in scope, every required check is green on its newest commit, the main agent ran its DB tests and
browser module locally, and it contains the newest `main`.

| Wave | Order |
|---|---|
| 0 | WP-A1 → WP-X1 → WP-A2 |
| 1 | WP-X3 (Mac) → WP-X1F, WP-V2F, WP-M1F (Mac, any order) → WP-X2 → WP-M1 → WP-C1 → WP-V2 → WP-V1 → WP-M2 → WP-T1 → WP-T2 → WP-T4 → WP-V3 → WP-T3 → WP-T5 |
| 2 | WP-R1 → WP-R3 → WP-R2 → WP-D1 → WP-D2 → WP-D3 |
| 3 | WP-C3 → WP-P1 → WP-P2 |

## Keeping the queue moving

CI is parallel (about 12 minutes per code pull request, [`../CI.md`](../CI.md)); GitHub runs about 20 jobs at a
time and a pull request uses 11, so keep **two or three** pull requests in CI behind the one being merged. Run
`node scripts/ci-local.mjs` on the merge candidate while its CI runs.

- **Rebase, then CI, then merge — one at a time per conflict group.** Packages that touch none of the hot-spot files
  (route count, kernel baseline, posting literals, size budget, feature baseline) can be merged back to back; the
  others go one at a time because each changes a shared count.
- **Run CI for the next two or three in parallel** while the current one merges; after a merge, rebase only those
  that actually conflict.
- **Route count** (`web/apps/api/test/routePolicy.test.ts`): additive; on conflict take `main`'s number plus this
  branch's new routes.
- **Kernel baseline / posting literals:** never add an entry to make a gate pass; move code to the shared kernel or
  resolve the account from configuration.
- **A flaky browser case:** read its log and screenshot first; re-run the failed job at most once; if it fails again,
  fix the test (the plan's U24 shows the pattern) rather than re-running.
- The repository's merge-queue scripts (`orchestration/tools/merge-queue/`, run with `bash` from Git Bash) automate
  rebase-and-merge with the conflict rules above; `orchestration/tools/merge-when-green.sh <pr> <worktree>` merges
  one PR when it is green.
