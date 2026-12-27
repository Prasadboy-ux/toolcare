<#
.SYNOPSIS
  Local backup and restore verification drill for ToolCare (BACKUP_RECOVERY_PLAN.md).

.DESCRIPTION
  1. Backs up `toolcare_dev` with `pg_dump --format=custom` into `.local/backups/<timestamp>/`.
  2. Copies private certificate storage (if present) and writes SHA-256 manifest.
  3. Restores into a fresh temporary local database `toolcare_restore_verify`.
  4. Verifies row counts, calibration_records count, audit_logs sequence continuity, and cert SHA-256 hashes.
  5. Drops `toolcare_restore_verify` and stops Postgres if this script started it.
#>
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$PgBin = if ($env:PG_BIN) { $env:PG_BIN } else { 'C:\Program Files\PostgreSQL\17\bin' }
$Port = 54329
$SuperUser = 'toolcare_admin'
$PwFile = Join-Path $Root '.local\pg-superuser.pwd'
$LocalDbScript = Join-Path $PSScriptRoot 'local-db.ps1'

if (-not (Test-Path $PwFile)) {
  throw "Local Postgres password file not found: $PwFile"
}
$env:PGPASSWORD = (Get-Content $PwFile -Raw).Trim()

$PgDump = Join-Path $PgBin 'pg_dump.exe'
$PgRestore = Join-Path $PgBin 'pg_restore.exe'
$Psql = Join-Path $PgBin 'psql.exe'
$PgIsReady = Join-Path $PgBin 'pg_isready.exe'

$startedHere = $false
& $PgIsReady -h 127.0.0.1 -p $Port -q
if ($LASTEXITCODE -ne 0) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File $LocalDbScript start
  if ($LASTEXITCODE -ne 0) { throw "Failed to start local Postgres cluster." }
  $startedHere = $true
}

$Timestamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$BackupDir = Join-Path $Root ".local\backups\$Timestamp"
$DumpFile = Join-Path $BackupDir 'toolcare_dev.dump'
$VerifyDb = 'toolcare_restore_verify'
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null

# Read STORAGE_PATH from .env
$StorageRel = './.local/certs'
$EnvFile = Join-Path $Root '.env'
if (Test-Path $EnvFile) {
  foreach ($line in Get-Content $EnvFile) {
    if ($line -match '^STORAGE_PATH=(.+)$') {
      $StorageRel = $Matches[1].Trim()
    }
  }
}
$StorageSrc = if ([System.IO.Path]::IsPathRooted($StorageRel)) { $StorageRel } else { Join-Path $Root $StorageRel }
$StorageDst = Join-Path $BackupDir 'certs'
$ManifestFile = Join-Path $BackupDir 'manifest.sha256'

try {
  Write-Host "1. Dumping toolcare_dev to $DumpFile ..."
  & $PgDump -h 127.0.0.1 -p $Port -U $SuperUser -d toolcare_dev --format=custom --file="$DumpFile"
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed." }

  Write-Host "2. Backing up certificate storage and generating SHA-256 manifest ..."
  $manifestLines = @()
  $dumpHash = (Get-FileHash -Path $DumpFile -Algorithm SHA256).Hash.ToLowerInvariant()
  $manifestLines += "$dumpHash  toolcare_dev.dump"
  $certCount = 0
  if (Test-Path $StorageSrc) {
    Copy-Item -Path $StorageSrc -Destination $StorageDst -Recurse -Force
    Get-ChildItem -Path $StorageDst -File -Recurse | ForEach-Object {
      $rel = $_.FullName.Substring($BackupDir.Length + 1).Replace('\', '/')
      $h = (Get-FileHash -Path $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
      $manifestLines += "$h  $rel"
      $certCount++
    }
  }
  [System.IO.File]::WriteAllLines($ManifestFile, $manifestLines, (New-Object System.Text.UTF8Encoding($false)))

  Write-Host "3. Recreating temporary verification database $VerifyDb ..."
  & $Psql -h 127.0.0.1 -p $Port -U $SuperUser -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $VerifyDb;" -c "CREATE DATABASE $VerifyDb;" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed to create $VerifyDb." }

  Write-Host "4. Restoring dump into $VerifyDb ..."
  & $PgRestore -h 127.0.0.1 -p $Port -U $SuperUser -d $VerifyDb --no-owner "$DumpFile"
  if ($LASTEXITCODE -ne 0) { throw "pg_restore failed." }

  Write-Host "5. Comparing row counts and audit_logs sequence continuity ..."
  $tables = @('users', 'departments', 'locations', 'equipment_categories', 'equipment', 'calibration_records', 'maintenance_records', 'investigations', 'certificates', 'notifications', 'audit_logs', 'iso_compliance_requirements', 'calibration_requests', 'calibration_providers', 'traceability_links', 'uncertainty_budgets', 'nonconformities', 'controlled_documents')
  $allMatch = $true
  foreach ($t in $tables) {
    $srcCount = (& $Psql -h 127.0.0.1 -p $Port -U $SuperUser -d toolcare_dev -t -A -c "SELECT count(*) FROM public.$t;").Trim()
    $dstCount = (& $Psql -h 127.0.0.1 -p $Port -U $SuperUser -d $VerifyDb -t -A -c "SELECT count(*) FROM public.$t;").Trim()
    $match = ($srcCount -eq $dstCount)
    if (-not $match) { $allMatch = $false }
    Write-Host "   - ${t}: source=$srcCount restored=$dstCount match=$match"
  }

  $srcSeq = (& $Psql -h 127.0.0.1 -p $Port -U $SuperUser -d toolcare_dev -t -A -c "SELECT COALESCE(last_value, 0) FROM public.audit_logs_id_seq;").Trim()
  $dstSeq = (& $Psql -h 127.0.0.1 -p $Port -U $SuperUser -d $VerifyDb -t -A -c "SELECT COALESCE(last_value, 0) FROM public.audit_logs_id_seq;").Trim()
  Write-Host "   - audit_logs_id_seq: source=$srcSeq restored=$dstSeq match=$($srcSeq -eq $dstSeq)"
  if ($srcSeq -ne $dstSeq) { $allMatch = $false }

  Write-Host "6. Verifying manifest SHA-256 hashes ..."
  $hashOk = $true
  foreach ($line in Get-Content $ManifestFile) {
    $parts = $line -split '\s{2}', 2
    $expected = $parts[0]
    $filePath = Join-Path $BackupDir ($parts[1].Replace('/', '\'))
    $actual = (Get-FileHash -Path $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($expected -ne $actual) { $hashOk = $false }
  }
  Write-Host "   - manifest files verified: $($manifestLines.Count) (certs: $certCount), all hashes valid: $hashOk"

  if (-not ($allMatch -and $hashOk)) {
    throw "Backup/restore verification FAILED."
  }
  Write-Host "PASS: Backup and restore drill succeeded ($Timestamp)."
}
finally {
  & $Psql -h 127.0.0.1 -p $Port -U $SuperUser -d postgres -c "DROP DATABASE IF EXISTS $VerifyDb;" *> $null
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  if ($startedHere) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File $LocalDbScript stop
  }
}
