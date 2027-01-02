import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { FITTINGS } from '../../src/sim/fittings.ts'
import { levelOf } from '../../src/sim/ladder.ts'
import { watch } from '../bench.ts'
import { launch } from '../launch.ts'

const [size = '793x446', out = 'shots/armory-visit', points = '0'] = process.argv.slice(2)
const opens = (id: 'meridian' | 'openheart'): boolean => levelOf(Number(points)) >= FITTINGS[id].level
const chosen = opens('openheart') ? 'openheart' : opens('meridian') ? 'meridian' : null
const [width, height] = size.split('x').map(Number)
mkdirSync(out, { recursive: true })
const server = await preview({ logLevel: 'error', preview: { port: 4440, host: '127.0.0.1' } })
const browser = await launch()
const page = await browser.newPage({ viewport: { width, height } })
page.setDefaultTimeout(240000)
const problems = watch(page)
const began = Date.now()
const say = (line: string): void => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s ${line}`)
const shot = async (name: string): Promise<void> => {
  await page.screenshot({ path: `${out}/${name}.png` })
  say(name)
}
const active = (): Promise<string> =>
  page.evaluate(() => {
    const e = document.activeElement
    return e?.getAttribute('aria-label') ?? e?.textContent ?? ''
  })
const tabTo = async (word: string): Promise<void> => {
  for (let i = 0; i < 14; i++) {
    if ((await active()).startsWith(word)) return
    await page.keyboard.press('Tab')
  }
  assert.fail(`Tab never reached ${word}, last was ${await active()}`)
}
const screen = (name: string): Promise<unknown> =>
  page.waitForSelector(`body[data-screen="${name}"], body[data-error]`, { state: 'attached' })
const inArmory = page.locator('.armory[role=dialog]')

try {
  await page.addInitScript(
    (n) => localStorage.setItem('stillfall.progress', JSON.stringify({ points: n })),
    Number(points),
  )
  await page.goto(`${server.resolvedUrls?.local[0] ?? ''}?mute&seed=5`)
  await screen('title')
  await page.waitForTimeout(2600)
  await shot('1-title')
  const early = await page.evaluate(
    () => performance.getEntriesByType('resource').filter((r) => /armory|bench\.webp/.test(r.name)).length,
  )
  assert.equal(early, 0, 'the armory loaded before anybody opened it')

  await tabTo('Armory')
  await page.keyboard.press('Enter')
  await inArmory.waitFor({ state: 'visible' })
  await page.waitForTimeout(3000)
  await shot('2-from-title')
  console.log(await inArmory.ariaSnapshot())

  await tabTo('Scope')
  await page.keyboard.press('Enter')
  await tabTo(chosen ? 'Meridian' : 'Own sights')
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(3000)
  await shot('3-locked-by-keyboard')
  say(`said: ${await page.locator('.armory [role=status]').innerText()}`)
  const kept = await page.evaluate(() => localStorage.getItem('stillfall.outfit') ?? '')
  for (const id of ['meridian', 'openheart']) assert.equal(kept.includes(id), id === chosen, `kept: ${kept}`)
  await tabTo('Turn the weapon')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('+')

  await page.keyboard.press('Escape')
  await inArmory.waitFor({ state: 'hidden' })
  await page.locator('#title').waitFor({ state: 'visible' })
  await page.waitForTimeout(2000)
  await shot('4-title-again')
  say(`focus is on: ${await active()}`)

  await page.locator('#go').click()
  await screen('play')
  await page.keyboard.press('Digit2')
  await page.waitForTimeout(4000)
  await shot('5-in-hand')
  await page.keyboard.press('KeyP')
  await screen('pause')
  await page.locator('#pause [data-armory]').click()
  await inArmory.waitFor({ state: 'visible' })
  await page.waitForTimeout(3000)
  await shot('5-from-pause')
  await page.locator('.armory').getByRole('button', { name: 'Back' }).click()
  await page.locator('#pause').waitFor({ state: 'visible' })
  await page.waitForTimeout(2000)
  await shot('6-pause-again')
  await page.locator('#resume').click()
  await screen('play')
  await page.waitForTimeout(3000)
  await shot('7-game-again')
  assert.deepEqual(problems, [])
  say('the armory opens and closes from the title and the pause screen')
} catch (e) {
  await shot('failed')
  throw e
} finally {
  await browser.close()
  await server.close()
}
