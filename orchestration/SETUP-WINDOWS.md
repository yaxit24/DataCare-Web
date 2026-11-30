# Setting up the native Windows machine

Target: Windows 11, **native** (PowerShell, not WSL), with Claude Code, Kiro and OpenCode. Written 30 November 2026
from a read-only audit of the repository; the tooling fixes it found (spawning `pnpm`, stopping servers, `\` paths,
`python3`, the Kiro hook, line endings) are on `main` since PR #330. Allow about an hour.

Versions come from the repository: Node `>=24` (`web/package.json` engines; CI uses 24), pnpm `9.15.4`
(`packageManager`), Python 3.12, Postgres image `postgres:16-alpine`, Playwright Chromium 1.61.1, Prisma 7.10.

## 1. Install (PowerShell as Administrator)

```powershell
# Long paths (node_modules/.pnpm gets deep) and Docker's WSL 2 engine
New-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force
wsl --install --no-distribution        # Docker Desktop's engine only; reboot afterwards

winget install -e --id Git.Git          # includes Git Bash, sh, and Git LFS
winget install -e --id GitHub.cli
winget install -e --id OpenJS.NodeJS --version 24.*     # or nvm-windows: nvm install 24; nvm use 24
winget install -e --id Python.Python.3.12 --scope user
winget install -e --id Docker.DockerDesktop
```

Then, in **Settings → Apps → Advanced app settings → App execution aliases**, turn **off** `python.exe` and
`python3.exe` (they are Microsoft Store stubs). Make `python3` resolve to the real interpreter, because the docs,
skills and CI commands call it:

```powershell
$py = (Get-Command python).Source
Copy-Item $py (Join-Path (Split-Path $py) 'python3.exe')
```

Turn on **Developer Mode** (Settings → System → For developers) so Git can create symlinks (one test needs them).

Install the AI tools: Claude Code, Kiro (IDE; also the Kiro CLI if you use `kiro-cli chat --agent datacare`), and
OpenCode (`npm i -g opencode-ai`, or `node orchestration/setup/bootstrap.mjs --install` after cloning).

### Optional Claude Code plugins (vetted 30 Nov 2026)

Plugins run with full access to the repository and the machine; install only these, from the sources named:

- **Claude Code Setup** (Anthropic's official marketplace): `/plugin install claude-code-setup@claude-plugins-official`.
  Read-only: it recommends hooks, skills, subagents and MCP servers for the project. Run it once in the main
  agent's session and apply only what fits `AGENTS.md`.
- **Elephant-Goldfish Model** (Google, Apache 2.0, not an officially supported product):
  `claude plugin marketplace add google/elephant-goldfish-model`, then `claude plugin install egm@egm`. One session
  drafts a design and fresh stateless subagents review it before code is written — use it for the design-heavy
  packages (WP-A2 shared shell, WP-D1/D2 Data Refresh families, WP-T5 Hallmark Sale).
- **Ponytail** (MIT, individual author; independent test measured ~10% lower cost, below its advertised figures):
  `/plugin marketplace add DietrichGebert/ponytail`, then `/plugin install ponytail@ponytail`. Optional, main agent
  only; remove it if citations, tests or desktop message texts get thinner.

Not to install: scrapers that read gated sites (LinkedIn, Instagram, X, Reddit) through logged-in cookies — against
those sites' terms and not needed here. Kiro sessions do not use Claude Code plugins.

## 2. Configure (new PowerShell, normal user)

```powershell
git lfs install
git config --global core.autocrlf false      # sources are LF; .gitattributes also pins LF for web/, docs/, orchestration/
git config --global core.longpaths true
git config --global core.symlinks true
corepack enable; corepack prepare pnpm@9.15.4 --activate
pnpm config set script-shell "C:\Program Files\Git\bin\bash.exe"   # package scripts use POSIX syntax (NODE_OPTIONS=..., &&)
[Environment]::SetEnvironmentVariable('PYTHONUTF8','1','User')     # docs_check --write must write UTF-8
# Git's usr\bin provides sh, test, wc for a few gate commands:
[Environment]::SetEnvironmentVariable('Path', "C:\Program Files\Git\usr\bin;" + [Environment]::GetEnvironmentVariable('Path','User'), 'User')
```

Exclude the repository folder, the pnpm store and Docker's data folder from antivirus real-time scanning (installs
and test runs are much faster).

Give Docker Desktop's WSL 2 engine most of the machine (it defaults to half the RAM): create
`%UserProfile%\.wslconfig` as in [`CI.md`](CI.md) §4 (e.g. `memory=48GB`, `processors=12` on a 64 GB / 16-core
machine), then `wsl --shutdown` and restart Docker Desktop. Each parallel test stack needs about 1.5 GB.

Check the ports the test stack uses are not in a Windows reserved range:

```powershell
netsh int ipv4 show excludedportrange protocol=tcp   # 5433, 55433-55499, 4410-4699 must not fall inside a range
```

## 3. Clone and install

```powershell
mkdir D:\datacare; cd D:\datacare
$env:GIT_LFS_SKIP_SMUDGE = '1'               # the repository holds ~1.1 GB of LFS (desktop binaries, data, reports)
git clone https://github.com/yaxit24/DataCare-Web.git
cd DataCare-Web
git lfs pull --include "unified/reports/**,unified/database/backups/**"   # reports for print work; data for replays
cd web
pnpm install --frozen-lockfile
pnpm --filter @datacare/web exec playwright install chromium            # no --with-deps on Windows
gh auth login
```

Worktrees for parallel sessions go next to the clone, e.g. `D:\datacare\wt\<wp-id>` (`git worktree add`), never
inside it.

## 4. Smoke test (wave −1 — do this before any work package)

Run from `D:\datacare\DataCare-Web\web` with Docker Desktop running. Each must pass; if one fails, fixing it is the
first job (record it in the plan).

```powershell
pnpm typecheck; pnpm format:check
node scripts/lint-workspace.mjs; node scripts/check-size-budget.mjs
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-kernel-conformance.mjs
# one database test file through the isolated stack
$env:PARITY_TEST_PORT='55441'; $env:PARITY_TEST_PROJECT='smoke'
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run accountRefreshSales.db
# one browser module (build the web app for the API port first)
$env:API_ORIGIN='http://127.0.0.1:55451'; pnpm --filter @datacare/web build
$env:PARITY_API_PORT='55451'; $env:PARITY_WEB_PORT='55452'; $env:FEATURE_E2E_MODULES='purchase-return'
node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
# the 49 Lite screens at 1366x768 (writes JSON + screenshots outside the repo)
$env:PROBE_OUT='D:\datacare\probe'; Remove-Item Env:FEATURE_E2E_MODULES
node scripts/parity-test-env.mjs -- node apps/web/test/features/run-visual-probe.mjs
cd ..; python3 docs/tools/docs_check.py; python3 docs/master-parity-plan-2026-09-29/validate_plan.py
# finally, the whole CI pipeline in parallel on this machine (about 10-15 minutes on 64 GB)
cd web; node scripts/ci-local.mjs
```

Known differences from Linux CI: the bash-only merge-queue scripts under `orchestration/tools/` run with
`bash orchestration/...` from Git Bash; `web/scripts/rasterize-order-report-review.swift` is macOS-only (ignore).
Copy `orchestration/config/machine.example.json` to `<repo>/state/machine.json` if you use the dispatcher.

## 5. Desktop database for real-data checks (optional until wave 2)

The Data Refresh replay (`web/apps/api/integration/replay-desktop.mjs`, `integration/replay-check/*.mjs`) reads the
owner's desktop year from SQL Server on `127.0.0.1:14339`, database `Next24M`, user `sa`. Real data: aggregates only,
outputs outside the repository, the password in a file outside the repository.

```powershell
$pw = "D:\datacare\secrets\mssql.pw"; New-Item -ItemType Directory -Force (Split-Path $pw) | Out-Null
# generate a strong random password into the file (never print it)
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 24 | % {[char]$_}) + '!a1' | Set-Content -NoNewline $pw
docker run -d --name dc-nextmain -e ACCEPT_EULA=Y -e "MSSQL_SA_PASSWORD=$(Get-Content $pw)" `
  -p 127.0.0.1:14339:1433 mcr.microsoft.com/mssql/server:2022-latest
Start-Sleep 30
docker cp unified\database\backups\Next24.mdf dc-nextmain:/var/opt/mssql/data/att_Next24.mdf
docker cp unified\database\backups\Next24.ldf dc-nextmain:/var/opt/mssql/data/att_Next24.ldf
docker exec -u 0 dc-nextmain chown mssql /var/opt/mssql/data/att_Next24.mdf /var/opt/mssql/data/att_Next24.ldf
docker exec -e "SQLCMDPASSWORD=$(Get-Content $pw)" dc-nextmain /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa `
  -Q "CREATE DATABASE [Next24M] ON (FILENAME='/var/opt/mssql/data/att_Next24.mdf'),(FILENAME='/var/opt/mssql/data/att_Next24.ldf') FOR ATTACH"
```

Then run the checks as `web/apps/api/integration/replay-check/account-check.mjs` describes, with
`ORACLE_MSSQL_PASSWORD_FILE=D:\datacare\secrets\mssql.pw` and `ORACLE_OUT_DIR`/`OUT` outside the repository.

## 6. Desktop application (for side-by-side checks in wave 4)

Install the desktop from `DataCareSetup/` (needs `git lfs pull --include "DataCareSetup/**"`) and point it at a SQL
Server holding a **copy** of the data, so an operator can compare each web screen with the desktop screen: keyboard
flow, focus, messages, prints. The .NET Framework 4.8 compiler (`csc.exe`, part of Windows) runs the desktop
calculation oracle under `web/scripts/desktop-oracle` (WP-40/41), which CI already runs on `windows-latest`.
