import assert from 'node:assert/strict'
import type { Browser } from 'playwright-core'
import { preview } from 'vite'
import { launch, sheet } from './bench.ts'
import { createRecord, data, loaded, open, until } from './visitors.ts'
import type { Visitor } from './visitors.ts'

const [target = 'local', server = '', out = 'shots/duel', size = '793x446', length = '40'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
assert.ok(server || target !== 'local', 'a local run needs the address of a match server')
const { shots, say, shoot } = createRecord(out)

async function visit(browser: Browser, address: string, name: string, extra = ''): Promise<Visitor> {
  const own = server ? `?mute&server=${encodeURIComponent(server)}&as=${name}${extra}` : ''
  const visitor = await open(browser, address + own, { name, width, height, framed: target !== 'local' })
  await loaded(visitor)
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
