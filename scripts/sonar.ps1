# Análisis estático con SonarQube Community en local (Docker). Guarda los resultados en evidencias/.
# Uso: .\scripts\sonar.ps1   (la primera vez descarga las imágenes de SonarQube y del escáner)
param([string]$Clave = 'SonarLocal2026!x', [int]$Puerto = 9000)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
New-Item -ItemType Directory -Force evidencias | Out-Null
$url = "http://127.0.0.1:$Puerto"

if (-not (docker ps -a --format '{{.Names}}' | Select-String -SimpleMatch 'cuestionarios-sonar')) {
  docker run -d --name cuestionarios-sonar -p "127.0.0.1:${Puerto}:9000" -e SONAR_ES_BOOTSTRAP_CHECKS_DISABLE=true sonarqube:community | Out-Null
} else { docker start cuestionarios-sonar | Out-Null }
Write-Host 'Esperando a SonarQube...'
for ($i = 0; $i -lt 120; $i++) {
  try { if ((Invoke-RestMethod "$url/api/system/status").status -eq 'UP') { break } } catch {}
  Start-Sleep 5
}
function Auth($u, $p) { @{ Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${u}:$p")) } }
# Primera vez: se reemplaza la contraseña por defecto del administrador local.
try { Invoke-RestMethod -Method Post "$url/api/users/change_password" -Headers (Auth 'admin' 'admin') -Body @{ login = 'admin'; previousPassword = 'admin'; password = $Clave } | Out-Null } catch {}
$h = Auth 'admin' $Clave
try { Invoke-RestMethod -Method Post "$url/api/projects/create" -Headers $h -Body @{ project = 'cuestionarios-en-vivo'; name = 'Cuestionarios en Vivo' } | Out-Null } catch {}
try { Invoke-RestMethod -Method Post "$url/api/user_tokens/revoke" -Headers $h -Body @{ name = 'escaner-local' } | Out-Null } catch {}
$token = (Invoke-RestMethod -Method Post "$url/api/user_tokens/generate" -Headers $h -Body @{ name = 'escaner-local' }).token

# Reporte de ESLint para importarlo en SonarQube (si existe node_modules en la raíz).
if (Test-Path node_modules) { npx eslint . -f json -o evidencias/eslint.json; npx eslint . | Tee-Object evidencias/eslint.txt }

# El escáner lee SONAR_HOST_URL y SONAR_TOKEN; host.docker.internal llega al SonarQube publicado en este equipo.
docker run --rm -e SONAR_HOST_URL="http://host.docker.internal:$Puerto" -e SONAR_TOKEN=$token -v "${PWD}:/usr/src" sonarsource/sonar-scanner-cli
Start-Sleep 5
for ($i = 0; $i -lt 60; $i++) {
  $tareas = Invoke-RestMethod "$url/api/ce/component?component=cuestionarios-en-vivo" -Headers $h
  if (-not $tareas.queue -and $tareas.current.status -in 'SUCCESS', 'FAILED') { break }
  Start-Sleep 5
}
$metricas = 'bugs,vulnerabilities,security_hotspots,code_smells,duplicated_lines_density,ncloc,coverage,sqale_rating,reliability_rating,security_rating,sqale_index,files,functions,complexity'
Invoke-RestMethod "$url/api/measures/component?component=cuestionarios-en-vivo&metricKeys=$metricas" -Headers $h | ConvertTo-Json -Depth 8 | Set-Content evidencias/sonar-medidas.json
Invoke-RestMethod "$url/api/qualitygates/project_status?projectKey=cuestionarios-en-vivo" -Headers $h | ConvertTo-Json -Depth 8 | Set-Content evidencias/sonar-quality-gate.json
Invoke-RestMethod "$url/api/issues/search?componentKeys=cuestionarios-en-vivo&ps=500&resolved=false" -Headers $h | ConvertTo-Json -Depth 10 | Set-Content evidencias/sonar-incidencias.json
Write-Host "Listo. Panel: $url/dashboard?id=cuestionarios-en-vivo (usuario admin / $Clave)"
