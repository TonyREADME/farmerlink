param(
  [string]$DatabaseUrl = $env:DATABASE_URL,
  [string]$OutputDirectory = "backups"
)

if ([string]::IsNullOrWhiteSpace($DatabaseUrl)) {
  throw 'DATABASE_URL is required.'
}
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupPath = Join-Path $OutputDirectory "shamba-$timestamp.dump"
& pg_dump --format=custom --no-owner --dbname=$DatabaseUrl --file=$backupPath
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL backup failed.' }
Write-Output $backupPath
