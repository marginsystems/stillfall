import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { build, preview } from 'vite'
import type {} from '../../../src/lab/bench.ts'
import { watch } from '../../bench.ts'
import { launch } from '../../launch.ts'

const SIDE = 384
const OUT = 'public/ui/cast'

process.env.LABS = '1'
const outDir = 'work/dist-cast'
await build({ logLevel: 'error', build: { outDir, rollupOptions: { input: ['lab/cast.html'] } } })
const server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 4410, host: '127.0.0.1' } })
const browser = await launch()
mkdirSync(OUT, { recursive: true })
mkdirSync('work/portraits', { recursive: true })
try {
  const page = await browser.newPage({ viewport: { width: SIDE, height: SIDE } })
  watch(page)
  await page.goto('http://127.0.0.1:4410/lab/cast.html?hold&mute')
  await page.waitForFunction(() => window.bench !== undefined || window.benchError !== undefined)
  const shots = await page.evaluate(() => (window.bench?.shots ?? []).filter((s) => s.startsWith('portrait-')))
  for (const shot of shots) {
    await page.evaluate((s) => window.bench?.show(s), shot)
    const data = await page.evaluate(() => document.querySelector('canvas')?.toDataURL('image/png') ?? '')
    const name = shot.slice('portrait-'.length)
    const full = `work/portraits/${name}.png`
    writeFileSync(full, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      full,
      '-vf',
      'scale=192:192:flags=lanczos',
      '-quality',
      '86',
      `${OUT}/${name}.webp`,
    ])
    console.log(name)
  }
} finally {
  await browser.close()
  await server.close()
}
