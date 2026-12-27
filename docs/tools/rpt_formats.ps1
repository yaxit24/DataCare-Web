<#
.SYNOPSIS
  Extract the field formats (number, date, common) of Crystal Reports .rpt files into one JSON.

.DESCRIPTION
  Opens COPIES of the report files (never the originals) and writes, for every section and every field
  object: section, object name, data source, number format, date format, common format and the
  format formulas. Formats only: no data is read (no database logon, no print, no export).

  Routes, tried in this order:
    1. .NET engine (CrystalDecisions.CrystalReports.Engine.ReportDocument), when -CrystalAssemblyDir is
       given. It needs the full SAP runtime (CrystalDecisions.ReportAppServer.CommLayer and the native
       engine). If it cannot construct a ReportDocument the reason is recorded and route 2 is used.
    2. Crystal print engine API, CRPE32.DLL (Crystal Reports 8.5 runtime, 32-bit): PEOpenPrintJob,
       PEGetNthObjectInSection, PEGetFieldObjectInfo, PEGetObjectFormat, PEGetObjectFormatFormula.
  Only route 2 extracts formats; route 1 is probed so the output says why it was not used.

  CRPE32.DLL is 32-bit: run this script in 32-bit PowerShell
  (%WINDIR%\SysWOW64\WindowsPowerShell\v1.0\powershell.exe). A 64-bit shell relaunches it there.

  PEGetObjectFormat takes a numeric format id. The names given to the ids below were fixed by matching
  the values against extraction_output/rpt_xml (made with the .NET engine on another machine): id 1 is the
  opposite of EnableSuppress, id 2 equals HorizontalAlignment and id 6 equals EnableCanGrow on every object;
  id 52 carries the suppress formula. Decimal places / rounding follow the CR rounding enum (0 <-> round to
  unit 11, 2 <-> hundredth 9, 3 <-> thousandth 8). Ids 16 (suppress if duplicated), 17 (use system
  defaults) and 65 ("show zero values as") are inferred from where they occur, not proved. Every id not
  named here is kept under "raw" so a wrong or missing name can be corrected without re-running.

.PARAMETER ReportDir   Folder with the .rpt files (for example unified/reports).
.PARAMETER OutFile     JSON file to write.
.PARAMETER Names       Report names (without .rpt) to extract. Default: every .rpt in ReportDir.
.PARAMETER NamesFile   Text file with one report name per line (lines starting with # are ignored).
.PARAMETER ScratchDir  Folder for the copies. Default: a new folder under %TEMP%.
.PARAMETER CrystalAssemblyDir  Optional folder with the CrystalDecisions.*.dll assemblies (route 1 probe).

.EXAMPLE
  & "$env:WINDIR\SysWOW64\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass `
    -File docs\tools\rpt_formats.ps1 -ReportDir unified\reports -NamesFile names.txt `
    -OutFile extraction_output\rpt_formats.json
#>
param(
  [Parameter(Mandatory = $true)][string]$ReportDir,
  [Parameter(Mandatory = $true)][string]$OutFile,
  [string[]]$Names,
  [string]$NamesFile,
  [string]$ScratchDir,
  [string]$CrystalAssemblyDir
)
$ErrorActionPreference = 'Stop'

if ([Environment]::Is64BitProcess) {
  $ps32 = Join-Path $env:WINDIR 'SysWOW64\WindowsPowerShell\v1.0\powershell.exe'
  $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath)
  foreach ($k in $PSBoundParameters.Keys) {
    $v = $PSBoundParameters[$k]
    $argList += "-$k"
    if ($v -is [array]) { $argList += ($v -join ',') } else { $argList += [string]$v }
  }
  & $ps32 @argList
  exit $LASTEXITCODE
}

$ReportDir = (Resolve-Path $ReportDir).Path
if ($NamesFile) { $Names = Get-Content $NamesFile | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') } }
if (-not $Names) { $Names = Get-ChildItem $ReportDir -Filter *.rpt | ForEach-Object { $_.BaseName } }
if (-not $ScratchDir) { $ScratchDir = Join-Path ([IO.Path]::GetTempPath()) ('rpt_formats_' + [Guid]::NewGuid().ToString('N').Substring(0, 8)) }
New-Item -ItemType Directory -Force $ScratchDir | Out-Null

# ---------------------------------------------------------------- route 1 probe (.NET engine)
$netRoute = 'not tried (no -CrystalAssemblyDir)'
if ($CrystalAssemblyDir) {
  try {
    foreach ($f in Get-ChildItem $CrystalAssemblyDir -Filter 'CrystalDecisions.*.dll') { [void][Reflection.Assembly]::LoadFrom($f.FullName) }
    $null = New-Object CrystalDecisions.CrystalReports.Engine.ReportDocument
    $netRoute = 'ReportDocument constructed; this script still extracts through CRPE32 (route 2)'
  } catch {
    $e = $_.Exception; $msgs = @()
    while ($e) { $msgs += $e.Message; $e = $e.InnerException }
    $netRoute = 'failed: ' + $msgs[-1]
  }
}

# ---------------------------------------------------------------- route 2 (CRPE32 print engine API)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class RptPE {
 [DllImport("CRPE32.DLL")] public static extern short PEOpenEngine();
 [DllImport("CRPE32.DLL")] public static extern void PECloseEngine();
 [DllImport("CRPE32.DLL")] public static extern short PEGetVersion(short what);
 [DllImport("CRPE32.DLL", CharSet=CharSet.Ansi)] public static extern short PEOpenPrintJob(string path);
 [DllImport("CRPE32.DLL")] public static extern short PEGetErrorCode(short job);
 [DllImport("CRPE32.DLL")] public static extern short PEClosePrintJob(short job);
 [DllImport("CRPE32.DLL")] public static extern short PEGetNSections(short job);
 [DllImport("CRPE32.DLL")] public static extern short PEGetSectionCode(short job, short n);
 [DllImport("CRPE32.DLL")] public static extern short PEGetSectionName(short job, short sc, out IntPtr th, out short len);
 [DllImport("CRPE32.DLL")] public static extern short PEGetNObjectsInSection(short job, short sc);
 [DllImport("CRPE32.DLL")] public static extern uint PEGetNthObjectInSection(short job, short sc, short n);
 [DllImport("CRPE32.DLL")] public static extern short PEGetObjectInfo(short job, uint h, byte[] buf);
 [DllImport("CRPE32.DLL")] public static extern short PEGetFieldObjectInfo(short job, uint h, byte[] buf);
 [DllImport("CRPE32.DLL")] public static extern short PEGetObjectFormat(short job, uint h, short name, byte[] buf);
 [DllImport("CRPE32.DLL")] public static extern short PEGetObjectFormatFormula(short job, uint h, short name, out IntPtr th, out short len);
 [DllImport("CRPE32.DLL")] public static extern short PEGetObjectName(short job, uint h, out IntPtr th, out short len);
 [DllImport("CRPE32.DLL")] public static extern short PEGetHandleString(IntPtr th, StringBuilder sb, short len);

 static string HStr(IntPtr th, short len) { var sb = new StringBuilder(len + 2); PEGetHandleString(th, sb, (short)(len + 1)); return sb.ToString(); }
 static string CStr(byte[] b, int off, int max) { int e = off; while (e < off + max && b[e] != 0) e++; return Encoding.Default.GetString(b, off, e - off); }
 // CR 8.5 structs are byte-packed; StructSize is the first WORD.
 static byte[] Sized(int s) { var b = new byte[s + 16]; b[0] = (byte)(s & 255); b[1] = (byte)(s >> 8); return b; }
 public static string ObjName(short j, uint h) { IntPtr t; short l; return PEGetObjectName(j, h, out t, out l) != 0 ? HStr(t, l) : null; }
 public static string SecName(short j, short sc) { IntPtr t; short l; return PEGetSectionName(j, sc, out t, out l) != 0 ? HStr(t, l) : null; }
 // PEObjectInfo (22 bytes): StructSize, objectType, x, y, width, height, sectionCode
 public static int[] ObjInfo(short j, uint h) { var b = Sized(22); if (PEGetObjectInfo(j, h, b) == 0) return null;
   return new int[] { BitConverter.ToInt16(b, 2), BitConverter.ToInt32(b, 4), BitConverter.ToInt32(b, 8), BitConverter.ToInt32(b, 12), BitConverter.ToInt32(b, 16), BitConverter.ToInt16(b, 20) }; }
 // PEFieldObjectInfo (520 bytes): StructSize, fieldType, valueType, nBytes, fieldName[512]
 public static object[] FieldInfo(short j, uint h) { var b = Sized(520); if (PEGetFieldObjectInfo(j, h, b) == 0) return null;
   return new object[] { (int)BitConverter.ToInt16(b, 2), (int)BitConverter.ToInt16(b, 4), (int)BitConverter.ToUInt16(b, 6), CStr(b, 8, 512) }; }
 // PEValueInfo (311 bytes, CR 8.5): StructSize, valueType, number, currency, boolean, string[256], date[3], datetime[6], time[3], color, integer, char
 public static object Fmt(short j, uint h, short n) { var b = Sized(311); if (PEGetObjectFormat(j, h, n, b) == 0) return null;
   int vt = BitConverter.ToUInt16(b, 2);
   switch (vt) {
     case 0: return BitConverter.ToDouble(b, 4);
     case 1: return BitConverter.ToDouble(b, 12);
     case 2: return BitConverter.ToInt32(b, 20) != 0;
     case 3: return string.Format("{0}-{1}-{2}", BitConverter.ToInt16(b, 280), BitConverter.ToInt16(b, 282), BitConverter.ToInt16(b, 284));
     case 4: return "s:" + CStr(b, 24, 256);
     case 7: return (int)BitConverter.ToInt16(b, 308);
     case 8: return "#" + BitConverter.ToUInt32(b, 304).ToString("X8");
     case 9: return (int)b[310];
     default: return "vt" + vt; } }
 public static string Formula(short j, uint h, short n) { IntPtr t; short l; if (PEGetObjectFormatFormula(j, h, n, out t, out l) == 0) return null; string s = HStr(t, l); return string.IsNullOrEmpty(s) ? null : s; }
}
'@

# Format ids (PEGetObjectFormat) -> names used in the output. See .DESCRIPTION for how they were fixed.
$CommonIds = [ordered]@{
  1 = 'visible'; 2 = 'horizontalAlignment'; 6 = 'canGrow'; 52 = 'suppress'   # 52 has only a formula (suppressFormula)
  16 = 'suppressIfDuplicated'; 17 = 'useSystemDefaults'
}
$NumberIds = [ordered]@{
  18 = 'suppressIfZero'; 19 = 'negativeFormat'; 20 = 'useThousandsSeparator'; 21 = 'useLeadingZero'
  22 = 'decimalPlaces'; 23 = 'roundingFormat'; 24 = 'currencySymbolFormat'; 25 = 'oneCurrencySymbolPerPage'
  26 = 'currencyPosition'; 27 = 'thousandSymbol'; 28 = 'decimalSymbol'; 29 = 'currencySymbol'
  30 = 'allowFieldClipping'; 63 = 'reverseSignForDisplay'; 64 = 'useAccountingFormat'; 65 = 'zeroValueText'
}
$DateIds = [ordered]@{
  32 = 'dateOrder'; 33 = 'yearType'; 34 = 'monthType'; 35 = 'dayType'; 36 = 'dayOfWeekType'; 37 = 'dateType'
  38 = 'firstSeparator'; 39 = 'secondSeparator'; 40 = 'dayOfWeekSeparator'
  57 = 'dayOfWeekPosition'; 58 = 'dateEra'; 59 = 'calendarType'; 60 = 'datePrefix'; 61 = 'dateSuffix'; 62 = 'dayOfWeekEnclosure'
}
$Enums = @{
  negativeFormat = @{ 0 = 'NotNegative'; 1 = 'LeadingMinus'; 2 = 'TrailingMinus'; 3 = 'Bracketed' }
  roundingFormat = @{ 0 = 'NoRounding'; 1 = 'RoundToTenBillionth'; 2 = 'RoundToBillionth'; 3 = 'RoundToHundredMillionth'; 4 = 'RoundToTenMillionth'
    5 = 'RoundToMillionth'; 6 = 'RoundToHundredThousandth'; 7 = 'RoundToTenThousandth'; 8 = 'RoundToThousandth'; 9 = 'RoundToHundredth'
    10 = 'RoundToTenth'; 11 = 'RoundToUnit'; 12 = 'RoundToTen'; 13 = 'RoundToHundred'; 14 = 'RoundToThousand'; 15 = 'RoundToTenThousand'
    16 = 'RoundToHundredThousand'; 17 = 'RoundToMillion' }
  currencySymbolFormat = @{ 0 = 'NoSymbol'; 1 = 'FixedSymbol'; 2 = 'FloatingSymbol' }
  horizontalAlignment = @{ 0 = 'DefaultAlign'; 1 = 'LeftAlign'; 2 = 'HorizontalCenterAlign'; 3 = 'RightAlign'; 4 = 'Justified' }
}
$FieldTypes = @{ 1 = 'database'; 2 = 'formula'; 3 = 'summary'; 4 = 'special'; 5 = 'groupName'; 6 = 'parameter'; 7 = 'runningTotal'; 8 = 'sqlExpression' }
# PEFieldObjectInfo.valueType (CR 8.5 numbering, checked on the output: dates are 10, strings 12, page number 6, pictures 15)
$ValueTypes = @{ 1 = 'int8s'; 2 = 'int8u'; 3 = 'int16s'; 4 = 'int16u'; 5 = 'int32s'; 6 = 'int32u'; 7 = 'number'; 8 = 'currency'; 9 = 'boolean'
  10 = 'date'; 11 = 'time'; 12 = 'string'; 13 = 'memo'; 14 = 'memo'; 15 = 'blob'; 16 = 'datetime' }
$AreaNames = @{ 1 = 'RH'; 2 = 'PH'; 3 = 'GH'; 4 = 'D'; 5 = 'GF'; 7 = 'PF'; 8 = 'RF' }

function Get-Value($v) { if ($v -is [string] -and $v.StartsWith('s:')) { return $v.Substring(2) } return $v }
function Get-Named($j, $h, $ids, [hashtable]$raw, [hashtable]$formulas) {
  $o = [ordered]@{}
  # ($ids is an ordered dictionary: $ids[1] would index by position, so walk its entries)
  foreach ($e in $ids.GetEnumerator()) {
    $id = [int]$e.Key; $name = [string]$e.Value
    if ($raw.ContainsKey($id)) {
      $val = Get-Value $raw[$id]
      if ($Enums.ContainsKey($name) -and $val -is [int] -and $Enums[$name].ContainsKey($val)) { $val = $Enums[$name][$val] }
      $o[$name] = $val
    }
    if ($formulas.ContainsKey($id)) { $o[$name + 'Formula'] = $formulas[$id] }
  }
  return $o
}
function ConvertTo-StringKeys($d) { $o = [ordered]@{}; foreach ($e in $d.GetEnumerator()) { $o[[string]$e.Key] = $e.Value }; return $o }
function ConvertTo-JsonLine($o) { return ($o | ConvertTo-Json -Compress -Depth 6) }

$named = @{}; foreach ($t in $CommonIds, $NumberIds, $DateIds) { foreach ($e in $t.GetEnumerator()) { $named[[int]$e.Key] = 1 } }
[void][RptPE]::PEOpenEngine()
$engine = '{0:X}' -f [RptPE]::PEGetVersion(2)
$culture = [Globalization.CultureInfo]::CurrentCulture
$nf = $culture.NumberFormat
$records = New-Object System.Collections.Generic.List[string]
$files = New-Object System.Collections.Generic.List[string]
$missing = @(); $failed = @()
$nFields = 0

foreach ($name in ($Names | Sort-Object -Unique)) {
  $src = Get-ChildItem $ReportDir -Filter "$name.rpt" | Select-Object -First 1
  if (-not $src) { $missing += $name; continue }
  $copy = Join-Path $ScratchDir $src.Name
  Copy-Item $src.FullName $copy -Force
  $j = [RptPE]::PEOpenPrintJob($copy)
  if ($j -le 0) { $failed += $src.BaseName; continue }
  $files.Add($src.BaseName)
  $ns = [RptPE]::PEGetNSections($j)
  for ($i = 0; $i -lt $ns; $i++) {
    $sc = [RptPE]::PEGetSectionCode($j, $i)
    $area = [int][math]::Floor($sc / 1000); $grp = [int]($sc % 25); $sub = [int][math]::Floor(($sc % 1000) / 25)
    $label = $AreaNames[[int]$area] + $(if ($area -eq 3 -or $area -eq 5) { [string]($grp + 1) } else { '' }) + [char][int](97 + $sub)
    $no = [RptPE]::PEGetNObjectsInSection($j, $sc)
    for ($k = 0; $k -lt $no; $k++) {
      $h = [RptPE]::PEGetNthObjectInSection($j, $sc, $k)
      $fi = [RptPE]::FieldInfo($j, $h)
      if (-not $fi) { continue }   # not a field object (text, line, box, picture, subreport ...)
      $raw = @{}; $formulas = @{}
      for ($f = 0; $f -lt 128; $f++) {
        $v = [RptPE]::Fmt($j, $h, $f); if ($null -ne $v) { $raw[$f] = $v }
        $fx = [RptPE]::Formula($j, $h, $f); if ($fx) { $formulas[$f] = $fx.Trim() }
      }
      $oi = [RptPE]::ObjInfo($j, $h)
      $rec = [ordered]@{
        report = $src.BaseName; section = [RptPE]::SecName($j, $sc); area = $label; sectionCode = [int]$sc
        object = [RptPE]::ObjName($j, $h); source = $fi[3]
        fieldType = $(if ($FieldTypes.ContainsKey($fi[0])) { $FieldTypes[$fi[0]] } else { $fi[0] })
        valueType = $(if ($ValueTypes.ContainsKey($fi[1])) { $ValueTypes[$fi[1]] } else { $fi[1] })
        left = $(if ($oi) { $oi[1] } else { $null }); width = $(if ($oi) { $oi[3] } else { $null })
        common = Get-Named $j $h $CommonIds $raw $formulas
      }
      $num = Get-Named $j $h $NumberIds $raw $formulas; if ($num.Count) { $rec.number = $num }
      $dt = Get-Named $j $h $DateIds $raw $formulas; if ($dt.Count) { $rec.date = $dt }
      $other = [ordered]@{}
      foreach ($id in ($raw.Keys | Sort-Object)) { if (-not $named.ContainsKey([int]$id)) { $other[[string]$id] = Get-Value $raw[$id] } }
      foreach ($id in ($formulas.Keys | Sort-Object)) { if (-not $named.ContainsKey([int]$id)) { $other["$id" + 'Formula'] = $formulas[$id] } }
      $rec.raw = $other
      $records.Add((ConvertTo-JsonLine $rec)); $nFields++
    }
  }
  [void][RptPE]::PEClosePrintJob($j)
  Remove-Item $copy -Force -ErrorAction SilentlyContinue
}
[RptPE]::PECloseEngine()

$header = [ordered]@{
  generator = 'docs/tools/rpt_formats.ps1'
  route = "CRPE32.DLL print engine API (Crystal Reports engine version $engine, 32-bit), report files opened from copies"
  netEngineRoute = $netRoute
  reportDir = (Split-Path $ReportDir -Leaf)
  machineNumberFormat = [ordered]@{
    note = 'used only where common.useSystemDefaults is true'
    culture = $culture.Name; decimalPlaces = $nf.NumberDecimalDigits; decimalSeparator = $nf.NumberDecimalSeparator
    groupSeparator = $nf.NumberGroupSeparator; groupSizes = $nf.NumberGroupSizes; negativePattern = $nf.NumberNegativePattern
    negativePatternMeaning = @('(n)', '-n', '- n', 'n-', 'n -')[$nf.NumberNegativePattern]
    currencySymbol = $nf.CurrencySymbol; currencyDecimalDigits = $nf.CurrencyDecimalDigits; shortDatePattern = $culture.DateTimeFormat.ShortDatePattern
  }
  formatIds = [ordered]@{ common = (ConvertTo-StringKeys $CommonIds); number = (ConvertTo-StringKeys $NumberIds); date = (ConvertTo-StringKeys $DateIds) }
  files = $files.Count; fields = $nFields; missing = $missing; failedToOpen = $failed
}
$sb = New-Object System.Text.StringBuilder
$hj = ($header | ConvertTo-Json -Depth 6)
[void]$sb.Append($hj.Substring(0, $hj.LastIndexOf('}')).TrimEnd())
[void]$sb.Append(",`n  `"reports`": " + (ConvertTo-JsonLine @($files)) + ",`n  `"fieldObjects`": [`n")
[void]$sb.Append((($records | ForEach-Object { '    ' + $_ }) -join ",`n"))
[void]$sb.Append("`n  ]`n}`n")
$outDir = Split-Path -Parent ([IO.Path]::GetFullPath($OutFile))
New-Item -ItemType Directory -Force $outDir | Out-Null
[IO.File]::WriteAllText([IO.Path]::GetFullPath($OutFile), $sb.ToString(), (New-Object System.Text.UTF8Encoding($false)))
Write-Output ("files {0}, field objects {1}, missing {2}, failed {3}" -f $files.Count, $nFields, $missing.Count, $failed.Count)
