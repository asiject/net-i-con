import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { createRendererConfig } from './config/renderer.mjs'

export default defineConfig({
  ...createRendererConfig(),
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
  },
})
