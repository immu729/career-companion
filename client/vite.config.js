import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const clientRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  const config = loadEnv(mode, clientRoot, 'API_PROXY_');
  return {
    plugins: [react()],
    server: {
      proxy: { '/api': { target: config.API_PROXY_TARGET || 'http://127.0.0.1:5050', changeOrigin: false } },
    },
  };
});
