import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { UserConfig } from 'vite'

export function createRendererConfig(): UserConfig {
  return {
    root: fileURLToPath(new URL('../src/renderer', import.meta.url)),
    base: './',
    plugins: [react(), tailwindcss()],
    server: { host: '127.0.0.1' },
  }
}
