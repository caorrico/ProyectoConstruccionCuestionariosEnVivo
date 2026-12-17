#!/usr/bin/env sh
# Cuestionarios en Vivo · arranque local y en la red del aula (Linux / macOS).
# Uso: ./iniciar.sh [puerto]   ·   ./iniciar.sh detener
set -eu
cd "$(dirname "$0")"
if [ "${1:-}" = "detener" ]; then docker compose down; exit 0; fi
PUERTO="${1:-8080}"
aleatorio() { LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c "$1"; }
IP="$( (ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}') || true)"
[ -z "$IP" ] && IP="$(ipconfig getifaddr en0 2>/dev/null || true)"
[ -z "$IP" ] && IP=127.0.0.1
ORIGEN="http://$IP:$PUERTO"
if [ ! -f .env ]; then
  echo "Creando .env con claves aleatorias..."
  JWT="$(docker run --rm node:22-alpine node -e "const {generateKeyPairSync}=require('crypto');process.stdout.write(generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'}).replace(/\n/g,'\\\\n'))")"
  cat > .env <<ENV
POSTGRES_PASSWORD=$(aleatorio 24)
m1_PASSWORD=$(aleatorio 24)
m2_PASSWORD=$(aleatorio 24)
m3_PASSWORD=$(aleatorio 24)
m4_PASSWORD=$(aleatorio 24)
m5_PASSWORD=$(aleatorio 24)
SERVICE_TOKEN=$(aleatorio 48)
B_INTERNAL_TOKEN=$(aleatorio 48)
SEED_ADMIN_PASSWORD=AdminLocal2026
SEED_DOCENTE_PASSWORD=DocenteLocal2026
JWT_PRIVATE_KEY=$JWT
GATEWAY_PORT=$PUERTO
GATEWAY_HOST=0.0.0.0
PUBLIC_ORIGIN=$ORIGEN
PUBLIC_JOIN_URL=$ORIGEN/jugar
ENV
else
  sed -i.bak -e "s#^PUBLIC_ORIGIN=.*#PUBLIC_ORIGIN=$ORIGEN#" -e "s#^PUBLIC_JOIN_URL=.*#PUBLIC_JOIN_URL=$ORIGEN/jugar#" .env && rm -f .env.bak
fi
docker compose up -d --build
echo "Esperando a que los servicios estén listos..."
i=0; until curl -fsS "http://127.0.0.1:$PUERTO/api/v1/games/config" >/dev/null 2>&1 || [ $i -ge 90 ]; do i=$((i+1)); sleep 2; done
cat <<MSG

==============================================================
 Cuestionarios en Vivo está listo
  Docentes y administración:  $ORIGEN/cuentas/ingresar
  Estudiantes (celular):      $ORIGEN/jugar
  Correo local (Mailpit):     http://127.0.0.1:8125
  Cuentas de demostración:    docente@espe.edu.ec / DocenteLocal2026
                              admin@espe.edu.ec   / AdminLocal2026
  Cuestionario de ejemplo:    node scripts/demo.mjs --solo-sembrar
==============================================================
MSG
