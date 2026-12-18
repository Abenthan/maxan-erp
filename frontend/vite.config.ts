import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const erpApi = env.VITE_API_PROXY || 'http://localhost:3000'
  const authSso = env.VITE_AUTH_SSO_PROXY || 'http://127.0.0.1:3006'
  // En Docker Desktop sobre Windows los cambios del host no llegan como eventos
  // al contenedor: docker-compose.dev.yml activa el sondeo con VITE_WATCH_POLLING.
  const watchPolling = env.VITE_WATCH_POLLING === 'true'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
      watch: watchPolling ? { usePolling: true, interval: 300 } : undefined,
      proxy: {
        '/api': {
          target: erpApi,
          changeOrigin: true,
        },
        '/auth-sso': {
          target: authSso,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/auth-sso/, ''),
        },
      },
    },
  }
})
