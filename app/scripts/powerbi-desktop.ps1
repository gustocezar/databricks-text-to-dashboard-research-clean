# Lists the models open in Power BI Desktop and runs read-only DAX queries against them, without touching the screen.
# Uses the local Analysis Services instance that Power BI Desktop starts on 127.0.0.1. Nothing leaves this computer.
# Keep this file ASCII-only: Windows PowerShell 5.1 reads files without BOM as ANSI.
param(
  [Parameter(Mandatory = $true)][ValidateSet('list', 'query')][string]$Mode,
  [Parameter(Mandatory = $true)][string]$Output,
  [int]$Port = 0,
  [string]$Plan = '',
  [string]$Adomd = '',
  [int]$MaxRows = 50000
)
$ErrorActionPreference = 'Stop'
$invariant = [Globalization.CultureInfo]::InvariantCulture

function ConvertTo-JsonText($value) {
  if ($null -eq $value -or $value -is [DBNull]) { return 'null' }
  if ($value -is [bool]) { if ($value) { return 'true' } else { return 'false' } }
  if ($value -is [datetime]) { return '"' + $value.ToString('yyyy-MM-ddTHH:mm:ss', $invariant) + '"' }
  if ($value -is [double] -or $value -is [single]) {
    if ([double]::IsNaN($value) -or [double]::IsInfinity($value)) { return '"' + $value.ToString($invariant) + '"' }
    return $value.ToString('R', $invariant)
  }
  if ($value -is [int] -or $value -is [long] -or $value -is [decimal] -or $value -is [int16] -or $value -is [byte] -or $value -is [uint32] -or $value -is [uint64]) { return $value.ToString($invariant) }
  $builder = New-Object Text.StringBuilder
  [void]$builder.Append('"')
  foreach ($character in ([string]$value).ToCharArray()) {
    $code = [int]$character
    if ($character -eq '"' -or $character -eq '\') { [void]$builder.Append('\').Append($character) }
    elseif ($code -lt 32 -or $code -gt 126) { [void]$builder.Append('\u').Append($code.ToString('x4', $invariant)) }
    else { [void]$builder.Append($character) }
  }
  [void]$builder.Append('"')
  return $builder.ToString()
}

function Get-DesktopModel {
  foreach ($engine in @(Get-CimInstance Win32_Process -Filter "Name = 'msmdsrv.exe'")) {
    if ($engine.CommandLine -notmatch '-s\s+"([^"]+)"') { continue }
    $portFile = Join-Path $Matches[1] 'msmdsrv.port.txt'
    if (-not (Test-Path -LiteralPath $portFile)) { continue }
    $portText = [IO.File]::ReadAllText($portFile, [Text.Encoding]::Unicode).Trim()
    $desktop = Get-Process -Id $engine.ParentProcessId -ErrorAction SilentlyContinue
    if (-not $desktop -or $desktop.ProcessName -notlike 'PBIDesktop*') { continue }
    New-Object PSObject -Property @{ Port = [int]$portText; Title = [string]$desktop.MainWindowTitle; Folder = [string](Split-Path $desktop.Path) }
  }
}

function Import-Adomd($folders) {
  $candidates = @()
  if ($Adomd) { $candidates += $Adomd }
  foreach ($folder in $folders) {
    $candidates += Join-Path $folder 'Microsoft.PowerBI.AdomdClient.dll'
    $candidates += Join-Path $folder 'Microsoft.AnalysisServices.AdomdClient.dll'
  }
  $gac = Join-Path $env:windir 'Microsoft.NET\assembly\GAC_MSIL\Microsoft.AnalysisServices.AdomdClient'
  if (Test-Path -LiteralPath $gac) { $candidates += @(Get-ChildItem -LiteralPath $gac -Recurse -Filter '*.dll' | ForEach-Object { $_.FullName }) }
  $failures = @()
  foreach ($candidate in $candidates) {
    if (-not (Test-Path -LiteralPath $candidate)) { continue }
    try {
      $assembly = [Reflection.Assembly]::LoadFrom($candidate)
      $type = $assembly.GetType('Microsoft.AnalysisServices.AdomdClient.AdomdConnection', $false)
      if ($type) { return $type }
    } catch { $failures += "${candidate}: $($_.Exception.Message)" }
  }
  throw "ADOMD_NOT_FOUND $($failures -join ' | ')"
}

$models = @(Get-DesktopModel)
if ($Mode -eq 'list') {
  $items = $models | ForEach-Object { '{"port":' + $_.Port + ',"title":' + (ConvertTo-JsonText $_.Title) + '}' }
  [IO.File]::WriteAllText($Output, '[' + (@($items) -join ',') + ']')
  exit 0
}

# Only a port that belongs to an open Power BI Desktop is accepted.
if (-not ($models | Where-Object { $_.Port -eq $Port })) { throw 'PORT_NOT_FOUND' }
$connectionType = Import-Adomd @($models | ForEach-Object { $_.Folder } | Select-Object -Unique)
$queries = [IO.File]::ReadAllText($Plan, [Text.Encoding]::UTF8) | ConvertFrom-Json
$connection = [Activator]::CreateInstance($connectionType, @("Data Source=localhost:$Port;Application Name=databricks-text-to-dashboard"))
$connection.Open()
try {
  $results = New-Object Collections.Generic.List[string]
  foreach ($query in $queries) {
    $head = '{"id":' + (ConvertTo-JsonText $query.id)
    try {
      if ($query.dax -notmatch '^\s*(DEFINE\s+MEASURE\s[\s\S]*?\s)?EVALUATE\s') { throw 'Only EVALUATE queries are allowed.' }
      $command = $connection.CreateCommand()
      $command.CommandText = $query.dax
      $command.CommandTimeout = 300
      $reader = $command.ExecuteReader()
      try {
        $rows = New-Object Collections.Generic.List[string]
        $truncated = $false
        $fieldCount = $reader.FieldCount
        while ($reader.Read()) {
          if ($rows.Count -ge $MaxRows) { $truncated = $true; break }
          $cells = for ($index = 0; $index -lt $fieldCount; $index++) { ConvertTo-JsonText $reader.GetValue($index) }
          $rows.Add('[' + (@($cells) -join ',') + ']')
        }
      } finally { $reader.Close() }
      $results.Add($head + ',"columns":' + $fieldCount + ',"rows":[' + ($rows -join ',') + '],"truncated":' + (ConvertTo-JsonText $truncated) + '}')
    } catch {
      $results.Add($head + ',"columns":0,"rows":[],"error":' + (ConvertTo-JsonText $_.Exception.GetBaseException().Message) + '}')
    }
  }
  [IO.File]::WriteAllText($Output, '[' + ($results -join ',') + ']')
} finally { $connection.Close() }
