# Starts the compare web stack detached (API :4000, web :4001); logs in datacare-lab\api.log / web.log.
# Detached on purpose: children of Claude Code's background shell get stopped under memory pressure.
$lab = 'C:\Users\DELL\datacare-lab'
$api = @'
Get-Content C:\Users\DELL\datacare-lab\secrets\compare.env | ForEach-Object { $k, $v = $_ -split '=', 2; if ($k) { Set-Item "env:$k" $v } }
$env:NODE_ENV = 'development'; $env:SEED_DEMO = '1'; $env:PORT = '4000'; $env:DEMO_TENANT = 'default'
Set-Location C:\Users\DELL\datacare-web\web
node apps/api/dist/server.js *> C:\Users\DELL\datacare-lab\api.log
'@
$web = @'
$env:API_ORIGIN = 'http://127.0.0.1:4000'
Set-Location C:\Users\DELL\datacare-web\web\apps\web
node node_modules\next\dist\bin\next start -p 4001 *> C:\Users\DELL\datacare-lab\web.log
'@
Set-Content "$lab\scripts\run-api.ps1" $api -Encoding utf8
Set-Content "$lab\scripts\run-web.ps1" $web -Encoding utf8
foreach ($f in 'run-api.ps1', 'run-web.ps1') {
  Start-Process powershell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$lab\scripts\$f") -WindowStyle Hidden
}
'started api and web'

