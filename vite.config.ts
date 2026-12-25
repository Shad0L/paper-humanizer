import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { cpSync } from 'node:fs'
import { join } from 'node:path'
export default defineConfig({
  base: process.env.VITE_BASE || (process.env.GITHUB_ACTIONS ? '/paper-humanizer/' : '/'),
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'local-pdf-cmaps',
      configResolved(config) {
        if (!process.env.VITEST)
          cpSync(join(config.root, 'node_modules/pdfjs-dist/cmaps'), join(config.publicDir, 'cmaps'), {
            recursive: true,
          })
      },
    },
  ],
  build: { rollupOptions: { output: { manualChunks: { storage: ['dexie'], word: ['jszip'] } } } },
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
})
