import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The browser only talks to Vite; these paths are passed on to Django, so login cookies just work.
const backend = { target: 'http://127.0.0.1:8000', changeOrigin: false }

export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', setupFiles: './src/test/setup.js' },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': backend, '/admin': backend, '/static': backend },
  },
})
