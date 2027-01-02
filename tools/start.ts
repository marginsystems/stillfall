import { mkdirSync, writeFileSync } from 'node:fs'
import { preview } from 'vite'
import { launch } from './launch.ts'

interface Told {
  links: [number, number][]
  decodes: [number, number][]
  uploads: [number, number][]
  stands: [number, number][]
  words: [number, string][]
  files: [string, number, number, number, number][]
  title: number
  card: string
}

type Around = (args: unknown[], go: (args: unknown[]) => unknown) => unknown

declare global {
  interface Window {
    started?: Told
  }
}

const [folders = 'dist', speed = '100', wait = '100', rounds = '1'] = process.argv.slice(2)
const fresh = process.env.FRESH === '1'
const [width, height] = (process.env.SIZE ?? '1280x720').split('x').map(Number)

function listen(salt: number): void {
  const now = (): number => Math.round(performance.now())
  const told: Told = { links: [], decodes: [], uploads: [], stands: [], words: [], files: [], title: 0, card: '' }
  window.started = told
  performance.setResourceTimingBufferSize(1000)
  const open = new Map<WebGLProgram, [number, number]>()
  let context: WebGL2RenderingContext | null = null
  const around = (on: object, name: string, call: Around): void => {
    const plain: unknown = Reflect.get(on, name)
    if (!(plain instanceof Function)) throw Error(`The browser has no ${name}`)
    const apply = (target: CallableFunction, self: unknown, args: unknown[]): unknown => {
      if (self instanceof WebGL2RenderingContext) context = self
      return call(args, (given) => Reflect.apply(target, self, given))
    }
    Reflect.set(on, name, new Proxy(plain, { apply }))
  }
  const gl = WebGL2RenderingContext.prototype
  around(gl, 'linkProgram', (args, go) => {
    go(args)
    const row: [number, number] = [now(), 0]
    told.links.push(row)
    open.set(args[0] as WebGLProgram, row)
  })
  if (salt > 0)
    around(gl, 'shaderSource', ([shader, text], go) => {
      const source = String(text)
      const at = source.lastIndexOf('void main()')
      const from = at < 0 || source.includes('gl_Position') ? -1 : source.indexOf('{', at)
      const own = `${source.slice(0, from + 1)}if(gl_FragCoord.x<-${salt}.5)discard;${source.slice(from + 1)}`
      go([shader, from > 0 ? own : source])
    })
  const timed: Around = (args, go) => {
    const from = performance.now()
    go(args)
    told.uploads.push([Math.round(from), Math.round(performance.now() - from)])
  }
  around(gl, 'texSubImage2D', timed)
  around(gl, 'texSubImage3D', timed)
  around(window, 'createImageBitmap', async (args, go) => {
    const from = now()
    const made = await go(args)
    told.decodes.push([from, now() - from])
    return made
  })
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) told.stands.push([Math.round(e.startTime), Math.round(e.duration)])
  }).observe({ type: 'longtask', buffered: true })
  const look = setInterval(() => {
    const text = document.getElementById('status')?.textContent ?? ''
    if (text !== told.words.at(-1)?.[1]) told.words.push([now(), text])
    if (context) {
      if (!told.card) {
        const names = context.getExtension('WEBGL_debug_renderer_info')
        told.card = names ? String(context.getParameter(names.UNMASKED_RENDERER_WEBGL)) : 'unknown'
      }
      for (const [program, row] of open) {
        if (context.getProgramParameter(program, 0x91b1) === false) continue
        row[1] = now()
        open.delete(program)
      }
    }
    if (document.body?.dataset.screen !== 'title') return
    clearInterval(look)
    told.title = now()
    for (const row of open.values()) row[1] = now()
    for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      told.files.push([
        new URL(e.name).pathname.slice(1),
        Math.round(e.startTime),
        Math.round(e.responseStart),
        Math.round(e.responseEnd),
        e.encodedBodySize,
      ])
  }, 50)
}

const part = (file: string): string =>
  /^world\/props(\/|\.bin)/.test(file) ? 'props' : file.includes('/') ? file.split('/')[0] : 'page'
const s = (ms: number): string => (ms / 1000).toFixed(1).padStart(5)

function print(name: string, t: Told): void {
  console.log(`== ${name}: title after ${s(t.title)} s, ${t.card}`)
  const parts = new Map<string, { n: number; mb: number; from: number; to: number }>()
  for (const [file, from, , to, size] of t.files) {
    const p = parts.get(part(file)) ?? { n: 0, mb: 0, from: Infinity, to: 0 }
    parts.set(part(file), { n: p.n + 1, mb: p.mb + size / 1e6, from: Math.min(p.from, from), to: Math.max(p.to, to) })
  }
  for (const [key, p] of parts)
    console.log(
      `   ${key.padEnd(9)} ${String(p.n).padStart(3)} files ${p.mb.toFixed(1).padStart(5)} MB ${s(p.from)} to ${s(p.to)} s`,
    )
  const span = (rows: [number, number][]): string =>
    rows.length
      ? `${rows.length} from ${s(rows[0][0])} to ${s(Math.max(...rows.map(([at, ms]) => at + ms)))} s, ${s(rows.reduce((sum, r) => sum + r[1], 0))} s in all`
      : 'none'
  const ends = t.links.map((l) => l[1]).sort((a, b) => a - b)
  const begun = t.links.map((l) => l[0])
  const steps = Array.from({ length: Math.ceil(t.title / 1000) + 1 }, (_, i) => i * 1000)
  console.log(`   shaders   ${t.links.length} from ${s(begun[0] ?? 0)}, last one ready at ${s(ends.at(-1) ?? 0)} s`)
  console.log(`     asked   ${steps.map((at) => begun.filter((b) => b <= at).length).join(' ')}`)
  console.log(`     ready   ${steps.map((at) => ends.filter((b) => b <= at).length).join(' ')}`)
  console.log(`   decoding  ${span(t.decodes)}`)
  console.log(`   uploads   ${span(t.uploads)}`)
  console.log(
    `   stands    ${t.stands
      .filter((g) => g[1] >= 150)
      .map((g) => `${s(g[0]).trim()}+${s(g[1]).trim()}`)
      .join(' ')}`,
  )
  console.log(`   words     ${t.words.map((w) => `${s(w[0]).trim()} ${w[1]}`).join(' | ')}`)
}

mkdirSync('out', { recursive: true })
let port = 4700
for (let round = 1; round <= Number(rounds); round++)
  for (const folder of folders.split(',')) {
    const server = await preview({
      logLevel: 'error',
      build: { outDir: folder },
      preview: { port: ++port, host: '127.0.0.1' },
    })
    const browser = await launch()
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 300)))
    page.setDefaultTimeout(240000)
    const wire = await page.context().newCDPSession(page)
    await wire.send('Network.enable')
    await wire.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: Number(wait),
      downloadThroughput: Number(speed) * 125000,
      uploadThroughput: 2e6,
    })
    await page.addInitScript(listen, fresh ? 1000 + Math.floor(Math.random() * 9e6) : 0)
    await page.goto(`http://127.0.0.1:${port}/?mute`, { waitUntil: 'commit' })
    await page.waitForFunction(() => (window.started?.title ?? 0) > 0, undefined, { polling: 100 })
    await page.waitForTimeout(200)
    const told = await page.evaluate(() => window.started)
    if (told) {
      print(`${folder} ${round} at ${speed} Mbit`, told)
      writeFileSync(`out/start-${folder.replace(/\W+/g, '-')}-${round}.json`, JSON.stringify(told))
    }
    await browser.close()
    await server.close()
  }
process.exit(0)
