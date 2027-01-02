import assert from 'node:assert/strict'
import test from 'node:test'
import { loadGround } from '../tools/net-rig.ts'
import { createHost } from '../src/net/host.ts'
import type { Seat } from '../src/net/host.ts'
import { readText, rowOf } from '../src/net/messages.ts'
import type { Entry } from '../src/net/messages.ts'
import { createMirror } from '../src/net/mirror.ts'
import { writeScene, writeSnapshot } from '../src/net/scene.ts'
import { createArena, enter } from '../src/sim/arena.ts'
import { factsOf } from '../src/sim/cast.ts'
import type { LookId } from '../src/sim/cast.ts'
import { needOf } from '../src/sim/ladder.ts'
import { idle } from '../src/sim/player.ts'

const ground = loadGround()
const nobody = (): void => undefined
const pointsFor = (look: LookId): number => needOf(factsOf(look).level)
const entry = (look: LookId): Entry => ({
  id: 3,
  name: 'Ana',
  human: true,
  away: false,
  kills: 0,
  deaths: 0,
  points: 0,
  level: 9,
  look,
})
const told = (row: unknown): LookId | undefined => {
  const text = readText(JSON.stringify({ t: 'who', list: [row] }))
  return text?.t === 'who' ? text.list[0]?.look : undefined
}

test('everybody is seen as who they chose, as soon as their level allows it', () => {
  const host = createHost(ground, 4)
  const seenAs = ({ actor }: Seat): LookId | undefined => host.roster().find((e) => e.id === actor.id)?.look
  const ana = host.enter('Ana', 1, nobody, { points: pointsFor('diver'), look: 'diver' })
  const ben = host.enter('Ben', 2, nobody, { points: pointsFor('surgeon') - 1, look: 'surgeon' })
  const cleo = host.enter('Cleo', 3, nobody, { points: pointsFor('engineer') })
  assert.deepEqual([ana, ben, cleo].map(seenAs), ['diver', 'surveyor', 'surveyor'])
  ben.points++
  assert.equal(seenAs(ben), 'surgeon')
  const bots = host.roster().filter((e) => !e.human)
  assert.ok(bots.length > 0)
  assert.ok(bots.every((e) => e.look === 'surveyor'))
})

test('the row of a name says the look, and only when there is something to say', () => {
  assert.equal(rowOf(entry('surveyor')).length, 7)
  assert.equal(told(rowOf(entry('surveyor'))), 'surveyor')
  assert.equal(told(rowOf(entry('watchman'))), 'watchman')
  for (const odd of ['pirate', 7, null, ['diver'], { look: 'diver' }])
    assert.equal(told([...rowOf(entry('surveyor')), odd]), 'surveyor')
})

test('a page draws others as the names say, before and after they come into the picture', () => {
  const w = createArena(ground, 2)
  const ana = enter(w, 'Ana', 9)
  const ben = enter(w, 'Ben', 5)
  const mirror = createMirror(ground, () => 0, nobody)
  const named = (look: LookId): Entry[] => [{ ...entry(look), id: ben.id, name: 'Ben' }]
  const looks = (): (LookId | undefined)[] => mirror.world.actors.filter((a) => a.name === 'Ben').map((a) => a.look)
  mirror.who(named('astronaut'))
  mirror.take(writeSnapshot(w, writeScene(w, []), ana, 0, []))
  mirror.step(idle())
  assert.deepEqual(looks(), ['astronaut'])
  mirror.who(named('engineer'))
  assert.deepEqual(looks(), ['engineer'])
})
