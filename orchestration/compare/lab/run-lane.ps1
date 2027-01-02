# Runs one Kiro comparison tester in its own (minimized) window on the interactive desktop.
# Usage: powershell -ExecutionPolicy Bypass -File run-lane.ps1 -Lane C1 -Menus "..." [-Extra "first do ..."]
# Do not launch testers as children of Claude Code's background shell: they land on a non-interactive desktop whose
# small desktop heap runs out after ~30 min of child processes (0xC0000142, seen in C5, C3 and PostgreSQL on 1 Dec).
# Kiro's rate limit is shared with the other machines: when a run dies on a throttle error the runner waits and
# restarts the lane with a resume note (up to 6 attempts); each attempt logs to kiro-<n>.log.
param([Parameter(Mandatory)][string]$Lane, [Parameter(Mandatory)][string]$Menus, [string]$Extra = '')
$lab = 'C:\Users\DELL\datacare-lab'
$dir = Join-Path $lab "lanes\$Lane"
New-Item -ItemType Directory -Force $dir, (Join-Path $lab "evidence\$Lane") | Out-Null
$prompt = "You are comparison tester lane $Lane (env LANE=$Lane). Your menus: $Menus. Read C:/Users/DELL/datacare-lab/LAB.md first and follow it. $Extra Test every one of your menus side by side on the desktop and the web, visually as an operator (screenshots at every step, looked at by you) and against the desktop source, in full detail: every field, default, focus, Enter flow, F-key, message text, calculation, saved row, ledger/stock effect, print and report. Also measure: time to open each screen and to save on both apps. Write your findings to C:/Users/DELL/datacare-lab/findings/$Lane.md in the LAB.md format, appending each finding as soon as it is confirmed (never keep findings only in memory: a run can be cut off at any time), and finish with the Coverage section. Work scripts go in $dir."
$resume = " RESUME: an earlier run of this lane was cut off (rate limit). Read findings/$Lane.md, your scripts and evidence in $dir and evidence/$Lane first, do not redo finished scenarios, continue with the rest. If desk.lock shows your lane as holder, the earlier run held it: run release then acquire again. Leave the desktop clean as LAB.md says."
Set-Content -Path (Join-Path $dir 'prompt.txt') -Value $prompt -Encoding utf8
Set-Content -Path (Join-Path $dir 'resume.txt') -Value $resume -Encoding utf8
$runner = @"
`$env:LANE = '$Lane'
Set-Location '$lab'
`$host.UI.RawUI.WindowTitle = 'Kiro tester $Lane'
for (`$n = 1; `$n -le 6; `$n++) {
  `$p = Get-Content -Raw '$dir\prompt.txt'
  if (`$n -gt 1) { `$p += (Get-Content -Raw '$dir\resume.txt') }
  `$log = "$dir\kiro-`$n.log"
  & 'C:\Users\DELL\AppData\Local\Kiro-Cli\kiro-cli.exe' chat --no-interactive --trust-all-tools --agent dc-compare-tester --model claude-sonnet-5.5 `$p *>&1 | Out-File -FilePath `$log -Encoding utf8
  `$code = `$LASTEXITCODE
  "lane $Lane attempt `$n exited `$code at `$(Get-Date)" | Out-File -Append -FilePath '$dir\kiro.log' -Encoding utf8
  if (`$code -eq 0 -or -not (Select-String -Path `$log -Pattern 'Throttl|rate limit' -Quiet)) { break }
  Start-Sleep -Seconds (120 * `$n)
}
"lane $Lane finished at `$(Get-Date)" | Out-File -Append -FilePath '$dir\kiro.log' -Encoding utf8
"@
Set-Content -Path (Join-Path $dir 'runner.ps1') -Value $runner -Encoding utf8
$proc = Start-Process powershell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $dir 'runner.ps1')) -WindowStyle Minimized -PassThru
"started lane $Lane in window pid $($proc.Id)"
