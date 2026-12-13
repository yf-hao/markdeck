import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    middlewareMode: false,
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  test: {
    css: {
      include: /src\/renderer\/slideContent\.css(?:\?.*)?$/,
    },
  },
})
