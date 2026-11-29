import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Built into the FastAPI app, which serves it at /dashboard.
export default defineConfig({
  base: '/dashboard/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: {
    outDir: path.resolve(__dirname, '../app/static/dashboard'),
    emptyOutDir: true,
  },
  server: {
    proxy: { '/dashboard/api': 'http://127.0.0.1:8765' },
  },
})
