import assert from 'node:assert/strict'
import test from 'node:test'
import { createLink } from '../src/net/link.ts'
import type { Ears, Link, Session } from '../src/net/link.ts'
import type { Told } from '../src/net/messages.ts'

interface Desk {
  link: Link
  sent: string[]
  ears: Ears[]
  closed: number
  session: Session | null
  heard: (told: Told) => void
  pass(seconds: number): Promise<void>
}

const settle = (): Promise<void> => new Promise((done) => setImmediate(done))

function desk(): Desk {
  let now = 0
  let jobs: { at: number; run: () => void }[] = []
  const d: Desk = {
    sent: [],
    ears: [],
    closed: 0,
    session: { server: 'wss://rt.test/v1/stillfall', ticket: 'dev:Ana' },
    heard: () => undefined,
    link: createLink({
      session: () => Promise.resolve(d.session),
      dial(_address, ears) {
        d.ears.push(ears)
        return {
          send: (data) => void d.sent.push(typeof data === 'string' ? data : 'bytes'),
          close: () => void d.closed++,
        }
      },
      after(seconds, run) {
        const job = { at: now + seconds, run }
        jobs.push(job)
        return () => void (jobs = jobs.filter((j) => j !== job))
      },
      now: () => now,
      bytes: () => undefined,
      text: (told) => d.heard(told),
      change: () => undefined,
      wishes: () => ({ solo: 12 }),
    }),
    async pass(seconds) {
      const end = now + seconds
      for (;;) {
        const next = jobs.filter((j) => j.at <= end).sort((a, b) => a.at - b.at)[0]
        if (!next) break
        now = next.at
        jobs = jobs.filter((j) => j !== next)
        next.run()
        await settle()
      }
      now = end
    },
  }
  return d
}

async function opened(): Promise<Desk> {
  const d = desk()
  d.link.start()
  await settle()
  d.ears[0].open()
  d.ears[0].text('{"t":"welcome","people":2}')
  return d
}

test('a page without a server stays offline', async () => {
  const d = desk()
  d.session = null
  d.link.start()
  assert.equal(d.link.standing, 'reaching')
  await settle()
  assert.equal(d.link.standing, 'none')
  await d.pass(60)
  assert.equal(d.ears.length, 0)
})

test('the line opens with a ticket, joins on demand and measures the way', async () => {
  const d = await opened()
  assert.equal(d.link.standing, 'open')
  assert.match(d.sent[0], /"ticket":"dev:Ana"/)
  d.link.join()
  assert.equal(d.sent.at(-1), '{"t":"join","solo":12}')
  await d.pass(2)
  assert.match(d.sent.at(-1) ?? '', /"ping"/)
  d.ears[0].text('{"t":"pong","at":1900}')
  assert.ok(Math.abs(d.link.trip - 0.1) < 1e-9)
  d.link.send(new Uint8Array([1]))
  assert.equal(d.sent.at(-1), 'bytes')
})

test('a lost line is picked up again and takes its place in the match back', async () => {
  const d = await opened()
  d.link.join()
  d.ears[0].closed()
  assert.equal(d.link.standing, 'lost')
  await d.pass(0.5)
  assert.equal(d.ears.length, 2)
  d.ears[1].open()
  d.ears[0].text('{"t":"welcome","people":2}')
  assert.equal(d.link.standing, 'lost')
  d.ears[1].text('{"t":"welcome","people":2}')
  assert.equal(d.link.standing, 'open')
  assert.equal(d.sent.at(-1), '{"t":"join","solo":12}')
})

test('a line that says nothing is given up, and the waits between tries grow', async () => {
  const d = await opened()
  await d.pass(10)
  assert.equal(d.link.standing, 'lost')
  await d.pass(60)
  const tries = d.ears.length
  assert.ok(tries > 4 && tries < 12, `${tries} tries`)
  d.session = null
  await d.pass(20)
  assert.equal(d.link.standing, 'lost')
  d.session = { server: 'wss://rt.test/v1/stillfall', ticket: 'dev:Ana' }
  await d.pass(7)
  assert.ok(d.ears.length > tries)
})

test('a player with an old build is told so and not asked again', async () => {
  const d = await opened()
  d.ears[0].text('{"t":"refused","code":"version"}')
  d.ears[0].closed()
  assert.equal(d.link.standing, 'refused')
  assert.equal(d.link.code, 'version')
  await d.pass(120)
  assert.equal(d.ears.length, 1)
  d.link.start()
  await settle()
  assert.equal(d.ears.length, 2)
})

test('what the page says to a welcome comes before its wish for a place', async () => {
  const d = desk()
  d.heard = (told) => void (told.t === 'welcome' && d.link.friends({ code: 'k7m3p9qx' }))
  d.link.start()
  await settle()
  d.link.join()
  d.ears[0].open()
  d.ears[0].text('{"t":"welcome","people":2,"friends":true}')
  assert.deepEqual(
    d.sent.map((text) => (JSON.parse(text) as { t: string }).t),
    ['hello', 'friends', 'join'],
  )
  assert.equal(d.sent[1], '{"t":"friends","code":"k7m3p9qx"}')
})
