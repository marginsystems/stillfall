import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { swingOf } from '../src/game/carry.ts'
import { createSwap } from '../src/game/swap.ts'
import type { Blow } from '../src/sim/kinds.ts'
import { BLOWS, swing } from '../src/sim/melee.ts'
import { createWorld, prepare } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'
import { LANDS, strokeAt } from '../src/view/soldiers/stroke.ts'
import { bendOf, CUTTING, strained } from '../tools/arms/wrist.ts'
import { carrying, loadGadgetRig, loadScenes } from '../tools/gadgets/rig.ts'

const DT = 1 / 60
const TIP = 0.24
const SWINGS = ['quick', 'slash', 'return'] as const
const BLOW_LIST: readonly Blow[] = [...SWINGS, 'stab']
type Rig = Awaited<ReturnType<typeof loadGadgetRig>>

const eyes = (): PerspectiveCamera => new PerspectiveCamera(62, 16 / 9, 0.05, 1000)

function film(rig: Rig, blow: Blow, each: (t: number) => void): void {
  const eye = eyes()
  rig.reset()
  for (let i = 0; i < 12; i++) rig.update(carrying('knife'), DT, eye)
  rig.blade.strike(blow)
  for (let t = DT; t < BLOWS[blow].time; t += DT) {
    rig.update(carrying('knife', { quick: blow === 'quick' }), DT, eye)
    each(t)
  }
}

function tipOf(rig: Rig): Vector3 {
  const { at, turn } = rig.blade.place
  return new Vector3(0, TIP, 0).applyQuaternion(turn).add(at)
}

test('the wrist stays straight from the wind-up to the end of every strike', async () => {
  const rig = await loadGadgetRig()
  const wrong: string[] = []
  const check = (name: string): void => {
    const over = strained(bendOf(rig.reach.right, rig.camera), CUTTING)
    if (over.length) wrong.push(`${name}: ${over.join(', ')}`)
  }
  for (const blow of BLOW_LIST) film(rig, blow, (t) => check(`${blow} after ${t.toFixed(2)} s`))
  for (const [name, state] of [
    ['hold', {}],
    ['sprint', { sprint: 1, speed: 7 }],
    ['crouch', { crouch: 1 }],
    ['draw', { draw: 0.6 }],
  ] as const) {
    rig.reset()
    for (let i = 0; i < 20; i++) rig.update(carrying('knife', state), DT, eyes())
    check(name)
  }
  assert.deepEqual(wrong, [])
})

test('all five fingers close round the handle', async () => {
  const rig = await loadGadgetRig(true)
  assert.deepEqual(rig.fitted['knife right gun'].touches, [true, true, true, true, true])
})

test('the blade crosses the middle of the view when the rules let it land', async () => {
  const rig = await loadGadgetRig()
  for (const blow of SWINGS) {
    const way = Math.sign(BLOWS[blow].side)
    const path: [number, number][] = []
    film(rig, blow, (t) => {
      const tip = tipOf(rig)
      path.push([t, (way * tip.x) / -tip.z])
    })
    const near = (at: number): number => path.reduce((a, b) => (Math.abs(b[0] - at) < Math.abs(a[0] - at) ? b : a))[1]
    const { lands } = BLOWS[blow]
    assert.ok(Math.abs(near(lands)) < 0.35, `${blow} is ${near(lands)} beside the middle`)
    assert.ok(near(lands - 0.05) < near(lands) && near(lands) < near(lands + 0.05), `${blow} swings one way`)
  }
  let far = 0
  let when = 0
  film(rig, 'stab', (t) => {
    const reach = -tipOf(rig).z
    if (reach > far) [far, when] = [reach, t]
  })
  assert.ok(Math.abs(when - BLOWS.stab.lands) < 0.1, `the stab is longest after ${when} s`)
})

test('nothing in a strike moves in a single frame', async () => {
  const rig = await loadGadgetRig()
  for (const blow of ['slash', 'return', 'stab'] as const) {
    let last: Vector3 | null = null
    let most = 0
    film(rig, blow, () => {
      const at = rig.blade.place.at.clone()
      if (last) most = Math.max(most, at.distanceTo(last))
      last = at
    })
    assert.ok(most < 0.2, `${blow} jumps ${most} m in one frame`)
  }
})

test('a quick strike puts the gun away, cuts and brings the gun back in 0.7 s', () => {
  const swap = createSwap()
  const gun: number[] = []
  const knife: boolean[] = []
  for (let t = 0; t < BLOWS.quick.time; t += DT) {
    const held = swap.step(null, 1, false, t)
    assert.equal(held.gun.hidden, false)
    gun.push(held.gun.draw)
    knife.push(!held.gadget.hidden)
    if (!held.gadget.hidden) assert.equal(held.gadget.weapon, 'knife')
  }
  const at = (t: number): number => Math.round(t / DT)
  assert.ok(gun[at(0.1)] < 0.02 && gun[at(BLOWS.quick.lands)] === 0 && gun[at(0.68)] > 0.98)
  assert.ok(knife[at(BLOWS.quick.lands)] && !knife[at(0.4)])
  assert.ok(gun[knife.lastIndexOf(true)] < 0.2, 'the hand leaves before the gun is back in it')
  for (let i = 1; i < gun.length; i++) assert.ok(Math.abs(gun[i] - gun[i - 1]) < 0.35)
  const after = swap.step(null, 1, false, -1)
  assert.deepEqual([after.gun.draw, after.gadget.hidden], [1, true])
})

test('a strike seen from outside lands with the rules, whatever the blow', () => {
  const w = createWorld(prepare(yard()), 3)
  const a = w.player
  assert.equal(swingOf(a), -1)
  for (const blow of Object.keys(BLOWS) as Blow[]) {
    swing(w, a, blow)
    a.strike = BLOWS[blow].lands
    assert.ok(Math.abs(swingOf(a) - LANDS) < 1e-9)
    a.strike = BLOWS[blow].time
    assert.ok(Math.abs(swingOf(a) - 1) < 1e-9)
  }
})

test('the strike of a figure starts and ends at rest', () => {
  const s = { at: 0, weight: 0, turn: 0, lean: 0 }
  for (const t of [-1, 0, 1]) assert.deepEqual([strokeAt(t, s).weight, s.turn], [0, 0])
  assert.equal(strokeAt(LANDS, s).weight, 1)
  let last = 0
  for (let t = 0; t <= 1; t += 0.01) {
    const { weight } = strokeAt(t, s)
    assert.ok(Math.abs(weight - last) < 0.12)
    last = weight
  }
})

test('the knife is a light model of about 30 cm', async () => {
  assert.ok(statSync('public/gadgets/knife.glb').size < 1.5e6)
  const { knife } = await loadScenes()
  knife.updateMatrixWorld(true)
  const points: number[] = []
  knife.traverse((o) => {
    if (!('geometry' in o)) return
    const { geometry } = o as {
      geometry: { boundingBox: { min: Vector3; max: Vector3 } | null; computeBoundingBox(): void }
    }
    geometry.computeBoundingBox()
    if (geometry.boundingBox) points.push(geometry.boundingBox.min.y, geometry.boundingBox.max.y)
  })
  const long = Math.max(...points) - Math.min(...points)
  assert.ok(long > 0.28 && long < 0.36, `${long} m`)
})
