import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { build, preview } from 'vite'
import { watch } from '../bench.ts'
import { launch } from '../launch.ts'
import { ffmpeg } from '../ffmpeg.ts'

const [size = '793x446', rate = '30', out = 'shots/armory-film', where = 'lab'] = process.argv.slice(2)
const lab = where === 'lab'
const [width, height] = size.split('x').map(Number)
const fps = Number(rate)
const outDir = `work/dist-armory-film-${where}`

interface Act {
  at: number
  press?: string
  click?: string
  from?: readonly [number, number]
  to?: readonly [number, number]
  lasts?: number
  wheel?: number
}

const LAB: readonly Act[] = [
  { at: 0.3, from: [0.4, 0.5], to: [0.62, 0.46], lasts: 0.5 },
  { at: 1.7, press: 'Scope' },
  { at: 2.7, press: 'Meridian 1x' },
  { at: 3.5, press: 'Open Heart 1x' },
  { at: 4.3, press: 'Regulator 2.5x' },
  { at: 5.2, press: 'Magazine' },
  { at: 5.4, press: 'Long Mainspring' },
  { at: 6.4, press: 'K-62 Longwatch' },
  { at: 7.4, wheel: -500 },
]
const TOUR: readonly Act[] = [
  { at: 1, click: '#title [data-armory]' },
  { at: 2.4, from: [0.4, 0.5], to: [0.66, 0.46], lasts: 0.55 },
  { at: 4.1, press: 'Scope' },
  { at: 5.3, press: 'Open Heart 1x' },
  { at: 6.5, press: 'Meridian 1x' },
  { at: 7.9, click: '.armory .top button' },
]
const ACTS = lab ? LAB : TOUR
const SECONDS = lab ? 8.4 : 9.4

process.env.LABS = '1'
mkdirSync(out, { recursive: true })
await build({
  logLevel: 'error',
  build: { outDir, rollupOptions: { input: [lab ? 'lab/armory.html' : 'index.html'] } },
})
const server = await preview({
  logLevel: 'error',
  build: { outDir },
  preview: { port: lab ? 4420 : 4430, host: '127.0.0.1' },
})
const browser = await launch()
const page = await browser.newPage({ viewport: { width, height } })
const problems = watch(page)
await page.clock.install({ time: 0 })
const site = server.resolvedUrls?.local[0] ?? ''
if (lab) {
  await page.goto(`${site}lab/armory.html?hold&mute&level=6`)
  await page.waitForFunction(() => window.bench !== undefined || window.benchError !== undefined, undefined, {
    polling: 200,
    timeout: 120000,
  })
} else {
  await page.addInitScript(() => localStorage.setItem('stillfall.progress', '{"points":1500}'))
  await page.goto(`${site}?mute&seed=5`)
  await page.waitForSelector('body[data-screen="title"]', { state: 'attached', timeout: 240000 })
  await page.click('#title [data-armory]', { timeout: 240000 })
  await page.click('.armory .top button', { timeout: 240000 })
  await page.waitForSelector('#title', { timeout: 240000 })
  await page.waitForTimeout(6000)
}
await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30000)
await page.evaluate(() => {
  const born = new Map<Animation, number>()
  window.bench?.advance(0.01)
  Object.assign(window, {
    still(now: number) {
      for (const a of document.getAnimations()) {
        const start = born.get(a) ?? now
        if (!born.has(a)) born.set(a, now)
        const end = Number(a.effect?.getComputedTiming().endTime ?? 0)
        if (now - start >= end) a.finish()
        else {
          a.pause()
          a.currentTime = now - start
        }
      }
    },
  })
})
const file = `${out}/armory.mp4`
const args = `-y -loglevel error -f image2pipe -framerate ${rate} -c:v mjpeg -i - -c:v libx264 -crf 14 -pix_fmt yuv420p`
const encoder = spawn(ffmpeg(), [...args.split(' '), '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', file], {
  stdio: ['pipe', 'inherit', 'inherit'],
})
const over = once(encoder, 'close')
const point = (p: readonly [number, number]): [number, number] => [p[0] * width, p[1] * height]
const step = 1000 / fps
let done = 0
for (let i = 0; i < SECONDS * fps; i++) {
  const t = i / fps
  for (const act of ACTS) {
    const fresh = Math.round(act.at * fps) === i
    if (fresh && act.press)
      await page.evaluate((label) => {
        const all = [...document.querySelectorAll<HTMLElement>('.armory [role=radio]')]
        all.find((b) => !b.closest('.going') && b.querySelector('.name')?.textContent === label)?.click()
      }, act.press)
    if (fresh && act.click) await page.evaluate((q) => document.querySelector<HTMLElement>(q)?.click(), act.click)
    if (fresh && act.wheel) await page.mouse.wheel(0, act.wheel)
    if (!act.from || !act.to || !act.lasts) continue
    if (fresh) {
      await page.mouse.move(...point(act.from))
      await page.mouse.down()
    } else if (t > act.at && t <= act.at + act.lasts) {
      const k = (t - act.at) / act.lasts
      await page.mouse.move(
        ...point([act.from[0] + (act.to[0] - act.from[0]) * k, act.from[1] + (act.to[1] - act.from[1]) * k]),
      )
    } else if (t > act.at + act.lasts && t <= act.at + act.lasts + 1 / fps) await page.mouse.up()
  }
  await page.clock.runFor(step)
  await page.evaluate(
    ([now, dt]) => {
      ;(window as unknown as { still(now: number): void }).still(now)
      window.bench?.advance(dt)
    },
    [i * step, 1 / fps],
  )
  const image = await page.screenshot({ type: 'jpeg', quality: 92, animations: 'allow' })
  if (!encoder.stdin.write(image)) await once(encoder.stdin, 'drain')
  done++
}
encoder.stdin.end()
const [code] = (await over) as [number | null]
await browser.close()
await server.close()
console.log(`${done} frames in ${file}, ${problems.length} problems`)
if (problems.length || code !== 0) process.exitCode = 1
