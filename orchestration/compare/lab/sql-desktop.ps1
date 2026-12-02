# Read-only query against the desktop SQL Server (mock data). Usage: powershell -File sql-desktop.ps1 Next23 "SELECT ..."
param([string]$Db, [string]$Sql)
if ($Sql -notmatch '^\s*(select|with)\b') { Write-Error 'read-only: SELECT/WITH only'; exit 2 }
$cn = New-Object System.Data.SqlClient.SqlConnection "Server=.\SQLEXPRESS;Integrated Security=True;Database=$Db;ApplicationIntent=ReadOnly"
$cn.Open(); $da = New-Object System.Data.SqlClient.SqlDataAdapter($Sql, $cn); $t = New-Object System.Data.DataTable; [void]$da.Fill($t); $cn.Close()
$t | Format-Table -AutoSize | Out-String -Width 400
