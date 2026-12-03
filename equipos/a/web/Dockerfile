FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
# Ninguna dependencia necesita scripts de instalación; se bloquean por seguridad.
RUN npm ci --ignore-scripts
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
COPY test ./test
# Contrato v1: base de /partidas/nueva (B). Vacía = mismo origen, detrás del gateway integrado.
ARG VITE_PARTIDAS_URL=""
RUN npm run build
USER node
EXPOSE 3100
# Vite ya viene fijado en package-lock.json; se ejecuta directo, sin que npx descargue nada.
CMD ["node", "node_modules/vite/bin/vite.js", "preview", "--host", "0.0.0.0"]
