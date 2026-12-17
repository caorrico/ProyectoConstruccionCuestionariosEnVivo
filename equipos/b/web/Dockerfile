FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
ARG VITE_CUENTAS_URL=/cuentas/ingresar
ARG VITE_BASE_PATH=/
RUN npm run build && mkdir -p node_modules/.vite-temp && chown node:node node_modules/.vite-temp
USER node
EXPOSE 3200
CMD ["node", "node_modules/vite/bin/vite.js", "preview", "--host", "0.0.0.0"]
