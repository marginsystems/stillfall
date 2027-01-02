import { mkdirSync, writeFileSync } from 'node:fs'
import type { Browser, Page } from 'playwright-core'
import { preview } from 'vite'
import type {} from '../src/game/debug.ts'
import { sheet, watch } from './bench.ts'
import { launch } from './launch.ts'

export interface Harness {
  browser: Browser
  page: Page
  problems: string[]
  run<T>(body: string): Promise<T>
  shot(name: string, fps?: number): Promise<void>
  grab(fps?: number): Promise<Buffer>
  close(): Promise<void>
}

export async function harness(out: string, width = 1280, height = 720, query = ''): Promise<Harness> {
  mkdirSync(out, { recursive: true })
  const server = await preview({
    logLevel: 'error',
    build: { outDir: process.env.DIST ?? 'dist' },
    preview: { port: 4500, host: '127.0.0.1' },
  })
  const url = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4500/'
  const browser = await launch()
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  page.setDefaultTimeout(600000)
  const problems = watch(page)
  const t0 = Date.now()
  await page.goto(`${url}?debug&mute&seed=5${query}`)
  await page.waitForFunction(() => window.stillfall !== undefined || document.body.dataset.error === '1')
  if (!(await page.evaluate(() => !!window.stillfall))) throw Error(await page.innerText('#status'))
  console.log(`loaded in ${Date.now() - t0}ms`)
  await page.evaluate(() => window.stillfall?.hold(true))
  const taken: [string, Buffer][] = []
  const grab = async (fps = 60): Promise<Buffer> => {
    const data = await page.evaluate((f) => window.stillfall?.frame(f) ?? '', fps)
    return Buffer.from(data.slice(data.indexOf(',') + 1), 'base64')
  }
  return {
    browser,
    page,
    problems,
    run: <T>(body: string) =>
      page.evaluate<T>(`((h, g, s) => { ${body} })(window.stillfall, window.stillfall.game, window.stillfall.staging)`),
    grab,
    async shot(name, fps) {
      const img = await grab(fps)
      writeFileSync(`${out}/${name}.jpg`, img)
      taken.push([name, img])
      console.log(name)
    },
    async close() {
      await sheet(browser, taken, `${out}/sheet.jpg`)
      await browser.close()
      await server.close()
    },
  }
}
