import { defineConfig } from 'electron-vite'
import { createRendererConfig } from './config/renderer.mjs'

export default defineConfig({
  main: {},
  preload: {},
  renderer: createRendererConfig(),
})
