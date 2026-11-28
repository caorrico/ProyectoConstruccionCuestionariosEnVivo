FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
COPY test ./test
RUN npm run build
USER node
EXPOSE 3100
CMD ["npx", "vite", "preview", "--host", "0.0.0.0"]
