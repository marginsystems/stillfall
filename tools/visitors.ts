import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Browser, Frame, Page } from 'playwright-core'
import { watch } from './bench.ts'

const PATIENCE = 240_000

export interface Visitor {
  name: string
  page: Page
  frame: Frame
  problems: string[]
}

interface Record {
  shots: [string, Buffer][]
  say: (line: string) => void
  shoot: (visitor: Pick<Visitor, 'name' | 'page'>, what: string) => Promise<void>
}

interface Wanted {
  name: string
  width: number
  height: number
  framed?: boolean
}

export function createRecord(out: string): Record {
  const began = Date.now()
  const shots: [string, Buffer][] = []
  mkdirSync(out, { recursive: true })
  return {
    shots,
    say: (line) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s ${line}`),
    async shoot({ name, page }, what) {
      const label = `${String(shots.length + 1).padStart(2, '0')}-${name}-${what}`
      const image = await page.screenshot({ type: 'jpeg', quality: 88, timeout: PATIENCE })
      writeFileSync(`${out}/${label}.jpg`, image)
      shots.push([label, image])
    },
  }
}

export const data = ({ frame }: Visitor, key: string): Promise<string> =>
  frame.evaluate((k) => document.body.dataset[k] ?? '', key)

export const until = ({ frame }: Visitor, selector: string): Promise<unknown> =>
  frame.waitForSelector(selector, { state: 'attached', timeout: PATIENCE })

export async function open(
  browser: Browser,
  address: string,
  { name, width, height, framed = false }: Wanted,
): Promise<Visitor> {
  const began = Date.now()
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  await page.addInitScript(() => {
    try {
      localStorage.setItem('stillfall.settings', '{"sound":false}')
    } catch {
      return
    }
  })
  page.setDefaultTimeout(PATIENCE)
  const problems = watch(page)
  await page.goto(address, { waitUntil: framed ? 'load' : 'commit' })
  let frame: Frame | undefined
  while (!frame) {
    frame = framed ? page.frames().find((f) => f.url().includes('/b/')) : page.mainFrame()
    if (!frame) await page.waitForTimeout(250)
    assert.ok(Date.now() - began < PATIENCE, 'the game never appeared')
  }
  return { name, page, frame, problems }
}

export async function loaded(visitor: Visitor): Promise<void> {
  await until(visitor, 'body[data-screen="title"], body[data-screen="play"], body[data-error]')
  assert.equal(await data(visitor, 'error'), '')
}
