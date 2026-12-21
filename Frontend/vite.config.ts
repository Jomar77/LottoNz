import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { latestDrawPlugin } from './plugins/latestDraw'

export default defineConfig({
  plugins: [react(), latestDrawPlugin(fileURLToPath(new URL('./public/results.json', import.meta.url)))],
  base: '/',
  test: {
    environment: 'node',
  },
})
