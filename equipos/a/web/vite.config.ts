import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// La interfaz vive en /cuentas y /cuestionarios; las API se reenvían a M1 y M2
// para que las cookies de sesión queden en el mismo origen (contrato v1).
const m1 = process.env.M1_URL ?? 'http://localhost:3001';
const m2 = process.env.M2_URL ?? 'http://localhost:3002';
const proxy = {
  '/api/v1/auth': m1,
  '/api/v1/accounts': m1,
  '/api/v1/quizzes': m2,
  '/api/v1/games': process.env.M3_URL ?? 'http://localhost:3202',
};

export default defineConfig({
  plugins: [react()],
  server: { port: 3100, strictPort: true, proxy },
  preview: { port: 3100, strictPort: true, proxy },
});
