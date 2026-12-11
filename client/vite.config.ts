/// <reference types="vitest/config" />
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const clientSrc = path.join(dirname, 'src')
const serverSrc = path.join(dirname, '../server/src')

// Resolve source aliases since '@' is used for both client and server src directories.
function resolveSrcAlias(): Plugin {
  const serverRoot = serverSrc.endsWith(path.sep) ? serverSrc : `${serverSrc}${path.sep}`

  return {
    name: 'resolve-src-alias',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!source.startsWith('@/')) return null

      const importerFile = importer?.split('?')[0]
      const fromServer = importerFile != null && path.normalize(importerFile).startsWith(serverRoot)
      const base = fromServer ? serverSrc : clientSrc
      return this.resolve(path.join(base, source.slice(2)), importer, { ...options, skipSelf: true })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [resolveSrcAlias(), react(), tailwindcss()],
  resolve: {
    alias: {
      // Keep in sync with paths in tsconfig.app.json.
      '@server': serverSrc,
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        extends: true,
        plugins: [
          storybookTest({
            configDir: path.join(dirname, '.storybook'),
          }),
        ],
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
})
