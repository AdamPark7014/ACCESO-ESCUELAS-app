#Requires -Version 5.1
<#
.SYNOPSIS
  Smoke del piloto ACCESO-ESCUELAS: build hct-client, prisma generate, tests;
  opcionalmente health/login/resumen si la API ya escucha en 3001.

.DESCRIPTION
  No arranca API ni web (evita procesos colgados). Postgres Docker se verifica
  y, si no está, se omite con aviso.

.USAGE
  pwsh -File scripts/smoke-piloto.ps1
  npm run smoke

  Variables (desde .env en la raíz o el entorno):
    DB_PORT              Puerto host de Postgres (default 55432)
    API_PORT             Puerto API (default 3001)
    SEED_ADMIN_EMAIL     Email login smoke (default admin@acceso-escuelas.mx)
    SEED_ADMIN_PASSWORD  Password login (default CambiaEstaPassword.2026)

.EXIT
  0 = OK; distinto de 0 = fallo en build, generate, tests o checks HTTP opcionales.
#>

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Write-Step([string]$Msg) {
  Write-Host ""
  Write-Host "==> $Msg" -ForegroundColor Cyan
}

function Write-Ok([string]$Msg) {
  Write-Host "OK  $Msg" -ForegroundColor Green
}

function Write-Skip([string]$Msg) {
  Write-Host "SKIP $Msg" -ForegroundColor Yellow
}

function Write-Fail([string]$Msg) {
  Write-Host "FAIL $Msg" -ForegroundColor Red
}

function Import-DotEnv([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return }
  Get-Content -LiteralPath $Path -Encoding UTF8 | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith('#')) { return }
    $eq = $line.IndexOf('=')
    if ($eq -lt 1) { return }
    $key = $line.Substring(0, $eq).Trim()
    $val = $line.Substring($eq + 1).Trim()
    if (
      ($val.StartsWith('"') -and $val.EndsWith('"')) -or
      ($val.StartsWith("'") -and $val.EndsWith("'"))
    ) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    if (-not [string]::IsNullOrWhiteSpace($key) -and -not (Test-Path "Env:$key")) {
      Set-Item -Path "Env:$key" -Value $val
    }
  }
}

function Test-TcpPort([string]$HostName, [int]$Port, [int]$TimeoutMs = 800) {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $iar = $client.BeginConnect($HostName, $Port, $null, $null)
    $ok = $iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)
    if (-not $ok) {
      $client.Close()
      return $false
    }
    $client.EndConnect($iar)
    $client.Close()
    return $true
  } catch {
    return $false
  }
}

function Invoke-JsonRequest {
  param(
    [Parameter(Mandatory)][string]$Method,
    [Parameter(Mandatory)][string]$Uri,
    [hashtable]$Headers = @{},
    [string]$Body = $null
  )
  $params = @{
    Method      = $Method
    Uri         = $Uri
    Headers     = $Headers
    ErrorAction = 'Stop'
  }
  if ($null -ne $Body) {
    $params.ContentType = 'application/json; charset=utf-8'
    $params.Body = $Body
  }
  return Invoke-RestMethod @params
}

Import-DotEnv (Join-Path $Root '.env')

$DbPort = if ($env:DB_PORT) { [int]$env:DB_PORT } else { 55432 }
$ApiPort = if ($env:API_PORT) { [int]$env:API_PORT } else { 3001 }
$AdminEmail = if ($env:SEED_ADMIN_EMAIL) { $env:SEED_ADMIN_EMAIL } else { 'admin@acceso-escuelas.mx' }
$AdminPassword = if ($env:SEED_ADMIN_PASSWORD) { $env:SEED_ADMIN_PASSWORD } else { 'CambiaEstaPassword.2026' }

$failed = $false

# ── 1. Postgres Docker (opcional) ───────────────────────────────────────────
Write-Step "Postgres en 127.0.0.1:$DbPort"
if (Test-TcpPort -HostName '127.0.0.1' -Port $DbPort) {
  Write-Ok "Puerto $DbPort abierto (Postgres reachable)"
} else {
  Write-Skip "Postgres no responde en $DbPort — continuo sin DB (build/tests no la exigen)"
}

# ── 2. Build hct-client ─────────────────────────────────────────────────────
Write-Step "npm run build --workspace=packages/hct-client"
try {
  npm run build --workspace=packages/hct-client
  if ($LASTEXITCODE -ne 0) { throw "exit $LASTEXITCODE" }
  Write-Ok "hct-client build"
} catch {
  Write-Fail "hct-client build: $_"
  $failed = $true
}

# ── 3. Prisma generate ──────────────────────────────────────────────────────
if (-not $failed) {
  Write-Step "npm run prisma:generate"
  $genOut = npm run prisma:generate 2>&1 | Out-String
  Write-Host $genOut
  if ($LASTEXITCODE -eq 0) {
    Write-Ok "prisma generate"
  } else {
    $engine = Join-Path $Root 'node_modules\.prisma\client\query_engine-windows.dll.node'
    # En Windows el nest --watch suele bloquear el rename del engine (EPERM).
    if ((Test-Path -LiteralPath $engine) -and ($genOut -match 'EPERM|operation not permitted')) {
      Write-Skip "prisma generate EPERM (API/watch tiene el engine abierto) — continuo con client existente"
    } else {
      Write-Fail "prisma generate: exit $LASTEXITCODE"
      $failed = $true
    }
  }
}

# ── 4. Tests ────────────────────────────────────────────────────────────────
if (-not $failed) {
  Write-Step "npm test"
  try {
    npm test
    if ($LASTEXITCODE -ne 0) { throw "exit $LASTEXITCODE" }
    Write-Ok "npm test"
  } catch {
    Write-Fail "npm test: $_"
    $failed = $true
  }
}

# ── 5. API viva (opcional; no arranca servidor) ─────────────────────────────
if (-not $failed) {
  Write-Step "API opcional en 127.0.0.1:$ApiPort"
  if (-not (Test-TcpPort -HostName '127.0.0.1' -Port $ApiPort)) {
    Write-Skip "Nada escucha en $ApiPort — omite health/login/resumen"
  } else {
    $base = "http://127.0.0.1:$ApiPort/api"
    try {
      $health = Invoke-JsonRequest -Method GET -Uri "$base/health"
      if (-not $health.ok) { throw "health.ok != true: $($health | ConvertTo-Json -Compress)" }
      Write-Ok "GET /api/health"

      $loginBody = (@{ email = $AdminEmail; password = $AdminPassword } | ConvertTo-Json -Compress)
      $login = Invoke-JsonRequest -Method POST -Uri "$base/auth/login" -Body $loginBody
      if (-not $login.accessToken) { throw "login sin accessToken" }
      if (-not $login.usuario.tenantId) { throw "login sin usuario.tenantId" }
      Write-Ok "POST /api/auth/login ($AdminEmail)"

      $tenantId = [string]$login.usuario.tenantId
      $headers = @{ Authorization = "Bearer $($login.accessToken)" }
      $resumen = Invoke-JsonRequest -Method GET -Uri "$base/tenants/$tenantId/resumen" -Headers $headers
      if ($null -eq $resumen) { throw "resumen vacío" }
      Write-Ok "GET /api/tenants/:tenantId/resumen"
    } catch {
      Write-Fail "checks HTTP API: $_"
      $failed = $true
    }
  }
}

Write-Host ""
if ($failed) {
  Write-Fail "smoke-piloto FALLÓ"
  exit 1
}

Write-Ok "smoke-piloto OK"
exit 0
