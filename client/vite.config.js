import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const variables = ['VITE_GOOGLE_MAPS_KEY', 'VITE_GOOGLE_MAPS_DEMO_KEY', 'COURSEWORK_BACKEND_URL'];
const root = fileURLToPath(new URL('../', import.meta.url));
const client = fileURLToPath(new URL('./', import.meta.url));

export default defineConfig(({ mode }) => {
  const settings = { ...loadEnv(mode, root, variables), ...loadEnv(mode, client, variables) };
  const target = settings.COURSEWORK_BACKEND_URL || 'http://127.0.0.1:3001';
  return {
    plugins: [react()],
    envDir: root,
    envPrefix: [],
    define: {
      'import.meta.env.VITE_GOOGLE_MAPS_KEY': JSON.stringify(settings.VITE_GOOGLE_MAPS_KEY || ''),
      'import.meta.env.VITE_GOOGLE_MAPS_DEMO_KEY': JSON.stringify(settings.VITE_GOOGLE_MAPS_DEMO_KEY || ''),
    },
    server: {
      proxy: {
        '/api': { target },
        '/socket.io': { target, ws: true },
      },
    },
  };
});
