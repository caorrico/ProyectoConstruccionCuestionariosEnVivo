import { defineConfig } from '@playwright/test';

// Recorridos del docente y del administrador en un navegador real contra el servidor de Vite.
// M1 y M2 se simulan con page.route (e2e/simulado.ts), así que no hace falta Docker.
// En Windows usa Edge, que viene con el sistema; en otros, `npx playwright install chromium`.
// PW_CHANNEL (msedge, chrome, chromium) cambia el navegador.
export default defineConfig({
  testDir: 'e2e',
  reporter: process.env.CI ? 'line' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    locale: 'es-EC',
    channel: process.env.PW_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1',
    url: 'http://127.0.0.1:3100/cuentas/ingresar',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
