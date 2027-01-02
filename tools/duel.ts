import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Browser, Frame, Page } from 'playwright-core'
import { preview } from 'vite'
import { sheet, watch } from './bench.ts'
import { launch } from './launch.ts'

const [target = 'local', server = '', out = 'shots/duel', size = '793x446', length = '40'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
assert.ok(server || target !== 'local', 'a local run needs the address of a match server')
const PATIENCE = 240_000
const began = Date.now()
const say = (line: string): void => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s ${line}`)
mkdirSync(out, { recursive: true })

interface Visitor {
  name: string
  page: Page
  frame: Frame
  problems: string[]
}

const shots: [string, Buffer][] = []

async function shoot({ name, page }: Visitor, what: string): Promise<void> {
  const label = `${String(shots.length + 1).padStart(2, '0')}-${name}-${what}`
  const image = await page.screenshot({ type: 'jpeg', quality: 88, timeout: PATIENCE })
  writeFileSync(`${out}/${label}.jpg`, image)
  shots.push([label, image])
}

const data = ({ frame }: Visitor, key: string): Promise<string> =>
  frame.evaluate((k) => document.body.dataset[k] ?? '', key)

const until = ({ frame }: Visitor, selector: string): Promise<unknown> =>
  frame.waitForSelector(selector, { state: 'attached', timeout: PATIENCE })

async function visit(browser: Browser, address: string, name: string, extra = ''): Promise<Visitor> {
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
  const own = server ? `?mute&server=${encodeURIComponent(server)}&as=${name}${extra}` : ''
  await page.goto(address + own)
  let frame: Frame | undefined
  while (!frame) {
    frame = target === 'local' ? page.mainFrame() : page.frames().find((f) => f.url().includes('/b/'))
    if (!frame) await page.waitForTimeout(250)
    assert.ok(Date.now() - began < PATIENCE, 'the game never appeared')
  }
  const visitor = { name, page, frame, problems }
  await until(visitor, 'body[data-screen="title"], body[data-screen="play"], body[data-error]')
  assert.equal(await data(visitor, 'error'), '')
  say(`${name} has loaded`)
  return visitor
}

const site =
  target === 'local' ? await preview({ logLevel: 'error', preview: { port: 4421, host: '127.0.0.1' } }) : null
const address = site ? (site.resolvedUrls?.local[0] ?? '') : target
assert.ok(address, 'the preview has an address')
const browser = await launch()
const visitors: Visitor[] = []
try {
  const anna = await visit(browser, address, 'Anna')
  visitors.push(anna)
  await anna.page.waitForTimeout(2200)
  await shoot(anna, 'title')
  say(`the sign says: ${(await anna.frame.textContent('#sign'))?.replace(/\s+/g, ' ') ?? ''}`)
  const bruno = await visit(browser, address, 'Bruno', server ? '&autoplay' : '')
  visitors.push(bruno)
  if (!server) await bruno.frame.click('#go')
  await until(bruno, 'body[data-screen="play"]')
  await anna.frame.click('#go')
  await until(anna, 'body[data-screen="play"]')
  await shoot(anna, 'joined')
  assert.equal(await data(anna, 'live'), '1', 'Anna is in the live match')
  assert.equal(await data(bruno, 'live'), '1', 'Bruno is in the live match')
  await anna.page.waitForTimeout(700)
  await shoot(anna, 'first look')
  await anna.page.keyboard.down('Tab')
  await anna.page.waitForTimeout(900)
  await shoot(anna, 'board')
  await anna.page.keyboard.up('Tab')
  const start = await data(anna, 'at')
  await anna.page.keyboard.down('KeyW')
  await anna.page.waitForTimeout(1200)
  await anna.page.keyboard.up('KeyW')
  say(`Anna walked from ${start} to ${await data(anna, 'at')}`)
  await anna.page.keyboard.press('KeyQ')
  await anna.page.waitForTimeout(700)
  await shoot(anna, 'stopped time')
  const end = Date.now() + Number(length) * 1000
  const seen = new Set<string>()
  const first = (what: string): boolean => !seen.has(what) && !!seen.add(what)
  while (Date.now() < end) {
    await bruno.page.waitForTimeout(900)
    if (shots.length < 30) await shoot(bruno, 'plays')
    if ((await data(anna, 'over')) === '1') {
      if (!first('round')) continue
      await anna.page.waitForTimeout(900)
      await shoot(anna, 'round over')
      await anna.page.waitForTimeout(7300)
      await shoot(anna, 'next round')
      await anna.page.waitForTimeout(900)
      await shoot(anna, 'next round runs')
    } else if ((await data(anna, 'alive')) === '0' && first('fall')) {
      await shoot(anna, 'fell')
      await anna.page.waitForTimeout(1300)
      await shoot(anna, 'may return')
      for (let i = 0; i < 20 && (await data(anna, 'alive')) === '0'; i++) {
        await anna.page.keyboard.press('Space')
        await anna.page.waitForTimeout(250)
      }
      assert.equal(await data(anna, 'alive'), '1', 'Anna is back in the match')
      await shoot(anna, 'returned')
    }
  }
  say(`seen: ${[...seen].join(', ') || 'neither a fall nor the end of a round'}`)
  await anna.page.keyboard.press('Escape')
  await anna.page.waitForTimeout(1200)
  await shoot(anna, 'pause')
  await anna.page.waitForTimeout(3200)
  await anna.frame.click('#resume')
  await until(anna, 'body[data-screen="play"]')
  await anna.page.waitForTimeout(600)
  await shoot(anna, 'back again')
  for (const v of visitors) assert.deepEqual(v.problems, [], `${v.name} saw problems`)
  say('done')
} finally {
  if (shots.length) await sheet(browser, shots, `${out}/sheet.jpg`, 4)
  await browser.close()
  await site?.close()
}
