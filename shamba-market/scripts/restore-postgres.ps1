param(
  [Parameter(Mandatory=$true)][string]$BackupFile,
  [Parameter(Mandatory=$true)][string]$DatabaseUrl
)

if (-not (Test-Path $BackupFile)) { throw 'Backup file not found.' }
& pg_restore --clean --if-exists --no-owner --dbname=$DatabaseUrl $BackupFile
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL restore failed.' }
Write-Output 'Restore completed.'
