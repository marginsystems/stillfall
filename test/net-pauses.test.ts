import assert from 'node:assert/strict'
import test from 'node:test'
import { loadGround, playOnline } from '../tools/net-rig.ts'
import { createHost } from '../src/net/host.ts'
import type { Host } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import type { Mirror } from '../src/net/mirror.ts'
import { hurt } from '../src/sim/combat.ts'
import { PLAIN } from '../src/sim/fittings.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, Controls, SimEvent } from '../src/sim/types.ts'
import { copy, dist } from '../src/sim/vec.ts'
import { place, STEP } from '../src/sim/world.ts'

interface Line {
  host: Host
  mirror: Mirror
  me: Actor
  now: number
  silent: boolean
  awake: boolean
  run(steps: number, c?: Partial<Controls>): SimEvent[]
}

function connect(seed = 4): Line {
  const host = createHost(loadGround(), seed)
  const held: Uint8Array[] = []
  const line: Line = {
    host,
    mirror: createMirror(
      loadGround(),
      () => line.now,
      (bytes) => void (line.silent || host.obey(seat, bytes)),
    ),
    get me() {
      return seat.actor
    },
    now: 0,
    silent: false,
    awake: true,
    run(steps, c = {}) {
      const out: SimEvent[] = []
      for (let i = 0; i < steps; i++) {
        line.now += STEP
        host.step()
        if (!line.silent) for (const bytes of held.splice(0)) line.mirror.take(bytes)
        const { yaw, pitch } = line.mirror.world.player
        if (line.awake) out.push(...line.mirror.step({ ...idle(yaw, pitch), ...c }))
      }
      return out
    },
  }
  const seat = host.enter('Ana', 1, (bytes) => held.push(bytes), { kit: PLAIN })
  line.run(60)
  return line
}

const drawn = ({ mirror }: Line, side: number): Actor | undefined => mirror.world.actors.find((a) => a.side === side)

const safe = (line: Line): void => {
  for (const a of line.host.arena.actors) a.shield = 1e4
}

test('somebody who fell and came back while the page slept is drawn again', () => {
  const line = connect()
  const { arena } = line.host
  const bot = arena.actors.find((a) => !a.human && a.alive && drawn(line, a.side)?.alive)
  assert.ok(bot)
  safe(line)
  line.awake = false
  bot.shield = 0
  hurt(arena, bot, undefined, 999, 'chest', copy(bot.pos), [0, 0, -1], 'blast')
  line.run(270)
  assert.equal(bot.alive, true)
  safe(line)
  line.awake = true
  line.run(30)
  assert.equal(drawn(line, bot.side)?.alive, true)
})

test('after a pause the page tells who fell, without the noise of the fights it missed', () => {
  for (const pause of ['silent', 'awake'] as const) {
    const line = connect()
    const { arena } = line.host
    line.run(60)
    line[pause] = pause === 'silent'
    line.run(60)
    const bot = arena.actors.find((a) => !a.human && a.alive)
    assert.ok(bot)
    bot.shield = 0
    hurt(arena, bot, undefined, 999, 'chest', copy(bot.pos), [0, 0, -1], 'blast')
    line.run(300)
    line[pause] = pause !== 'silent'
    const events = line.run(1)
    const loud = events.filter((e) => ['shot', 'hit', 'clank', 'throw', 'explode'].includes(e.type))
    assert.ok(loud.length < 12, `${loud.length} at once after the page was not ${pause}`)
    assert.ok(line.mirror.world.feed.some((k) => k.victim % 256 === bot.id))
  }
})

test('a page that hears nothing holds still instead of running ahead', () => {
  const line = connect()
  const { player } = line.mirror.world
  const street: Vec3 = copy(line.host.arena.level.opening.at)
  safe(line)
  place(line.host.arena, line.me, { at: street, yaw: line.host.arena.level.opening.yaw, team: 1 })
  safe(line)
  line.run(30)
  const ahead = { forward: 1, sprint: true }
  line.run(40, ahead)
  line.silent = true
  const before = copy(player.pos)
  line.run(180, ahead)
  const far = dist(before, player.pos)
  assert.ok(far > 1 && far < 4.5, `${far} m in three seconds without a word`)
  line.silent = false
  line.run(4, ahead)
  const there = copy(player.pos)
  line.run(20, ahead)
  assert.ok(dist(there, player.pos) > 1, 'the page does not go on')
})

test('a round that meets another counts when the server says so, not before', () => {
  const line = connect()
  const w = line.mirror.world
  Object.assign(w, { slow: 1, slowing: true, charge: 1 })
  const { player } = w
  Object.assign(player, { draw: 1, cool: 0, slot: 1 })
  line.mirror.step(idle(player.yaw, 0))
  const mine = w.bullets.length
  Object.assign(player, { draw: 1, cool: 0 })
  const [x, y, z] = player.pos
  const ahead: Vec3 = [x - Math.sin(player.yaw) * 2, y + 1.64, z - Math.cos(player.yaw) * 2]
  w.bullets.push({
    id: 1,
    owner: 999,
    team: 1,
    side: 999,
    weapon: 'carbine',
    pos: ahead,
    prev: ahead,
    vel: [0, 0, 0.001],
    from: ahead,
    age: 0,
    travelled: 0,
    pierce: 0,
    passed: -1,
    glass: false,
    scoped: false,
    slowed: false,
    hero: false,
    whizzed: true,
    dead: false,
  })
  const events = line.mirror.step({ ...idle(player.yaw, 0), fire: true })
  assert.ok(events.some((e) => e.type === 'shot' && e.id === player.id))
  assert.deepEqual(
    events.filter((e) => e.type === 'clash' || e.type === 'score'),
    [],
  )
  assert.ok(w.bullets.length > mine)
})

test('the others go on along their way while a picture is late', () => {
  const line = connect()
  const { arena } = line.host
  const gaps: number[] = []
  for (let round = 0; round < 30; round++) {
    line.run(24)
    safe(line)
    const { player } = line.mirror.world
    const last = arena.tick
    let there = new Map<number, Vec3>()
    line.silent = true
    while ((line.mirror.world.beat ?? last) < last + 6) {
      line.run(1)
      if (arena.tick === last + 6) there = new Map(arena.actors.map((a) => [a.side, copy(a.pos)]))
    }
    line.silent = false
    for (const a of line.mirror.world.actors) {
      const was = there.get(a.side)
      if (a !== player && a.alive && was && Math.hypot(a.vel[0], a.vel[2]) > 3) gaps.push(dist(was, a.pos))
    }
  }
  const usual = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
  assert.ok(gaps.length > 20, `${gaps.length} on their way`)
  assert.ok(usual < 0.2, `${usual} m from where they were`)
})

test('a line that stands still costs the moment, not the rest of the match', () => {
  const still = { from: 8, every: 12, lasts: 1.5 }
  const { visitors } = playOnline({ rtt: 0.04, jitter: 0.006, loss: 0, still }, 2, 40)
  for (const v of visitors) {
    assert.ok(Math.max(...v.waits.slice(-60)) <= 3, `${Math.max(...v.waits.slice(-60))} orders wait`)
    assert.ok(Math.max(...v.jumps) < 4, `thrown back by ${Math.max(...v.jumps)} m`)
  }
})
