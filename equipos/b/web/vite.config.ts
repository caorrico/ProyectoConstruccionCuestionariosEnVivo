import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins:[react()], server:{host:'0.0.0.0',port:3200,strictPort:true,proxy:{'/api/v1/games':process.env.M3_URL ?? 'http://localhost:3202'}}, preview:{host:'0.0.0.0',port:3200,strictPort:true,proxy:{'/api/v1/games':process.env.M3_URL ?? 'http://localhost:3202'}} });
