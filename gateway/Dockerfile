# Gateway único: compila las dos interfaces (A: cuentas y cuestionarios; B: partidas) y las sirve como
# archivos estáticos con nginx, que además enruta las API hacia cada microservicio.
FROM node:22-alpine AS web-a
WORKDIR /app
COPY equipos/a/web/package*.json ./
RUN npm ci --ignore-scripts
COPY equipos/a/web/ ./
ARG VITE_PARTIDAS_URL=""
RUN npx vite build

FROM node:22-alpine AS web-b
WORKDIR /app
COPY equipos/b/web/package*.json ./
RUN npm ci --ignore-scripts
COPY equipos/b/web/ ./
ENV VITE_BASE_PATH=/b/
RUN npx vite build

FROM nginx:1.27-alpine
COPY gateway/nginx.conf /etc/nginx/nginx.conf
COPY --from=web-a /app/dist /usr/share/nginx/html/a
COPY --from=web-b /app/dist /usr/share/nginx/html/b
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8080/salud >/dev/null || exit 1
