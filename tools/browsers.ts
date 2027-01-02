import { mkdirSync, writeFileSync } from 'node:fs'
import type { Browser, Page } from 'playwright-core'
import { preview } from 'vite'
import type {} from '../src/game/debug.ts'
import { LONGEST_FRAME } from '../src/loop.ts'
import { sheet } from './bench.ts'
import { isMake, launch, MAKES } from './launch.ts'
import type { Make } from './launch.ts'
import { apart, far, rows, told } from './likeness.ts'
import type { Picture } from './likeness.ts'

interface Verdict {
  gl: string[]
  shaders: string[]
  notes: string[]
}

declare global {
  interface Window {
    witness?: () => Verdict
  }
}

interface Visitor {
  name: string
  make: Make
  without: string
}

interface Report extends Visitor {
  version: string
  cells: Map<string, string>
  problems: string[]
  warnings: Map<string, number>
  moments: Map<string, Picture>
}

const MOMENTS = [
  ['street', 'open', 0.5],
  ['scope', 'snipe', 1],
  ['stopped', 'lead', 1.5],
  ['inside', 'inside', 1],
  ['warden', 'warden', 2],
] as const
const PATIENCE = 180000
const ITSELF = 20
const ALONE_WITHIN = 360000
const [
  wanted = MAKES.join(','),
  passes = 'hand,itself,lost,pictures',
  out = 'shots/browsers',
  size = '640x360',
  outDir = 'dist',
] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const visitors = wanted.split(',').map((text): Visitor => {
  const [make, without = ''] = text.split(':')
  if (!isMake(make)) throw Error(`${make} is not one of ${MAKES.join(', ')}`)
  return { name: text.replace(':', '-without-'), make, without }
})
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e)).split('\n')[0]

function watchPrograms(): void {
  const made: [WebGL2RenderingContext, WebGLProgram][] = []
  const proto = WebGL2RenderingContext.prototype
  const link = Reflect.get(proto, 'linkProgram')
  proto.linkProgram = function (program) {
    link.call(this, program)
    made.push([this, program])
  }
  window.witness = () => {
    const gl: string[] = []
    const shaders: string[] = []
    const notes: string[] = []
    for (const context of new Set(made.map(([c]) => c))) {
      for (let e = context.getError(); e !== 0 && gl.length < 9; e = context.getError()) gl.push(`0x${e.toString(16)}`)
      if (context.isContextLost()) gl.push('context lost')
    }
    for (const [context, program] of made) {
      if (!context.isProgram(program)) continue
      const logs = [
        context.getProgramInfoLog(program),
        ...(context.getAttachedShaders(program) ?? []).map((s) => context.getShaderInfoLog(s)),
      ]
      const text = logs.filter(Boolean).join(' ').trim()
      if (context.getProgramParameter(program, context.LINK_STATUS) !== true) shaders.push(text || 'no reason given')
      else if (text) notes.push(text)
    }
    return { gl, shaders, notes }
  }
}

function takeAway(name: string): void {
  const gl = WebGL2RenderingContext.prototype
  if (name === 'samples') {
    const ask = Reflect.get(gl, 'getInternalformatParameter')
    gl.getInternalformatParameter = function (target, format, what) {
      const found: unknown = ask.call(this, target, format, what)
      return what === this.SAMPLES && format === this.RGBA16F ? new Int32Array() : found
    }
  } else if (name === 'options') {
    const decode = window.createImageBitmap.bind(window)
    window.createImageBitmap = (image: ImageBitmapSource) => decode(image)
  } else if (name in window) Reflect.deleteProperty(window, name)
  else {
    const get = Reflect.get(gl, 'getExtension') as (this: WebGL2RenderingContext, name: string) => unknown
    Reflect.set(gl, 'getExtension', function (this: WebGL2RenderingContext, asked: string) {
      return asked.endsWith(name) ? null : get.call(this, asked)
    })
  }
}

function holdAtOnce(): void {
  let hook: typeof window.stillfall
  Object.defineProperty(window, 'stillfall', {
    get: () => hook,
    set(given: NonNullable<typeof window.stillfall>) {
      hook = given
      queueMicrotask(() => given.hold(true))
    },
  })
}

async function open(browser: Browser, report: Report, query: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  page.setDefaultTimeout(PATIENCE)
  const warn = (text: string): void => void report.warnings.set(text, (report.warnings.get(text) ?? 0) + 1)
  page.on('console', (m) => {
    const text = m.text().slice(0, 400)
    if (m.type() === 'error') report.problems.push(`console: ${text}`)
    if (m.type() === 'warning') warn(text.replace(/\{file:.*$/, '').trim())
  })
  page.on('pageerror', (e) => report.problems.push(`page: ${e.message}`))
  page.on('requestfailed', (r) => report.problems.push(`request: ${r.url()} ${r.failure()?.errorText ?? ''}`))
  page.on('response', (r) => {
    if (r.status() >= 400) report.problems.push(`request: ${r.status()} ${r.url()}`)
  })
  await page.addInitScript(watchPrograms)
  await page.addInitScript(holdAtOnce)
  if (report.without) await page.addInitScript(takeAway, report.without)
  await page.addInitScript(() => localStorage.setItem('stillfall.settings', '{"sound":false,"scale":0.5}'))
  await page.goto(`${address}?mute&seed=5${query}`)
  return page
}

async function leave(page: Page, report: Report): Promise<void> {
  const { gl, shaders, notes } = await page.evaluate(() => window.witness?.() ?? { gl: [], shaders: [], notes: [] })
  report.problems.push(...gl.map((e) => `WebGL: ${e}`), ...shaders.map((e) => `shader: ${e.slice(0, 400)}`))
  for (const note of notes) report.warnings.set(`shader: ${note}`, (report.warnings.get(`shader: ${note}`) ?? 0) + 1)
  await page.close()
}

type Step = (name: string, work: () => Promise<string | undefined>) => Promise<boolean>

const stepper =
  (report: Report): Step =>
  async (name, work) => {
    const began = Date.now()
    try {
      report.cells.set(name, (await work()) ?? 'ok')
    } catch (e) {
      report.cells.set(name, 'FAILED')
      report.problems.push(`${name}: ${messageOf(e)}`)
    }
    const cell = report.cells.get(name) ?? ''
    console.log(`${report.name} ${name}: ${cell} (${((Date.now() - began) / 1000).toFixed(1)}s)`)
    return cell !== 'FAILED'
  }

const data = (page: Page, key: string): Promise<string> => page.evaluate((k) => document.body.dataset[k] ?? '', key)

const wordsOf = (page: Page): Promise<string> =>
  page.locator('#status [aria-hidden="false"], .lost p').first().innerText()

async function until(page: Page, selector: string): Promise<void> {
  await page.waitForSelector(`${selector}, body[data-error]`, { state: 'attached' })
  if (await data(page, 'error')) throw Error(await wordsOf(page))
}

async function byHand(browser: Browser, report: Report, step: Step): Promise<void> {
  const page = await open(browser, report, '')
  const shot = async (name: string): Promise<void> => {
    await page.screenshot({ path: `${out}/${report.name}-${name}.jpg`, type: 'jpeg', quality: 88 })
  }
  const use = async (key: string, slot: number): Promise<string> => {
    await page.keyboard.press(key)
    await until(page, `body[data-slot="${slot}"]`)
    const before = Number(await data(page, 'shots'))
    const since = Date.now()
    while (Number(await data(page, 'shots')) <= before) {
      if (Date.now() - since > PATIENCE) throw Error('it never fired')
      await page.mouse.down()
      await page.waitForTimeout(300)
      await page.mouse.up()
      await page.waitForTimeout(700)
    }
    return 'ok'
  }
  await page.mouse.move(width / 2, height / 2)
  const there = await step('title', async () => {
    await until(page, 'body[data-screen="title"]')
    await page.click('#go', { trial: true })
    await page.waitForTimeout(1500)
    await shot('title')
    return undefined
  })
  const playing =
    there &&
    (await step('deploy', async () => {
      await page.click('#go')
      await until(page, 'body[data-screen="play"][data-at]')
      return undefined
    }))
  if (playing) {
    await step('scope', async () => {
      await page.keyboard.press('KeyZ')
      await until(page, 'body[data-aim="1"]')
      await shot('scope')
      await page.keyboard.press('KeyZ')
      await until(page, 'body[data-aim="0"]')
      return undefined
    })
    await step('held time', async () => {
      await page.keyboard.press('KeyQ')
      await until(page, 'body[data-slow="1"]')
      await shot('held')
      return undefined
    })
    await step('tool', () => use('Digit5', 4))
    await step('saw', () => use('Digit4', 3))
    await step('knife', async () => {
      await page.keyboard.press('Digit6')
      await until(page, 'body[data-slot="5"]')
      await page.keyboard.press('KeyV')
      await page.waitForTimeout(600)
      await shot('knife')
      return undefined
    })
    await step('pause', async () => {
      await page.keyboard.press('KeyP')
      await until(page, 'body[data-screen="pause"]')
      await page.click('#resume', { trial: true })
      await page.waitForTimeout(700)
      await shot('pause')
      await page.click('#resume')
      await until(page, 'body[data-screen="play"]')
      return undefined
    })
  }
  await leave(page, report)
}

async function byItself(browser: Browser, report: Report, step: Step): Promise<void> {
  const page = await open(browser, report, '&autoplay')
  await step(`${ITSELF} s alone`, async () => {
    await until(page, 'body[data-screen="play"][data-at]')
    const { frames, places, played } = await page.evaluate(
      ([wished, longest, patience]) =>
        new Promise<{ frames: number; places: number; played: number }>((done) => {
          const places = new Set<string>()
          const end = performance.now() + patience
          let [frames, played, last] = [0, 0, performance.now()]
          const look = (): void => {
            const now = performance.now()
            frames++
            played += Math.min((now - last) / 1000, longest)
            last = now
            places.add(document.body.dataset.at ?? '')
            if (played < wished && now < end) requestAnimationFrame(look)
            else done({ frames, places: places.size, played })
          }
          requestAnimationFrame(look)
        }),
      [ITSELF, LONGEST_FRAME, ALONE_WITHIN] as const,
    )
    await page.screenshot({ path: `${out}/${report.name}-alone.jpg`, type: 'jpeg', quality: 88 })
    if (played < ITSELF) throw Error(`only ${played.toFixed(1)} s of the match in ${frames} frames`)
    if (places < 3) throw Error(`the player stood still, ${frames} frames`)
    return `${frames} frames`
  })
  await leave(page, report)
}

const lose = (page: Page, comesBack: boolean, lostAt: number): Promise<void> =>
  page.evaluate(
    ([comesBack, lostAt]) => {
      const gl = document.querySelector<HTMLCanvasElement>('#game')?.getContext('webgl2')
      const plug = gl?.getExtension('WEBGL_lose_context')
      if (!plug) throw Error('The picture cannot be taken away here')
      history.replaceState({ lostAt }, '')
      Object.assign(window, { unplugged: true })
      plug.loseContext()
      if (comesBack) setTimeout(() => plug.restoreContext(), 300)
    },
    [comesBack, lostAt] as const,
  )

const titleAgain = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => !('unplugged' in window) && document.body?.dataset.screen === 'title')

async function unplugged(browser: Browser, report: Report, step: Step): Promise<void> {
  const page = await open(browser, report, '')
  const playAgain = async (): Promise<undefined> => {
    await titleAgain(page)
    await page.click('#go')
    await until(page, 'body[data-screen="play"][data-at]')
  }
  const onTitle = await step('lost on the title', async () => {
    await until(page, 'body[data-screen="title"]')
    await lose(page, false, 0)
    await titleAgain(page)
    return undefined
  })
  const inMatch =
    onTitle &&
    (await step('in the armory', async () => {
      await page.click('#title [data-armory]')
      await page.waitForSelector('.armory[role=dialog]')
      await page.waitForTimeout(2500)
      await page.screenshot({ path: `${out}/${report.name}-armory.jpg`, type: 'jpeg', quality: 88 })
      await lose(page, false, 0)
      return playAgain()
    }))
  if (inMatch) {
    await step('in a match', async () => {
      await lose(page, true, 0)
      return playAgain()
    })
    await step('twice', async () => {
      await lose(page, true, await page.evaluate(() => Date.now()))
      await page.waitForSelector('.lost button')
      await page.screenshot({ path: `${out}/${report.name}-lost.jpg`, type: 'jpeg', quality: 88 })
      await page.click('.lost button')
      return playAgain()
    })
  }
  await leave(page, report)
}

function take([name, at]: readonly [string, number]): { rgba: string; png: string } {
  const hook = window.stillfall
  if (!hook) throw Error('The debug hook is missing')
  hook.take(name)
  hook.advance(at)
  hook.settle(4)
  const gl = hook.game.parts.stage.renderer.getContext()
  const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
  const pixels = new Uint8Array(w * h * 4)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  const paper = document.createElement('canvas')
  paper.width = w
  paper.height = h
  const pen = paper.getContext('2d')
  pen?.drawImage(gl.canvas, 0, 0)
  if (!hook.game.view.free) pen?.drawImage(hook.game.parts.hud.canvas, 0, 0, w, h)
  let rgba = ''
  for (let i = 0; i < pixels.length; i += 32768) rgba += String.fromCharCode(...pixels.subarray(i, i + 32768))
  return { rgba: btoa(rgba), png: paper.toDataURL('image/png') }
}

async function inPictures(browser: Browser, report: Report, step: Step): Promise<void> {
  const began = Date.now()
  const page = await open(browser, report, '&debug')
  await step('pictures', async () => {
    await page.waitForFunction(() => window.stillfall !== undefined || document.body.dataset.error === '1')
    if (await data(page, 'error')) throw Error(await wordsOf(page))
    console.log(`${report.name} ready at ${((Date.now() - began) / 1000).toFixed(1)}s`)
    for (const [name, scene, at] of MOMENTS) {
      const { rgba, png } = await page.evaluate(take, [scene, at] as const)
      const image = Buffer.from(png.slice(png.indexOf(',') + 1), 'base64')
      writeFileSync(`${out}/${report.name}-${name}.png`, image)
      report.moments.set(name, { rgba: Buffer.from(rgba, 'base64'), image })
      console.log(`${report.name} ${name} taken at ${((Date.now() - began) / 1000).toFixed(1)}s`)
    }
    return `${report.moments.size}`
  })
  await leave(page, report)
}

async function visit(visitor: Visitor): Promise<Report> {
  const browser = await launch([], visitor.make)
  const report: Report = {
    ...visitor,
    version: browser.version(),
    cells: new Map(),
    problems: [],
    warnings: new Map(),
    moments: new Map(),
  }
  const step = stepper(report)
  const work = { hand: byHand, itself: byItself, lost: unplugged, pictures: inPictures }
  try {
    for (const [name, pass] of Object.entries(work)) if (passes.includes(name)) await pass(browser, report, step)
  } catch (e) {
    report.problems.push(messageOf(e))
  } finally {
    await browser.close()
  }
  return report
}

mkdirSync(out, { recursive: true })
const server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } })
const address = server.resolvedUrls?.local[0] ?? ''
const reports: Report[] = []
try {
  for (const visitor of visitors) reports.push(await visit(visitor))
  const [first, ...others] = reports
  for (const other of others)
    for (const [name, picture] of other.moments) {
      const model = first.moments.get(name)
      if (!model) continue
      const d = apart(model, picture)
      console.log(`${other.name} ${name} against ${first.name}: ${told(d)}`)
      if (far(d)) other.problems.push(`picture ${name}: ${told(d)}`)
    }
  const all = reports.flatMap((r) =>
    [...r.moments].map(([name, p]): [string, Buffer] => [`${r.name} ${name}`, p.image]),
  )
  if (all.length) {
    const browser = await launch([], 'chromium')
    await sheet(browser, all, `${out}/sheet.jpg`, MOMENTS.length)
    await browser.close()
  }
} finally {
  await server.close()
}
for (const r of reports) {
  for (const [text, times] of r.warnings) console.log(`${r.name} warns ${times} x ${text}`)
  for (const text of new Set(r.problems)) console.log(`${r.name} FAILS ${text}`)
}
console.log(
  rows(
    reports.map((r) => ({
      browser: `${r.name} ${r.version}`,
      ...Object.fromEntries(r.cells),
      warnings: String(r.warnings.size),
      errors: String(new Set(r.problems).size),
    })),
  ),
)
process.exit(reports.some((r) => r.problems.length > 0) ? 1 : 0)
