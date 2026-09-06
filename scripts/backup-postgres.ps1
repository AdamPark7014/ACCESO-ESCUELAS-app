# Respaldo de Postgres del contenedor acceso-escuelas-db.
# Uso: pwsh -File scripts/backup-postgres.ps1 [-Destino C:\backups]
param(
  [string]$Destino = "",
  [string]$Contenedor = "acceso-escuelas-db",
  [string]$Usuario = "hik",
  [string]$Base = "acceso-escuelas",
  [int]$RetenerDias = 14
)

$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot
if (-not $Destino) { $Destino = Join-Path $raiz "backups" }
New-Item -ItemType Directory -Force -Path $Destino | Out-Null

$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmss")
$sql = Join-Path $Destino "acceso-escuelas-$stamp.sql"
$gz = "$sql.gz"

docker exec $Contenedor pg_dump -U $Usuario -d $Base --no-owner --no-acl | Set-Content -Path $sql -Encoding utf8
# Compresión simple: si no hay gzip, deja el .sql
if (Get-Command gzip -ErrorAction SilentlyContinue) {
  gzip -f $sql
  Write-Host "Respaldo: $gz"
} else {
  Write-Host "Respaldo: $sql (instala gzip para comprimir)"
}

Get-ChildItem $Destino -Filter "acceso-escuelas-*" |
  Where-Object { $_.LastWriteTimeUtc -lt (Get-Date).ToUniversalTime().AddDays(-$RetenerDias) } |
  Remove-Item -Force -ErrorAction SilentlyContinue

Write-Host "Restore (ensayo): ver scripts/RESTORE-POSTGRES.md"
Write-Host "  Get-Content $sql -Raw | docker exec -i $Contenedor psql -U $Usuario -d $Base"
