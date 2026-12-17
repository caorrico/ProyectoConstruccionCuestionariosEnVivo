import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// En desarrollo, el proxy imita al gateway: partidas en M3, administración en M5, cuentas y cuestionarios en A.
const proxy = {
  '/api/v1/games/admin': process.env.M5_URL ?? 'http://localhost:3205',
  '/api/v1/games': { target: process.env.M3_URL ?? 'http://localhost:3202' },
  '/api/v1/quizzes': process.env.A_M2_URL ?? 'http://localhost:3002',
  '/api/v1/auth': process.env.A_M1_URL ?? 'http://localhost:3001',
};
export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [react()],
  build: { target: 'es2020', sourcemap: false },
  server: { host: '0.0.0.0', port: 3200, strictPort: true, proxy },
  preview: { host: '0.0.0.0', port: 3200, strictPort: true, proxy },
});
