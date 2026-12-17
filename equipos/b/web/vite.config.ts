import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const proxy={'/api/v1/games':process.env.M3_URL ?? 'http://localhost:3202','/api/v1/quizzes':process.env.A_WEB_API_URL ?? 'http://localhost:3100'};
export default defineConfig({ base:process.env.VITE_BASE_PATH ?? '/',plugins:[react()], server:{host:'0.0.0.0',port:3200,strictPort:true,proxy}, preview:{host:'0.0.0.0',port:3200,strictPort:true,proxy} });
