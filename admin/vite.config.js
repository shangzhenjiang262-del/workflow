import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    host: true,
    port: 9090,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3765',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyRes', (proxyRes) => {
            proxyRes.headers['cache-control'] = 'no-store, no-cache, must-revalidate'
            proxyRes.headers.pragma = 'no-cache'
            proxyRes.headers.expires = '0'
          })
        },
      },
    },
  },
  preview: {
    host: true,
    port: 9090,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
})
