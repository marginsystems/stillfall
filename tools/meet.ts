import assert from 'node:assert/strict'
import { preview } from 'vite'
import { launch, sheet } from './bench.ts'
import { createRecord, data, loaded, open, until } from './visitors.ts'
import type { Visitor } from './visitors.ts'

interface Match {
  people: number
  friends: boolean
  fighters: number
}

const [server = '', out = 'shots/meet', size = '1280x720'] = process.argv.slice(2)
assert.ok(server, 'two friends need the address of a match server on this computer')
const [width, height] = size.split('x').map(Number)
const { shots, say, shoot } = createRecord(out)

async function matches(): Promise<Match[]> {
  const health = (await (await fetch(new URL('/healthz', server.replace(/^ws/, 'http')))).json()) as {
    match: { matches: Match[] }
  }
  return health.match.matches
}

async function settled(what: string, is: () => Promise<boolean>, seconds = 12): Promise<void> {
  const end = Date.now() + seconds * 1000
  while (!(await is())) {
    assert.ok(Date.now() < end, `${what}: this did not happen`)
    await new Promise((done) => setTimeout(done, 100))
  }
  say(what)
}

const words = async ({ page }: Visitor, id: string): Promise<string> =>
  (await page.locator(`#${id} .now`).allTextContents()).join(': ')
const copied = ({ page }: Visitor): Promise<string> => page.evaluate(() => navigator.clipboard.readText())
const friends = async (): Promise<Match | undefined> => (await matches()).find((match) => match.friends)
const play = async (visitor: Visitor, button: string): Promise<void> => {
  await visitor.page.click(button)
  await until(visitor, 'body[data-screen="play"]')
  assert.equal(await data(visitor, 'live'), '1', `${visitor.name} is in the live match`)
}

await settled(
  'nobody else is on the server',
  async () => (await matches()).every(({ people, friends: theirs }) => people === 0 && !theirs),
  45,
)
const site = await preview({ logLevel: 'error', preview: { port: 4422, host: '127.0.0.1' } })
const address = site.resolvedUrls?.local[0] ?? assert.fail('the preview has an address')
const browser = await launch()
const visitors: Visitor[] = []
try {
  const own = `${address}?mute&server=${encodeURIComponent(server)}`
  const ana = await open(browser, `${own}&as=Ana`, { name: 'Ana', width, height })
  visitors.push(ana)
  await ana.page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await loaded(ana)
  await ana.page.waitForTimeout(1800)
  await shoot(ana, 'title')
  await ana.page.click('#title [data-invite]')
  await settled(
    'Ana has a match of her own',
    async () => (await words(ana, 'sign')) === 'Your match: Nobody else is here yet',
  )
  const link = await copied(ana)
  assert.match(link, /[?&]room=[2-9a-km-np-z]{8}$/)
  assert.ok(ana.page.url().includes(new URL(link).searchParams.get('room') ?? '?'), 'a reload leads back')
  await ana.page.waitForTimeout(500)
  await shoot(ana, 'link copied')

  const ben = await open(browser, `${link}&as=Ben`, { name: 'Ben', width, height })
  visitors.push(ben)
  await settled(
    'Ben sees whose match it is',
    async () => (await words(ben, 'guest')) === "Ana's match: Ana is waiting for you",
  )
  assert.equal(await data(ben, 'screen'), 'load', 'while his game still loads')
  await shoot(ben, 'loading')
  await settled('Ana sees Ben coming', async () => (await words(ana, 'sign')) === 'Your match: Ben is on the way')
  await play(ana, '#go')
  await loaded(ben)
  await settled('Ben sees Ana playing', async () => (await words(ben, 'sign')) === "Ana's match: Ana is playing")
  await ben.page.waitForTimeout(1500)
  await shoot(ben, 'title')
  await play(ben, '#go')
  await settled('both are in the same match', async () => (await friends())?.people === 2)
  await ben.page.keyboard.down('Tab')
  await ben.page.waitForTimeout(700)
  await shoot(ben, 'board')
  await ben.page.keyboard.up('Tab')

  await ana.page.keyboard.press('Escape')
  await until(ana, 'body[data-screen="pause"]')
  await ana.page.click('#pause .friends [role="radio"]:nth-of-type(3)')
  await ana.page.waitForTimeout(700)
  await shoot(ana, 'just friends')
  await play(ana, '#resume')
  await settled('the bots have gone', async () => (await friends())?.fighters === 2, 60)
  await ben.page.keyboard.press('Escape')
  await until(ben, 'body[data-screen="pause"]')
  await ben.page.click('#pause .friends .plain')
  await settled('Ben leaves, and Ana waits for friends', async () => (await friends())?.people === 1)
  await ana.page.waitForTimeout(1500)
  await shoot(ana, 'waiting')
  await ana.page.evaluate(() => navigator.clipboard.writeText('nothing'))
  await ana.page.keyboard.press('KeyK')
  await settled('one key copies the link again', async () => (await copied(ana)) === link)
  await shoot(ana, 'copied again')

  await ana.page.keyboard.press('Escape')
  await until(ana, 'body[data-screen="pause"]')
  await ana.page.click('#pause .friends .plain')
  await play(ana, '#resume')
  await settled('Ana is back in the open match', async () => {
    const seated = (await matches()).filter(({ people }) => people > 0)
    return seated.length === 1 && seated[0].people === 1 && !seated[0].friends
  })
  assert.equal(await data(ana, 'live'), '1', 'the only person with a place is Ana')
  await ana.page.waitForTimeout(600)
  await shoot(ana, 'open match')
  for (const { name, problems } of visitors) assert.deepEqual(problems, [], `${name} saw problems`)
  say('done')
} finally {
  if (shots.length) await sheet(browser, shots, `${out}/sheet.jpg`, 3)
  await browser.close()
  await site.close()
}
