import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, process.cwd(), 'COURSEWORK_BACKEND_URL').COURSEWORK_BACKEND_URL
    || 'http://127.0.0.1:3001';
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': { target },
        '/socket.io': { target, ws: true },
      },
    },
  };
});
