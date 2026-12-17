import { defineConfig } from '@playwright/test';
export default defineConfig({testDir:'./e2e',use:{baseURL:'http://127.0.0.1:3299',viewport:{width:360,height:800},launchOptions:process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {}},webServer:{command:'npx vite --host 127.0.0.1 --port 3299 --strictPort',url:'http://127.0.0.1:3299',reuseExistingServer:false}});
