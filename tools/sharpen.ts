import { mkdirSync, writeFileSync } from 'node:fs'
import { build, preview } from 'vite'
import type { Page } from 'playwright-core'
import type {} from '../src/lab/bench.ts'
import { watch } from './bench.ts'
import { launch } from './launch.ts'

interface Apart {
  most: number
  mean: number
  seen: number
}

interface Change {
  frames: number
  step: Apart
  whole: Apart
  worst: string
}

const [wanted = 'world:street,arms:sniper-hip,soldiers:lineup-front', size = '960x540'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const out = 'shots/sharpen'
const outDir = 'work/dist-sharpen'

async function open(page: Page, lab: string, shot: string, query = ''): Promise<void> {
  await page.goto(`${address}lab/${lab}.html?hold&mute&noclocks${query}`)
  await page.waitForFunction(() => window.bench !== undefined || window.benchError !== undefined)
  const error = await page.evaluate(() => window.benchError)
  if (error) throw Error(error)
  await page.evaluate(async (name) => {
    performance.now = () => 0
    await window.bench?.show(name)
    window.bench?.advance(0)
  }, shot)
}

async function exchange(): Promise<Change> {
  const gl = document.querySelector('canvas')?.getContext('webgl2')
  const bench = window.bench
  if (!gl || !bench?.sharpen) throw Error('The bench has no picture to compare')
  const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
  const look = (): Uint8Array => {
    const pixels = new Uint8Array(w * h * 4)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    return pixels
  }
  const apart = (a: Uint8Array, b: Uint8Array): Apart => {
    let [most, sum, seen] = [0, 0, 0]
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]))
      if (d > most) most = d
      if (d > 8) seen++
      sum += d
    }
    return { most, mean: sum / (w * h), seen: seen / (w * h) }
  }
  const paper = document.createElement('canvas')
  paper.width = w
  paper.height = h * 3
  const pen = paper.getContext('2d')
  const paint = (row: number, colour: (i: number) => number): void => {
    const image = new ImageData(w, h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w * 4; x++) {
        const from = (h - 1 - y) * w * 4 + x
        image.data[y * w * 4 + x] = x % 4 === 3 ? 255 : colour(from)
      }
    pen?.putImageData(image, 0, row * h)
  }
  bench.advance(0)
  const first = look()
  let last = first
  let frames = 0
  let sharp = false
  let step: Apart = { most: 0, mean: 0, seen: 0 }
  let worst: [Uint8Array, Uint8Array] = [first, first]
  void bench.sharpen().then(() => (sharp = true))
  for (let after = 0; after < 10 && frames < 3000; frames++) {
    await new Promise((next) => setTimeout(next, 4))
    bench.advance(0)
    const now = look()
    const d = apart(last, now)
    if (d.mean > step.mean) worst = [last, now]
    step = {
      most: Math.max(step.most, d.most),
      mean: Math.max(step.mean, d.mean),
      seen: Math.max(step.seen, d.seen),
    }
    last = now
    if (sharp) after++
  }
  const [a, b] = worst
  paint(0, (i) => a[i])
  paint(1, (i) => b[i])
  paint(2, (i) => Math.abs(a[i] - b[i]) * 8)
  return { frames, step, whole: apart(first, last), worst: paper.toDataURL('image/png') }
}

const told = ({ most, mean, seen }: Apart): string =>
  `${most} of 255, mean ${mean.toFixed(3)}, ${(seen * 100).toFixed(3)}% of the pixels by more than 8`

const shots = wanted.split(',').map((name) => name.split(':'))
const labs = [...new Set(shots.map(([lab]) => lab))]

mkdirSync(out, { recursive: true })
process.env.LABS = '1'
await build({ logLevel: 'error', build: { outDir, rollupOptions: { input: labs.map((lab) => `lab/${lab}.html`) } } })
const server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } })
const address = server.resolvedUrls?.local[0] ?? ''
const browser = await launch()
let failed = false
try {
  const page = await browser.newPage({ viewport: { width, height } })
  page.setDefaultTimeout(120000)
  const problems = watch(page)
  const take = async (name: string): Promise<Buffer> => {
    const image = await page.screenshot({ type: 'png' })
    writeFileSync(`${out}/${name}.png`, image)
    return image
  }
  for (const [lab, shot] of shots) {
    await open(page, lab, shot)
    const full = await take(`${shot}-full`)
    await open(page, lab, shot, '&quick')
    await take(`${shot}-first`)
    const change = await page.evaluate(exchange)
    writeFileSync(`${out}/${shot}-worst.png`, Buffer.from(change.worst.split(',')[1], 'base64'))
    const same = (await take(`${shot}-last`)).equals(full)
    failed ||= !same
    console.log(
      `${lab} ${shot}: ${same ? 'ends on the full pictures, to the bit' : 'DOES NOT END ON THE FULL PICTURES'}, ${change.frames} frames`,
    )
    console.log(`   largest step   ${told(change.step)}`)
    console.log(`   first to last  ${told(change.whole)}`)
  }
  failed ||= problems.length > 0
} finally {
  await browser.close()
  await server.close()
}
process.exit(failed ? 1 : 0)
