# Amka EduLink — Automated PostgreSQL Backup Script (Windows PowerShell)
# Usage: .\scripts\backup-db.ps1
# Requires pg_dump on PATH and DATABASE_URL set in .env or environment.

param(
  [string]$BackupDir = "backups",
  [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"

if (-not $env:DATABASE_URL -and (Test-Path ".env")) {
  Get-Content ".env" | ForEach-Object {
    if ($_ -match '^DATABASE_URL="?(.*?)"?$') {
      $env:DATABASE_URL = $Matches[1]
    }
  }
}

if (-not $env:DATABASE_URL) {
  Write-Error "DATABASE_URL is not set."
  exit 1
}

if (-not (Test-Path $BackupDir)) {
  New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $BackupDir "amka-edulink-$timestamp.sql"

Write-Host "Running pg_dump to $outFile ..."
pg_dump "$($env:DATABASE_URL)" --no-owner --no-acl --file="$outFile"

if ($LASTEXITCODE -ne 0) {
  Write-Error "pg_dump failed with exit code $LASTEXITCODE"
  exit $LASTEXITCODE
}

# Compress and delete raw .sql
$zipFile = "$outFile.zip"
Compress-Archive -Path $outFile -DestinationPath $zipFile -Force
Remove-Item $outFile -Force

# Prune old backups
Get-ChildItem -Path $BackupDir -Filter "amka-edulink-*.zip" |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$RetentionDays) } |
  Remove-Item -Force

Write-Host "Backup complete: $zipFile (retention: $RetentionDays days)"
