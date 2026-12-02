# docs/tools/approve-system-check.ps1
#
# Asks the person at this computer, with a Windows dialog, whether the clinic
# system check may inspect it — and records the answer where the API looks.
#
#   powershell -ExecutionPolicy Bypass -File docs\tools\approve-system-check.ps1
#   powershell -ExecutionPolicy Bypass -File docs\tools\approve-system-check.ps1 -Revoke
#
# Why a script and not a UAC prompt from the browser: a web page cannot raise a
# Windows dialog at all, and the probes need no administrator rights — they are
# read-only. Asking for elevation would be theatre, so this shows a real Windows
# message box instead, and writes `backend\.system-consent.json` with an expiry.
#
# The API enforces the same file, so the approval is not decorative: without it,
# /api/system/* answers 403 and runs nothing.
[CmdletBinding()]
param(
  [switch]$Revoke,
  [int]$Minutes = 10
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms | Out-Null

$repo = Split-Path -Parent (Split-Path -Parent $PSCommandPath)
$file = Join-Path $repo 'backend\.system-consent.json'

if ($Revoke) {
  if (Test-Path $file) {
    Remove-Item $file -Force
    [System.Windows.Forms.MessageBox]::Show(
      'The system check is no longer allowed to inspect this computer.',
      'Clinic system check — permission withdrawn',
      'OK', 'Information') | Out-Null
    Write-Host "Removed $file"
  } else {
    Write-Host 'No approval was on file.'
  }
  exit 0
}

$prompt = @"
The clinic system check is asking to inspect this computer for the next $Minutes minutes.

It will:
  - read table and column names from the clinic database (never patient rows)
  - check which files exist in the project folder, and read the operation
    list in docs\openapi.yaml
  - call the clinic server on 127.0.0.1 to confirm that anonymous requests
    are refused and that failures share one shape
  - read process state: whether the reminder worker is polling, which
    shutdown handlers are installed, and settings already in memory

It will not:
  - change any data
  - send anything off this computer
  - read patient records, passwords, keys or tokens
  - write files other than this approval

Approval expires after $Minutes minutes and can be withdrawn by running this
script with -Revoke.

Allow the system check to run?
"@

$answer = [System.Windows.Forms.MessageBox]::Show(
  $prompt,
  'Clinic system check - permission',
  'YesNo',
  'Warning',
  'Button2'   # default button: No
)

if ($answer -ne 'Yes') {
  Write-Host 'Denied. The check will answer 403 until it is allowed.'
  exit 1
}

$expires = (Get-Date).AddMinutes($Minutes)
$record = [ordered]@{
  approvedBy = $env:USERNAME
  machine    = $env:COMPUTERNAME
  at         = (Get-Date).ToString('o')
  expiresAt  = $expires.ToString('o')
  scopes     = @('schema:read', 'files:read', 'http:probe', 'process:read')
  note       = 'Approved in the Windows dialog'
  minutes    = $Minutes
}

$dir = Split-Path -Parent $file
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
$record | ConvertTo-Json -Depth 4 | Set-Content -Path $file -Encoding UTF8

[System.Windows.Forms.MessageBox]::Show(
  "Allowed until $($expires.ToString('HH:mm')).`n`nThe clinic system check can now run on this computer.",
  'Clinic system check - allowed',
  'OK', 'Information') | Out-Null

Write-Host "Approved by $($record.approvedBy) until $($expires.ToString('HH:mm'))"
Write-Host "Recorded in $file"
