import { defineConfig } from 'vite'

// Keep all generated paths relative to the Pages project directory.
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0 },
})
