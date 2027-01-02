import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { build, preview } from 'vite'
import { sheet } from '../bench.ts'
import { launch } from '../launch.ts'
import type {} from '../../src/lab/audio.ts'

const out = 'shots/audio'
mkdirSync(out, { recursive: true })
process.env.LABS = '1'
const outDir = 'work/dist-audio'
await build({ logLevel: 'error', build: { outDir, rollupOptions: { input: ['lab/audio.html'] } } })
const server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 4410, host: '127.0.0.1' } })
const browser = await launch()
let failed = false
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.setDefaultTimeout(400000)
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`)
  })
  page.on('pageerror', (e) => {
    failed = true
    console.log(`[pageerror] ${e.message}`)
  })
  await page.goto(`${server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4410/'}lab/audio.html?hold&mute`)
  await page.waitForFunction(() => window.bench !== undefined || window.benchError !== undefined)
  const error = await page.evaluate(() => window.benchError)
  if (error) throw Error(error)
  const report = await page.evaluate(() => window.audioLab?.report() ?? '')
  writeFileSync(`${out}/levels.txt`, `${report}\n`)
  console.log(report)
  const info = await page.evaluate(() => window.bench?.info() ?? {})
  console.log(JSON.stringify(info))
  if (Array.isArray(info.problems) && info.problems.length) failed = true
  const smoke = await page.evaluate(() => window.audioLab?.smoke() ?? 'no lab')
  console.log(`live smoke test: ${smoke || 'ok'}`)
  if (smoke) failed = true
  const wav = await page.evaluate(() => window.audioLab?.wav('demo') ?? '')
  writeFileSync(`${out}/demo.wav`, Buffer.from(wav, 'base64'))
  const chain = Buffer.from(await page.evaluate(() => window.audioLab?.wav('chain') ?? ''), 'base64')
  const mp3 = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', '-', '-b:a', '192k', `${out}/chain.mp3`], {
    input: chain,
  })
  if (mp3.status !== 0) writeFileSync(`${out}/chain.wav`, chain)
  const shots: [string, Buffer][] = []
  for (const name of await page.evaluate(() => window.bench?.shots ?? [])) {
    await page.evaluate((s) => window.bench?.show(s), name)
    const image = await page.screenshot({ type: 'jpeg', quality: 88 })
    writeFileSync(`${out}/${name}.jpg`, image)
    shots.push([name, image])
  }
  await sheet(browser, shots, `${out}/sheet.jpg`)
} finally {
  await browser.close()
  await server.close()
}
if (failed) process.exitCode = 1
