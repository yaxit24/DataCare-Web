# Read-only SQL Server bridge for inventory.mjs with the integrated Windows login. Started by sql-adapters.mjs.
# Input: one base64 (UTF-8) SELECT statement per line. Output: "C <columns>", "R <cells>", "E", or "X <error number>".
# Error messages are never written: they can quote a server, a login or a value.
$ErrorActionPreference = 'Stop'

function Get-SqlErrorNumber($record) {
  $exception = $record.Exception
  while ($null -ne $exception) {
    if ($exception -is [System.Data.SqlClient.SqlException]) { return $exception.Number }
    $exception = $exception.InnerException
  }
  return 0
}
function ConvertTo-Cell($value) {
  if ($null -eq $value -or $value -is [System.DBNull]) { return '-' }
  $text = [System.Convert]::ToString($value, [System.Globalization.CultureInfo]::InvariantCulture)
  return '=' + [System.Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($text))
}
function Write-Line($text) {
  [Console]::Out.Write($text + "`n")
  [Console]::Out.Flush()
}

$connection = $null
try {
  $settings = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
  $settings['Data Source'] = $env:CUTOVER_BRIDGE_HOST
  $settings['Initial Catalog'] = $env:CUTOVER_BRIDGE_DATABASE
  $settings['Integrated Security'] = $true
  $settings['ApplicationIntent'] = 'ReadOnly'
  $settings['Connect Timeout'] = 15
  $connection = New-Object System.Data.SqlClient.SqlConnection($settings.ConnectionString)
  $connection.Open()
  Write-Line 'E'
} catch {
  Write-Line ('X ' + (Get-SqlErrorNumber $_))
  exit 1
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line.Trim() -eq '') { continue }
  $reader = $null
  try {
    $command = $connection.CreateCommand()
    $command.CommandText = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($line.Trim()))
    $command.CommandTimeout = 600
    $reader = $command.ExecuteReader()
    $cells = @('C')
    for ($i = 0; $i -lt $reader.FieldCount; $i++) { $cells += (ConvertTo-Cell $reader.GetName($i)) }
    Write-Line ($cells -join ' ')
    while ($reader.Read()) {
      $cells = @('R')
      for ($i = 0; $i -lt $reader.FieldCount; $i++) { $cells += (ConvertTo-Cell $reader.GetValue($i)) }
      Write-Line ($cells -join ' ')
    }
    $reader.Close()
    Write-Line 'E'
  } catch {
    if ($null -ne $reader) { try { $reader.Close() } catch { } }
    Write-Line ('X ' + (Get-SqlErrorNumber $_))
  }
}
$connection.Close()
