import { cpSync, createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import { packMotion, packTown } from './tools/lanes.ts'
import { lightenAll } from './tools/models.ts'

const data = resolve('private')

function localAssets(): Plugin {
  const present = existsSync(data) && !process.env.STILLFALL_PLAIN
  return {
    name: 'local-assets',
    config: () => ({ define: { __LOCAL__: JSON.stringify(present) } }),
    configureServer(server) {
      if (!present) return
      server.middlewares.use('/local', (req, res, next) => {
        const file = join(data, decodeURIComponent((req.url ?? '').split('?')[0]))
        if (!file.startsWith(data + sep) || !existsSync(file) || !statSync(file).isFile()) return next()
        createReadStream(file).pipe(res)
      })
    },
    writeBundle(options) {
      if (present) cpSync(data, join(options.dir ?? 'dist', 'local'), { recursive: true })
    },
  }
}

const lightFiles: Plugin = {
  name: 'light-files',
  async writeBundle({ dir = 'dist' }) {
    await lightenAll('public', dir)
    await packTown('public/world', join(dir, 'world'))
    await packMotion('public/soldiers', join(dir, 'soldiers'))
  },
}

const labs = process.env.LABS && existsSync('lab') ? readdirSync('lab').filter((f) => f.endsWith('.html')) : []

export default defineConfig({
  base: './',
  plugins: [localAssets(), lightFiles],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    rollupOptions: { input: ['index.html', ...labs.map((f) => `lab/${f}`)] },
  },
})
