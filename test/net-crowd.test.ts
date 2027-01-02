import assert from 'node:assert/strict'
import test from 'node:test'
import { createHost } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import { idle } from '../src/sim/player.ts'
import { STEP } from '../src/sim/world.ts'
import { playCrowd } from '../tools/net-crowd.ts'
import { loadGround } from '../tools/net-rig.ts'

test('a match holds while people join, rest, leave and lose their line', () => {
  const { host, watch, visits } = playCrowd(40, 1, 225)
  assert.deepEqual([...watch.faults], [])
  assert.deepEqual(watch.growing(), [])
  assert.equal(watch.rounds, 1)
  assert.ok(host.arena.clock > 5)
  assert.ok(visits.joined > 10 && visits.left > 1 && visits.rested > 1 && visits.lost > 1, JSON.stringify(visits))
})

test('a page that starts over forgets which panes it was waiting for', () => {
  let bytes = new Uint8Array()
  const host = createHost(loadGround(), 4)
  host.enter('Ana', 1, (b) => void (bytes = b))
  const mirror = createMirror(
    loadGround(),
    () => host.arena.tick * STEP,
    () => undefined,
  )
  const hear = (): void => {
    for (let i = 0; i < 2; i++) host.step()
    mirror.take(bytes)
  }
  hear()
  mirror.world.panes[0] = 1
  hear()
  mirror.step(idle())
  assert.equal(mirror.kept.broken, 1)
  mirror.restart()
  assert.equal(mirror.kept.broken, 0)
})
