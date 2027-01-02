import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Vector2, Vector4 } from 'three'
import { makeTide } from '../src/view/render/pulse.ts'
import { CORE_FOOT, trimCrown } from '../src/view/world/core.ts'
import { COOLERS } from '../src/view/world/hills-land.ts'
import { SKY_CODE } from '../src/view/world/storm-sky.ts'
import { createStormClock, stormUniforms } from '../src/view/world/storm.ts'

const FRAME = 1 / 60

test('the sky is read with the code it was written with', () => {
  const info = JSON.parse(readFileSync('public/world/sky.json', 'utf8')) as typeof SKY_CODE
  assert.deepEqual({ bottom: info.bottom, floor: info.floor, stops: info.stops }, SKY_CODE)
})

test('one front runs out for each change of time and ends without a jump', () => {
  const tide = makeTide()
  let fronts = 0
  let before = tide.pulse.force
  for (let i = 0; i < 360; i++) {
    const slow = i < 30 ? 0 : Math.min(1, (i - 30) / 12)
    const held = tide.pulse.force
    tide.step(slow, FRAME)
    if (held === 0 && tide.pulse.force > 0) fronts++
    if (tide.pulse.force === 0) assert.ok(held < 0.2, `the front vanished at ${held}`)
    assert.ok(Math.abs(tide.pulse.force - before) < 0.35)
    before = tide.pulse.force
  }
  assert.equal(fronts, 1)
  assert.deepEqual([tide.pulse.inner, tide.pulse.outer, tide.pulse.force], [1, 1, 0])
})

test('a look that is only partly stopped stays partly stopped', () => {
  const tide = makeTide()
  for (let i = 0; i < 240; i++) tide.step(Math.min(0.35, i * 0.03), FRAME)
  assert.equal(tide.pulse.inner, 0.35)
  assert.equal(tide.pulse.outer, 0.35)
})

test('the old core and the old cooling towers go, the power line and the houses stay', () => {
  const core: [number, number, number] = [-90, 0, -1100]
  const [cx, cz] = COOLERS[0]
  const spots = [
    [-90, 120, -1100],
    [cx, 40, cz],
    [-130, 20, -585],
    [-95, 8, 40],
  ]
  const g = new BufferGeometry()
  const at = spots.flatMap(([x, y, z]) => [x, y, z, x + 3, y, z, x, y + 3, z])
  g.setAttribute('position', new Float32BufferAttribute(at, 3))
  g.setIndex(spots.flatMap((_, i) => [i * 3, i * 3 + 1, i * 3 + 2]))
  trimCrown(g, core, CORE_FOOT)
  assert.deepEqual(Array.from(g.index?.array ?? []), [6, 7, 8, 9, 10, 11])
})

test('the storm stands still until time is stopped and comes back to 7:42', () => {
  const shared = stormUniforms()
  const tick = createStormClock(shared)
  const hands = shared.wStormHands.value as Vector2
  const charge = shared.wStormCharge.value as Vector4
  const run = (seconds: number, slow: number): void => {
    for (let i = 0; i < seconds * 60; i++) tick({ time: i * FRAME, real: FRAME, slow })
  }
  const calm = charge.toArray()
  run(2, 0)
  assert.deepEqual(charge.toArray(), calm)
  assert.deepEqual(hands.toArray(), [0, 0])
  assert.equal(shared.wStormRun.value, 0)
  run(4, 1)
  assert.ok((shared.wStormAlive.value as number) > 0.95)
  assert.ok((shared.wStormRun.value as number) > 3)
  assert.ok(hands.y > hands.x && hands.x > 0)
  run(5, 0)
  assert.ok((shared.wStormAlive.value as number) < 0.01)
  const face = Math.PI * 2
  for (const turn of hands.toArray()) assert.ok(Math.abs(turn - Math.round(turn / face) * face) < 0.01)
})
