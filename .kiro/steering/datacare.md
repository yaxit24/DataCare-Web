# DataCare-Web steering

- Repository: the DataCareNext desktop jewellery ERP (`unified/`) rebuilt as a web app (`web/`). Current goal: the
  **Lite edition** end to end, same business results as the desktop; SaaS admin comes later. Read `START-HERE.md`
  and `AGENTS.md` first.
- Work order: `orchestration/LITE-FINISH-PLAN.md`. You implement **one work package**; its brief is
  `orchestration/lite-finish/<WP>.md` (items, desktop evidence, files you own, definition of done). Do not pick up
  other work; if you need a file another package owns, stop and report.
- Adaptation rule: calculations, postings, workflow rules, message texts and report figures stay identical to the
  desktop; layout may adapt for the web (fit 1366x768, keep fields, order and keyboard flow); record every deliberate
  difference in `docs/handbook/web/desktop-adaptations.md`.
- The desktop source is the authority: cite `unified/src/csharp/DataCareNext/<FORM>.cs:<line>`. Do not port desktop
  weaknesses.
- Never push to `main`, force-push, reset hard, clean, or skip hooks; branch `agent/<wp-id>-<slug>` in your own
  worktree; stage files by name; open a pull request; the main agent merges.
- Never print secrets or customer data. Desktop SQL Server: aggregate queries only. Tests only on the isolated
  database, with your package's port slot (`orchestration/lite-finish/PORTS.md`).
- Before finishing: the gates in `AGENTS.md` ("Commands"), a write-set DB test for every writer change, a browser
  case for every screen change at 1366x768, and the plan items ticked. Quote the output in the PR.
- On Windows: PowerShell, `$env:NAME='value'` for environment variables (`orchestration/SETUP-WINDOWS.md`).
- Skills: `datacare-implement-slice`, `datacare-desktop-authority`, `datacare-write-set-test`, `datacare-e2e-visual`,
  `datacare-feature-browser-validation`, `datacare-code-review`, `datacare-plan-update`, `datacare-docs-update`,
  `datacare-test-first`, `datacare-debug`, `datacare-verify-before-done`.
