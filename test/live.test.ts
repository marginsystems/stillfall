import assert from 'node:assert/strict'
import test from 'node:test'
import { trialSession } from '../src/game/arcade.ts'
import { createOnline } from '../src/game/online.ts'
import type { Online } from '../src/game/online.ts'
import { createHost } from '../src/net/host.ts'
import type { Seat } from '../src/net/host.ts'
import type { Ears, Session } from '../src/net/link.ts'
import { createMirror } from '../src/net/mirror.ts'
import { createArena, enter } from '../src/sim/arena.ts'
import type { Arena } from '../src/sim/arena.ts'
import { idle } from '../src/sim/player.ts'
import { createWorld } from '../src/sim/world.ts'
import { loadGround } from '../tools/net-rig.ts'
import { signText } from '../src/ui/live.ts'
import { leadOf, nextRound, ordinal, redeploy, secondsLeft, sidesOf, verdict } from '../src/view/hud/race.ts'

const ground = loadGround()
const breathe = (): Promise<void> => new Promise((done) => setImmediate(done))

interface Table {
  online: Online
  session: () => Promise<Session | null>
  said: string[]
  ears: Ears | null
  changes: number
  rested: number
  answers: boolean[]
  pass(seconds: number, each?: () => void): Promise<void>
  tell(message: object): void
}

function table(session: Session | null): Table {
  let now = 0
  let jobs: { at: number; run: () => void }[] = []
  const t: Table = {
    session: () => Promise.resolve(session),
    said: [],
    ears: null,
    changes: 0,
    rested: 0,
    answers: [],
    online: createOnline({
      session: () => t.session(),
      dial(_address, ears) {
        t.ears = ears
        return {
          send: (data) => void (typeof data === 'string' && t.said.push((JSON.parse(data) as { t: string }).t)),
          close: () => undefined,
        }
      },
      after(seconds, run) {
        const job = { at: now + seconds, run }
        jobs.push(job)
        return () => void (jobs = jobs.filter((j) => j !== job))
      },
      now: () => now,
      change: () => void t.changes++,
      heard: (told) => void (told.t === 'rest' && t.rested++),
      wishes: () => ({}),
    }),
    tell: (message) => t.ears?.text(JSON.stringify(message)),
    async pass(seconds, each) {
      for (const end = now + seconds; now < end; now += 1 / 60) {
        const due = jobs.filter((j) => j.at <= now)
        jobs = jobs.filter((j) => j.at > now)
        for (const j of due) j.run()
        if (due.length) await breathe()
        each?.()
        t.online.watch()
      }
    },
  }
  return t
}

async function reached(): Promise<Table> {
  const t = table({ server: 'wss://rt.test/v1/stillfall', ticket: 'dev:Ana' })
  t.online.settle(ground)
  t.online.start()
  await breathe()
  t.ears?.open()
  return t
}

const join = (t: Table): void => t.online.enter((there) => void t.answers.push(there))

test('one press joins the running match as soon as the own person stands in the town', async () => {
  const t = await reached()
  t.tell({ t: 'welcome', people: 3 })
  assert.equal(t.online.open, true)
  assert.equal(t.online.people, 3)
  const host = createHost(ground, 3)
  join(t)
  assert.deepEqual(t.said, ['hello', 'join'])
  await t.pass(0.3, () => void host.step())
  assert.deepEqual(t.answers, [])
  host.enter('Ana', 1, (bytes) => t.ears?.bytes(bytes))
  await t.pass(0.3, () => void host.step())
  assert.deepEqual(t.answers, [true])
  assert.equal(t.online.mirror?.world.player.alive, true)
})

test('a server that can move people to another match is waited for before the own person counts', async () => {
  const t = await reached()
  t.tell({ t: 'welcome', people: 1, friends: true })
  const [open, friends] = [createHost(ground, 3), createHost(ground, 8)]
  for (let i = 0; i < 900; i++) open.step()
  const step = (): void => {
    for (const host of [open, friends]) host.step()
  }
  const send = (bytes: Uint8Array): void => t.ears?.bytes(bytes)
  const answer = (): void => {
    t.tell({ t: 'place' })
    t.tell({ t: 'wear', outfit: {}, rifle: 'carbine' })
  }
  const first = open.enter('Ana', 1, send)
  join(t)
  await t.pass(0.2, step)
  assert.deepEqual(t.answers, [])
  answer()
  await t.pass(0.2, step)
  assert.deepEqual(t.answers, [true])
  t.online.rest()
  join(t)
  await t.pass(0.2, step)
  assert.deepEqual(t.answers, [true], 'the picture of the old match is no answer')
  open.leave(first)
  const second = friends.enter('Ana', 2, send)
  answer()
  await t.pass(0.2, step)
  assert.deepEqual(t.answers, [true, true])
  assert.equal(t.online.mirror?.world.player.id, second.actor.id)
  assert.ok(Math.abs((t.online.mirror?.world.clock ?? 0) - friends.arena.clock) < 0.2)
})

test('whoever joins while the board is up sees the board, from a place in the town', async () => {
  const t = await reached()
  t.tell({ t: 'welcome', people: 1 })
  const host = createHost(ground, 3)
  host.arena.over = true
  join(t)
  const { actor } = host.enter('Ana', 1, (bytes) => t.ears?.bytes(bytes))
  assert.equal(actor.alive, false)
  assert.ok(Math.hypot(...actor.pos) > 1)
  await t.pass(0.3, () => void host.step())
  assert.deepEqual(t.answers, [true])
  const { world } = t.online.mirror ?? assert.fail()
  assert.equal(world.over, true)
  assert.ok(Math.hypot(...world.player.pos) > 1)
})

test('a server that answers late leaves the visitor with the bots and is offered afterwards', async () => {
  const t = await reached()
  join(t)
  await t.pass(1.9)
  assert.deepEqual(t.answers, [])
  await t.pass(0.3)
  assert.deepEqual(t.answers, [false])
  const before = t.changes
  t.tell({ t: 'welcome', people: 1 })
  assert.equal(t.online.open, true)
  assert.ok(t.changes > before)
  assert.deepEqual(t.said, ['hello'], 'nobody joins a match they no longer wait for')
  await t.pass(3)
  assert.deepEqual(t.answers, [false])
})

test('without a server the main button starts the match against bots at once', async () => {
  const t = table(null)
  t.online.settle(ground)
  t.online.start()
  await breathe()
  assert.equal(t.online.standing, 'none')
  join(t)
  await t.pass(0.1)
  assert.deepEqual(t.answers, [false])
})

test('a sign-in hands over the new ticket, and a failed one leaves the match alone', async () => {
  const t = await reached()
  t.tell({ t: 'welcome', people: 0 })
  t.session = () => Promise.reject(Error('offline'))
  await t.online.sign()
  assert.deepEqual(t.said, ['hello'])
  t.session = () => Promise.resolve({ server: 'wss://rt.test/v1/stillfall', ticket: 'dev:Ana' })
  await t.online.sign()
  assert.deepEqual(t.said, ['hello', 'account'])
  assert.equal(t.online.open, true)
})

test('what the server says about the own career is kept until the page is ready to show it', async () => {
  const t = await reached()
  assert.equal(t.online.me, null)
  t.tell({ t: 'welcome', people: 0 })
  t.tell({ t: 'me', points: 812, guest: false })
  assert.deepEqual(t.online.me, { t: 'me', points: 812, guest: false })
})

test('the server can send a quiet person to rest', async () => {
  const t = await reached()
  t.tell({ t: 'welcome', people: 0 })
  t.tell({ t: 'rest' })
  assert.equal(t.rested, 1)
})

test('a new seat after a long loss starts a new life in the copy', () => {
  let now = 0
  const host = createHost(ground, 9)
  const mirror = createMirror(
    ground,
    () => now,
    () => undefined,
  )
  const live = (seat: Seat, steps: number): void => {
    for (let i = 0; i < steps; i++) {
      now += 1 / 60
      host.step()
      mirror.step(idle(seat.actor.yaw, 0))
    }
  }
  const take = (bytes: Uint8Array): void => mirror.take(bytes)
  const first = host.enter('Ana', 1, take)
  live(first, 60)
  assert.equal(mirror.world.player.id, first.actor.id)
  host.leave(first)
  const second = host.enter('Ana', 2, take)
  live(second, 30)
  const { player } = mirror.world
  assert.equal(player.id, second.actor.id)
  assert.equal(player.alive, true)
  assert.ok(Math.hypot(player.pos[0] - second.actor.pos[0], player.pos[2] - second.actor.pos[2]) < 0.5)
})

test('the test address works on the own computer only', () => {
  const search = '?server=ws://127.0.0.1:8834/v1/stillfall&as=Ana'
  assert.deepEqual(trialSession(search, 'localhost'), { server: 'ws://127.0.0.1:8834/v1/stillfall', ticket: 'dev:Ana' })
  assert.equal(trialSession(search, 'games.example'), null)
  assert.equal(trialSession('', 'localhost'), null)
})

test('the sign on the title says what the main button will do', () => {
  const sign = (over: object): string =>
    signText({ open: false, people: 0, code: '', reaching: false, lost: false, friends: null, ...over }).join(' / ')
  assert.equal(sign({ open: true, people: 1 }), 'Live match / 1 player in it now')
  assert.equal(sign({ open: true, people: 4 }), 'Live match / 4 players in it now')
  assert.equal(sign({ open: true }), 'Live match / Always running, drop in')
  assert.equal(sign({ reaching: true }), 'Live match / Looking for it')
  assert.equal(sign({ lost: true }), 'Against bots / The live match is out of reach')
  assert.equal(sign({ code: 'version' }), 'New version / Reload the page for the live match')
  const friends = ["Ana's match", 'Ana is playing']
  assert.equal(sign({ open: true, people: 4, friends }), "Ana's match / Ana is playing")
  assert.equal(sign({ lost: true, friends }), 'Against bots / The live match is out of reach')
  assert.equal(sign({ code: 'version', friends }), 'New version / Reload the page for the live match')
  assert.equal(sign({}), ' / ')
})

function race(): Arena {
  const w = createArena(ground, 2)
  w.player = enter(w, 'Ana', 1)
  return w
}

test('the race names the own place and the best of the others', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12].map(ordinal), ['1ST', '2ND', '3RD', '4TH', '11TH', '12TH'])
  assert.deepEqual([20, 21, 22, 23, 111, 113].map(ordinal), ['20TH', '21ST', '22ND', '23RD', '111TH', '113TH'])
  const w = race()
  const [a, b] = w.actors.filter((x) => x !== w.player)
  assert.equal(sidesOf(w)[0].label, 'YOU ARE 1ST')
  assert.equal(leadOf(w), 'You are level at the top.')
  a.kills = 5
  b.kills = 2
  w.player.kills = 2
  assert.deepEqual(
    sidesOf(w).map((s) => s.kills),
    [2, 5],
  )
  assert.equal(sidesOf(w)[0].label, 'YOU ARE 2ND')
  w.player.deaths = 1
  assert.equal(sidesOf(w)[0].label, 'YOU ARE 3RD', 'the same order as on the board')
  w.player.deaths = 0
  assert.equal(sidesOf(w)[1].label, a.name.toUpperCase())
  assert.equal(leadOf(w), 'You are 3 behind.')
  assert.equal(verdict(w), `${a.name.toUpperCase()} WINS THE ROUND`)
  w.player.kills = 9
  assert.equal(leadOf(w), 'You lead by 4.')
  assert.equal(verdict(w), 'YOU WIN THE ROUND')
  a.kills = 9
  assert.equal(verdict(w), 'THE ROUND IS A DRAW', 'a tie at the top has no winner')
  a.kills = 5
  w.player.kills = 0
  b.kills = 5
  a.deaths = b.deaths = 1
  assert.equal(verdict(w), 'THE ROUND IS A DRAW')
})

test('a level score keeps its words in the match against bots', () => {
  assert.equal(leadOf(createWorld(ground, 1)), 'The score is level.')
})

test('after a fall the line counts down, then asks, and a finished round asks nothing', () => {
  const w = race()
  w.player.deadFor = 0.2
  assert.equal(redeploy(w), 'REDEPLOY IN 3')
  w.player.deadFor = 3.1
  assert.match(redeploy(w), /^CLICK OR JUMP TO REDEPLOY {2}· {2}4$/)
  w.over = true
  w.overFor = 2.5
  assert.equal(redeploy(w), '')
  assert.equal(nextRound(w), 'NEXT ROUND IN 6')
})

test('the clock counts up to the full second while a round runs, and stands at zero when its time is up', () => {
  const w = createWorld(ground, 1)
  w.clock = w.rules.length - 0.03
  assert.equal(secondsLeft(w), 1)
  w.over = true
  assert.equal(secondsLeft(w), 0)
  w.clock = w.rules.length - 139.5
  assert.equal(secondsLeft(w), 139)
})
