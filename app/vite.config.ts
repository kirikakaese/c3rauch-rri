import { defineConfig } from 'vite'

export default defineConfig({
  base: '/app/',
  server: { port: 5173, strictPort: true, proxy: { '/app/api': 'http://127.0.0.1:8787' }, fs: { allow: ['..'] } },
})
