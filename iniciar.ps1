# Cuestionarios en Vivo · arranque local y en la red del aula (Windows / PowerShell).
# Uso:  .\iniciar.ps1            (construye y levanta todo)
#       .\iniciar.ps1 -Detener   (detiene los contenedores sin borrar datos)
param([switch]$Detener, [int]$Puerto = 8080)
$ErrorActionPreference = 'Continue'  # docker escribe el progreso en stderr; se revisa $LASTEXITCODE
Set-Location $PSScriptRoot
if ($Detener) { docker compose down; exit }

# .env en UTF-8 sin BOM (docker compose no reconoce la primera variable si el archivo lleva BOM).
function Guardar { param([Parameter(ValueFromPipeline)]$linea) begin { $l = @() } process { $l += $linea } end { [IO.File]::WriteAllLines((Join-Path $PWD '.env'), [string[]]$l, (New-Object Text.UTF8Encoding $false)) } }
function Aleatorio([int]$n) { -join ((48..57) + (65..90) + (97..122) | Get-Random -Count $n | ForEach-Object { [char]$_ }) }

docker version --format '{{.Server.Version}}' *> $null
if ($LASTEXITCODE -ne 0) { Write-Host 'Docker Desktop no está en ejecución. Ábrelo y vuelve a intentar.' -ForegroundColor Red; exit 1 }

# IP de la red local (Wi-Fi o Ethernet) para que los celulares entren al sistema.
$ip = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
  Select-Object -First 1).IPv4Address.IPAddress
if (-not $ip) { $ip = '127.0.0.1' }
$origen = "http://${ip}:$Puerto"

if (-not (Test-Path .env)) {
  Write-Host 'Creando .env con claves aleatorias...'
  $jwt = docker run --rm node:22-alpine node -e "const {generateKeyPairSync}=require('crypto');process.stdout.write(generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'}).replace(/\n/g,'\\n'))"
  @(
    "POSTGRES_PASSWORD=$(Aleatorio 24)", "m1_PASSWORD=$(Aleatorio 24)", "m2_PASSWORD=$(Aleatorio 24)",
    "m3_PASSWORD=$(Aleatorio 24)", "m4_PASSWORD=$(Aleatorio 24)", "m5_PASSWORD=$(Aleatorio 24)",
    "SERVICE_TOKEN=$(Aleatorio 48)", "B_INTERNAL_TOKEN=$(Aleatorio 48)",
    'SEED_ADMIN_PASSWORD=AdminLocal2026', 'SEED_DOCENTE_PASSWORD=DocenteLocal2026',
    "JWT_PRIVATE_KEY=$jwt", "GATEWAY_PORT=$Puerto", 'GATEWAY_HOST=0.0.0.0',
    "PUBLIC_ORIGIN=$origen", "PUBLIC_JOIN_URL=$origen/jugar"
  ) | Guardar
} else {
  # La IP puede cambiar entre clases: se actualizan solo las direcciones públicas.
  (Get-Content .env) -replace '^PUBLIC_ORIGIN=.*', "PUBLIC_ORIGIN=$origen" -replace '^PUBLIC_JOIN_URL=.*', "PUBLIC_JOIN_URL=$origen/jugar" | Guardar
}

# Regla del firewall para el puerto del gateway (requiere PowerShell como administrador; si no, se avisa).
try {
  if (-not (Get-NetFirewallRule -DisplayName 'Cuestionarios en Vivo' -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName 'Cuestionarios en Vivo' -Direction Inbound -Protocol TCP -LocalPort $Puerto -Action Allow -Profile Private -ErrorAction Stop | Out-Null
  }
} catch { Write-Warning "No se pudo abrir el puerto $Puerto en el firewall. Ejecuta PowerShell como administrador si los celulares no logran entrar." }

docker compose up -d --build
if ($LASTEXITCODE -ne 0) { Write-Host 'No se pudieron levantar los servicios. Revisa: docker compose logs' -ForegroundColor Red; exit 1 }
Write-Host 'Esperando a que los servicios estén listos...'
for ($i = 0; $i -lt 90; $i++) {
  try { if ((Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$Puerto/api/v1/games/config" -TimeoutSec 3).StatusCode -eq 200) { break } } catch {}
  Start-Sleep -Seconds 2
}
Write-Host ''
Write-Host '==============================================================' -ForegroundColor Cyan
Write-Host ' Cuestionarios en Vivo está listo' -ForegroundColor Green
Write-Host "  Docentes y administración:  $origen/cuentas/ingresar"
Write-Host "  Estudiantes (celular):      $origen/jugar"
Write-Host "  Correo local (Mailpit):     http://127.0.0.1:8025"
Write-Host '  Cuentas de demostración:    docente@espe.edu.ec / DocenteLocal2026'
Write-Host '                              admin@espe.edu.ec   / AdminLocal2026'
Write-Host '  Cuestionario de ejemplo:    node scripts/demo.mjs --solo-sembrar'
Write-Host '==============================================================' -ForegroundColor Cyan
