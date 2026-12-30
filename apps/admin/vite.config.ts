import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { deskContract } from './desk-contract-plugin.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // 开发时 /api 转发给本地后端，浏览器看到的是同源请求，和生产环境的 Nginx 转发一致
  const api = env.API_PROXY_TARGET || 'http://localhost:3000';
  const proxy = { '/api': api, '/.well-known/oauth-': api };
  return {
    plugins: [react(), deskContract()],
    server: { port: 3002, strictPort: true, proxy },
    preview: { port: 3002, strictPort: true, proxy },
  };
});
