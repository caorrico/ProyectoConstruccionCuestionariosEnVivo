# Ejecuta todas las pruebas automatizadas en contenedores (no requiere Node ni PostgreSQL instalados)
# y guarda los resultados y la cobertura en evidencias/. Uso: .\scripts\pruebas.ps1
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)
New-Item -ItemType Directory -Force evidencias, evidencias/cobertura | Out-Null
$src = (Get-Location).Path
$red = 'cuestionarios-pruebas'
docker network create $red 2>$null | Out-Null
docker rm -f cuestionarios-pruebas-db 2>$null | Out-Null
docker run -d --name cuestionarios-pruebas-db --network $red -e POSTGRES_PASSWORD=postgres postgres:16-alpine | Out-Null

Write-Host '== Equipo A · M1 y M2 (unitarias, contrato e importación) =='
docker run --rm -v "${src}:/src:ro" -v "${src}\evidencias:/out" node:22-alpine sh -c "cp -r /src/equipos /w && cd /w/a/api && npm ci --no-audit --no-fund >/dev/null && npm run build >/dev/null && node --test --experimental-test-coverage --test-reporter=spec --test-reporter=lcov --test-reporter-destination=stdout --test-reporter-destination=/out/cobertura/a-api.lcov test/*.test.js" *> evidencias/pruebas-a-api.txt
Get-Content evidencias/pruebas-a-api.txt | Select-String -Pattern '^ℹ (tests|pass|fail)' | ForEach-Object { $_.Line }

Write-Host '== Equipo A · interfaz (componentes y accesibilidad) =='
docker run --rm -v "${src}:/src:ro" node:22-alpine sh -c "cp -r /src/equipos /w && cd /w/a/web && npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npx tsc -p tsconfig.json && echo 'Tipos OK' && npm test" *> evidencias/pruebas-a-web.txt
Get-Content evidencias/pruebas-a-web.txt | Select-String -Pattern '^ℹ (tests|pass|fail)|Tipos OK' | ForEach-Object { $_.Line }

Write-Host '== Equipo B · interfaz (tipos y compilación) =='
docker run --rm -v "${src}:/src:ro" node:22-alpine sh -c "cp -r /src/equipos /w && cd /w/b/web && npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm run build" *> evidencias/pruebas-b-web.txt
Get-Content evidencias/pruebas-b-web.txt -Tail 4

Write-Host '== Equipo B · M3, M4 y M5 (unitarias e integración con PostgreSQL) =='
Start-Sleep 3
$script = @'
set -e
cp -r /src/equipos /w && cd /w/b
npm ci --no-audit --no-fund >/dev/null && npm run build >/dev/null
for db in m3 m4 m5; do psql_url="postgres://postgres:postgres@cuestionarios-pruebas-db:5432/postgres"; node -e "const {Client}=require('pg');const c=new Client('$psql_url');c.connect().then(()=>c.query('DROP DATABASE IF EXISTS $db')).then(()=>c.query('CREATE DATABASE $db')).then(()=>c.end())"; done
U=postgres://postgres:postgres@cuestionarios-pruebas-db:5432
for s in m3 m4 m5; do SERVICE_NAME=$s DATABASE_URL=$U/$s node dist/migrate.js; done
node --test --experimental-test-coverage --test-reporter=spec --test-reporter=lcov --test-reporter-destination=stdout --test-reporter-destination=/out/cobertura/b.lcov test/*.test.js
TEST_DATABASE_URL=$U/m3 TEST_M3_URL=$U/m3 TEST_M4_URL=$U/m4 TEST_M5_URL=$U/m5 SIMULATOR_TEST_ISSUER=http://simulator-a:3000 node --test --test-concurrency=1 --test-reporter=spec $(ls test/*.integration.js | grep -v identity-real)
'@
[IO.File]::WriteAllText((Join-Path $src 'evidencias\tmp-b.sh'), ($script -replace "`r", ''))
docker run --rm --network $red -v "${src}:/src:ro" -v "${src}\evidencias:/out" node:22-alpine sh /out/tmp-b.sh *> evidencias/pruebas-b.txt
Remove-Item evidencias/tmp-b.sh
Get-Content evidencias/pruebas-b.txt | Select-String -Pattern '^ℹ (tests|pass|fail)|^not ok' | ForEach-Object { $_.Line }
docker rm -f cuestionarios-pruebas-db | Out-Null
docker network rm $red | Out-Null

Write-Host '== ESLint =='
if (-not (Test-Path node_modules)) { npm install --no-audit --no-fund | Out-Null }
npx eslint . -f json -o evidencias/eslint.json
npx eslint . *> evidencias/eslint.txt
Get-Content evidencias/eslint.txt -Tail 5

# PowerShell 5 guarda la salida redirigida en UTF-16 y decora el primer mensaje de stderr: se normaliza a UTF-8.
$utf8 = New-Object Text.UTF8Encoding $false
foreach ($f in Get-ChildItem evidencias -Filter *.txt) {
  $lineas = Get-Content $f.FullName | Where-Object { $_ -notmatch 'NativeCommandError|CategoryInfo|^\s*\+ |^En l.nea:|^At line:|^docker :|^node\.exe :' }
  [IO.File]::WriteAllLines($f.FullName, [string[]]$lineas, $utf8)
}

