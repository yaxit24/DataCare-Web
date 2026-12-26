# CLAUDE.md

Claude Code reads this file in every session in this repository. Read [`START-HERE.md`](START-HERE.md) for the goal and
context, and [`AGENTS.md`](AGENTS.md) for the rules every tool follows. Its hard rules and definition of done bind
every session.

## Which kind of session are you?

**Since 26 December 2026 the Mac, Win(2) and Win(3) share the work as
[`orchestration/THREE-MACHINES.md`](orchestration/THREE-MACHINES.md) says: the Mac reviews and merges, Win(3) builds, Win(2)
compares with the real desktop.** Read that page first. Where it differs from the roles below, it wins; the hard rules stay.

**The main agent.** The owner opened you to run the remaining work ("you are the main agent"). Your job:

1. Run [`orchestration/LITE-FINISH-PLAN.md`](orchestration/LITE-FINISH-PLAN.md) wave by wave, in the order of
   [`orchestration/lite-finish/ORDER.md`](orchestration/lite-finish/ORDER.md). Wave −1 is the Windows smoke test in
   [`orchestration/SETUP-WINDOWS.md`](orchestration/SETUP-WINDOWS.md).
2. For each work package, create its worktree and branch (`git worktree add ..\wt\<wp-id> -b agent/<wp-id>-<slug>
   origin/main`), assign it a port slot ([`PORTS.md`](orchestration/lite-finish/PORTS.md)), and hand the brief in
   [`orchestration/lite-finish/<WP>.md`](orchestration/lite-finish/README.md) to a Kiro session (or an OpenCode worker
   for bulk tasks). Track who has what.
3. Review every pull request against the desktop source, not only CI (plan §10.3): read the cited desktop lines,
   check the change does the same thing, run the module's DB tests and browser module locally, look at the screen
   at 1366×768.
4. **Merge** your sessions' pull requests yourself (squash) when they are in the plan's scope, every required CI
   check is green, and you ran the local tests — the owner delegated this (decision D12). Merge in the order of
   `ORDER.md`; rebase stacked branches as `origin/main` plus their own commits.
5. Keep the plan true: tick closed items, add new findings with the next free ID, update §2's measurements after
   each wave.
6. Ask the owner only the plan's §4 questions, when one becomes blocking, and anything in "Stop and ask" below.
7. Spend Kiro credits deliberately: track credits per package against plan §11 and rebalance after wave 1.

The orchestration tooling (`orchestration/README.md`: dispatcher, packets, merge queue, `dc-architect` skill) is
available and may be used; the work order is the Lite finish plan, not the older package table in
`orchestration/PLAN.md`.

A second machine (the Mac) runs a QA lead at the same time: it tests the app as an operator, adds findings to the
plan in its own ID range (B100+, U100+, G100+, X100+) through docs-only PRs, and re-tests each package after it
merges. Pick its rows up like any other; see [`orchestration/TWO-MACHINES.md`](orchestration/TWO-MACHINES.md).

**The QA lead (Mac).** The owner opened you on the Mac to test and verify. Follow
[`orchestration/TWO-MACHINES.md`](orchestration/TWO-MACHINES.md): never change code under `web/`, add findings only
in the Mac ID ranges, merge only your own docs-only plan PRs.

**The comparison lead (Win(2)).** The owner opened you on the laptop that runs the desktop (Pro, mock data only).
Follow [`orchestration/DESKTOP-COMPARE.md`](orchestration/DESKTOP-COMPARE.md): compare every Lite menu side by side
in full detail, never change code under `web/`, let Kiro testers do the comparisons, file confirmed findings in the
Win(2) ID range (B200+, U200+, G200+, X200+) through docs-only PRs.

**An implementation session.** You were given one work package. Follow its brief and `AGENTS.md`; open a pull
request; do not merge.

**A worker.** Your first instruction pointed you to a prompt file under the `.orch` folder of your worktree. That
file is your whole job. Follow it, write the report it asks for, and stop. Do not commit or push.

**Anything else** (a question, a one-off fix): answer it under the rules of `AGENTS.md`. For any change, work on a
branch in a worktree, never on `main` and never in the base clone.

## Stop and ask the owner

A decision the plan does not record; anything that needs real customer data beyond the aggregate replays the plan
describes; lifting a containment rule; production deployment; a package that failed three attempts; any sign that a
locked rule (no push to `main`, no weakened test) is the only way forward.

## Rules for every Claude session here

- Never push to `main`, force-push, reset hard, clean, or skip hooks.
- Never print or copy a secret. Provider keys live outside the repository; name variables, never values.
- The desktop source under `unified/src/csharp/DataCareNext/` is the authority for business behaviour and is
  read-only.
- Use the lowest model and effort a step needs; send bulk reading and long test runs to subagents (`dc-scout`,
  `dc-reviewer`) or workers.
