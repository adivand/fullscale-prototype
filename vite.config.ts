import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/fullscale-prototype/',
  build: {
    rollupOptions: {
      input: {
        citySiege: fileURLToPath(new URL('./index.html', import.meta.url)),
        p2: fileURLToPath(new URL('./p2.html', import.meta.url)),
        p1: fileURLToPath(new URL('./p1.html', import.meta.url)),
      },
    },
  },
})
