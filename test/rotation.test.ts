import assert from 'node:assert/strict'
import test from 'node:test'
import { createRotation } from '../src/game/rotation.ts'
import { createHost } from '../src/net/host.ts'
import type { Host } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import { BOARD } from '../src/sim/arena.ts'
import type { Level } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import { prepare, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const second = (): Level => ({ ...yard(), blackbriar: true, panes: [], hazards: [] })

function change(host: Host): void {
  host.arena.over = true
  host.arena.overFor = BOARD - STEP / 2
  host.step()
  host.step()
}

test('the first round needs only one map and a failed download can be tried again', async () => {
  let tries = 0
  const first = prepare(yard())
  const rotation = createRotation(first, () =>
    ++tries === 1 ? Promise.reject(Error('offline')) : Promise.resolve(second()),
  )
  assert.equal(rotation.deploy(), first)
  assert.equal(tries, 0)
  const pending = rotation.ready()
  assert.equal(rotation.ready(), pending)
  await assert.rejects(pending, /offline/)
  assert.equal(rotation.next, undefined)
  assert.throws(() => rotation.deploy(), /not loaded/)
  const other = await rotation.ready()
  assert.ok(other.level.blackbriar)
  assert.equal(rotation.deploy(), other)
  assert.equal(rotation.deploy(), first)
  assert.equal(await rotation.ready(), other)
  assert.equal(rotation.deploy(), other)
  assert.equal(tries, 2)
})

test('the host and the copy rotate together without old glass, hit history or orders crossing the boundary', () => {
  const first = prepare(yard())
  first.alternate = prepare(second())
  const host = createHost(first, 23)
  const { arena } = host
  let rejected = 0
  const mirror = createMirror(
    first,
    () => arena.real,
    (bytes) => {
      if (!host.obey(seat, bytes)) rejected++
    },
  )
  let previous: Uint8Array = new Uint8Array()
  const seat = host.enter('Ana', 5, (bytes) => {
    previous = bytes
    mirror.take(bytes)
  })
  const waiting = host.enter('Ben', 9, () => undefined)
  host.rest(waiting, true)
  arena.panes[0] = 1
  arena.hazards[0].health = 0
  arena.hazards[0].back = 15
  host.step()
  host.step()
  mirror.step(idle())
  const old = previous
  const { world } = mirror
  assert.equal(world.panes[0], 1)
  assert.equal(world.hazards[0].health, 0)
  assert.ok(arena.past?.size)
  arena.events.push({ type: 'shatter', pane: 0, at: [0, 0, 0], dir: [0, 0, 1] })
  change(host)
  mirror.take(old)
  assert.ok(mirror.step(idle()).some((e) => e.type === 'round' && e.number === 2))
  assert.equal(world.level, first.alternate.level)
  assert.equal(world.nav, arena.nav)
  assert.equal(world.field, first.alternate.field)
  assert.equal(world.panes.length, 0)
  assert.equal(world.hazards.length, 0)
  assert.equal(waiting.actor.alive, false)
  assert.equal(arena.past?.get(waiting.actor.id)?.some(Boolean), false)
  assert.equal(world.player.id, seat.actor.id)
  assert.deepEqual(world.player.prev, world.player.pos)
  mirror.step(idle())
  assert.equal(rejected, 0)
  assert.ok(seat.queue.waiting > 0)
  const late = createMirror(
    first,
    () => arena.real,
    () => undefined,
  )
  host.enter('Chris', 10, (bytes) => late.take(bytes))
  host.step()
  host.step()
  assert.equal(late.round, 2)
  assert.equal(late.world.field, first.alternate.field)
  late.restart()
  change(host)
  assert.equal(world.nav, first.nav)
  assert.equal(late.world.level, first.level)
  assert.equal(world.panes[0], 0)
  assert.equal(world.hazards[0].health, 40)
  assert.deepEqual(world.wolves, [])
  assert.equal(host.seats.has(seat), true)
})

test('the map flag distinguishes maps with identical pane counts while a late joiner loads', () => {
  const ground = prepare(yard())
  const other = prepare({ ...yard(), blackbriar: true })
  const host = createHost(other, 8)
  const mirror = createMirror(
    ground,
    () => host.arena.real,
    () => undefined,
  )
  host.enter('Ana', 1, (bytes) => mirror.take(bytes))
  host.step()
  host.step()
  assert.equal(mirror.waitingForMap, true)
  assert.equal(mirror.ready, false)
  ground.alternate = other
  host.step()
  host.step()
  assert.equal(mirror.waitingForMap, false)
  assert.equal(mirror.ready, true)
  assert.equal(mirror.world.field, other.field)
})
