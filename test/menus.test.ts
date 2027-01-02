import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { defaultBinds, isBound, rebind } from '../src/binds.ts'
import { ago, isNews, NOTES } from '../src/game/notes.ts'
import { offerCommunity } from '../src/ui/sheets.ts'
import { createNotice, KEY, REMIND, STAY } from '../src/ui/update.ts'

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the title, pause and match over screens each offer one Discord button beside feedback', () => {
  const page = read('index.html')
  for (const name of ['title', 'pause', 'over']) {
    const screen = page.split(`<section id="${name}"`)[1].split('</section>')[0]
    assert.match(screen, /data-feedback>Send feedback/)
    assert.equal(screen.match(/data-discord hidden/g)?.length, 1)
    assert.match(screen, /<svg aria-hidden="true"[^>]*><use href="#discord-mark" \/><\/svg>\s*Join our Discord/)
  }
})

interface LinkButton {
  hidden: boolean
  onclick: (() => unknown) | null
}

test('only available actions show up and a press calls the arcade once, straight away', (t) => {
  const buttons = (): LinkButton[] => Array.from({ length: 3 }, () => ({ hidden: true, onclick: null }))
  const notes = buttons()
  const invites = buttons()
  const groups = new Map([
    ['[data-feedback]', notes],
    ['[data-discord]', invites],
  ])
  Object.assign(globalThis, { document: { querySelectorAll: (key: string) => groups.get(key) ?? [] } })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document')
  })
  const calls: string[] = []
  const feedback = { open: () => calls.push('feedback') }
  const discord = { open: () => calls.push('discord') }
  offerCommunity({ feedback })
  assert.ok(notes.every((button) => !button.hidden))
  assert.ok(invites.every((button) => button.hidden && !button.onclick))
  offerCommunity({ discord })
  assert.ok(notes.every((button) => button.hidden && !button.onclick))
  assert.ok(invites.every((button) => !button.hidden))
  offerCommunity({ feedback, discord })
  assert.deepEqual(calls, [])
  for (const button of [...invites, ...notes]) button.onclick?.()
  assert.deepEqual(calls, ['discord', 'discord', 'discord', 'feedback', 'feedback', 'feedback'])
  offerCommunity(undefined)
  assert.ok([...invites, ...notes].every((button) => button.hidden && !button.onclick))
})

interface Bench {
  notice: ReturnType<typeof createNotice>
  seen: boolean[]
  pass: (seconds: number) => void
}

interface Timer {
  at: number
  run: () => void
}

function bench(): Bench {
  const seen: boolean[] = []
  let now = 0
  let timers: Timer[] = []
  const notice = createNotice(
    (on) => seen.push(on),
    (seconds, run) => {
      const mine = { at: now + seconds, run }
      timers.push(mine)
      return () => {
        timers = timers.filter((t) => t !== mine)
      }
    },
  )
  return {
    notice,
    seen,
    pass: (seconds) => {
      now += seconds
      const due = timers.filter((t) => t.at <= now)
      timers = timers.filter((t) => t.at > now)
      for (const { run } of due) run()
    },
  }
}

test('nobody hears of a version before it is there', () => {
  const { notice, seen } = bench()
  notice.fight(true)
  notice.remind()
  notice.fight(false)
  assert.deepEqual(seen, [])
})

test('in a fight the notice stays long enough to read, goes, and comes back at every death', () => {
  const { notice, seen, pass } = bench()
  notice.fight(true)
  notice.ready()
  pass(STAY - 1)
  assert.deepEqual(seen, [true])
  pass(1)
  assert.deepEqual(seen, [true, false])
  notice.remind()
  pass(REMIND)
  assert.deepEqual(seen, [true, false, true, false])
})

test('in the menus the notice stays until somebody takes it', () => {
  const { notice, pass } = bench()
  notice.ready()
  pass(600)
  assert.equal(notice.shown, true)
  notice.fight(true)
  pass(REMIND)
  assert.equal(notice.shown, false)
  notice.fight(false)
  pass(600)
  assert.equal(notice.shown, true)
})

test('the key that loads a new version is free until a player gives it to something else', () => {
  const binds = defaultBinds()
  assert.equal(isBound(binds, KEY), false)
  assert.equal(isBound(rebind(binds, 'reload', 1, KEY), KEY), true)
})

test('the style sheet hides nothing that a spring fades in', () => {
  const css = read('src/style.css')
  const hiding = [...css.matchAll(/([^{}]+)\{[^{}]*?\n\s*opacity: 0;/g)].flatMap(([, rule]) =>
    rule.split(',').map((one) => one.trim()),
  )
  const meant = /::(after|before)|\[inert\]|\[aria-disabled|^#hud$|^from$|^\.bust \.grade$/
  assert.deepEqual(
    hiding.filter((one) => !meant.test(one)),
    [],
  )
})

test('a patch note says how long ago it came', () => {
  const at = '2027-01-02T18:23:00Z'
  const after = (minutes: number): string => ago(at, Date.parse(at) + minutes * 60_000)
  const day = 60 * 24
  assert.deepEqual([0, 1, 59, 60, 239, 240, day, day * 6, day * 14, day * 31, day * 800].map(after), [
    'just now',
    '1 minute ago',
    '59 minutes ago',
    '1 hour ago',
    '3 hours ago',
    '4 hours ago',
    '1 day ago',
    '6 days ago',
    '2 weeks ago',
    '1 month ago',
    '2 years ago',
  ])
  assert.equal(ago(at, Date.parse(at) - 5000), 'just now')
})

test('the newest patch note is first, and only people who have been here hear of it', () => {
  const times = NOTES.map(({ at }) => Date.parse(at))
  assert.ok(times.every((t, i) => t > 0 && (i === 0 || t < times[i - 1])))
  assert.equal(new Set(NOTES.map(({ version }) => version)).size, NOTES.length)
  assert.equal(isNews('', true), true)
  assert.equal(isNews(NOTES[0].version, true), false)
  assert.equal(isNews('', false), false)
})
