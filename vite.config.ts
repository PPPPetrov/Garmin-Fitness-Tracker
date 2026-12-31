import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * Ports come from the environment so a second checkout can run alongside the first.
 * WEB_PORT serves the interface; API_PORT is where src/server.ts listens.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiPort = Number(env.API_PORT ?? 8787);

  return {
    plugins: [react()],
    server: {
      port: Number(env.WEB_PORT ?? 5273),
      strictPort: true,
      proxy: {
        '/api': {
          // Not "localhost": that can resolve to ::1, and the API listens on IPv4 loopback only.
          target: `http://127.0.0.1:${apiPort}`,
          // The API refuses a name that is not this computer's, so it has to see the browser's.
          // A target given as a plain string would put its own name in place of it.
          changeOrigin: false,
        },
      },
    },
    build: {
      outDir: 'dist',
    },
  };
});
