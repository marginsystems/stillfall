import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three'
import type { Vector3 } from 'three'
import { lobbed } from '../src/audio/lobs.ts'
import { swingOf } from '../src/game/carry.ts'
import { createSwap } from '../src/game/swap.ts'
import { createMirror } from '../src/net/mirror.ts'
import { PULL, RECOVER, RELEASE } from '../src/sim/grenades.ts'
import { idle, stepPlayer } from '../src/sim/player.ts'
import { createWorld, place, prepare } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'
import type { Toss } from '../src/view/contract.ts'
import { glare } from '../src/view/hud/pouch.ts'
import { LANDS } from '../src/view/soldiers/stroke.ts'
import { bendOf, CUTTING, strained } from '../tools/arms/wrist.ts'
import { carrying, loadGadgetRig } from '../tools/gadgets/rig.ts'

const DT = 1 / 60
type Rig = Awaited<ReturnType<typeof loadGadgetRig>>

function throwing(each: (toss: Toss, t: number) => void, kind: Toss['kind'] = 'frag'): void {
  for (let t = 0; t < PULL; t += DT) each({ kind, pull: t / PULL, swing: -1 }, t)
  for (let t = 0; t < RECOVER; t += DT) each({ kind, pull: 1, swing: t }, PULL + t)
}

const eye = (): PerspectiveCamera => new PerspectiveCamera(62, 16 / 9, 0.05, 1000)

function film(rig: Rig, kind: Toss['kind'], each: (toss: Toss, t: number) => void): void {
  rig.reset()
  throwing((toss, t) => {
    rig.update(carrying('lob', { toss }), DT, eye())
    each(toss, t)
  }, kind)
}

test('the throwing wrist stays straight from the ring to the open hand', async () => {
  const rig = await loadGadgetRig()
  const wrong: string[] = []
  for (const kind of ['frag', 'flash', 'smoke'] as const)
    film(rig, kind, (toss, t) => {
      if (toss.swing > RELEASE + 0.1) return
      const over = strained(bendOf(rig.reach.right, rig.camera), CUTTING)
      if (over.length) wrong.push(`${kind} after ${t.toFixed(2)} s: ${over.join(', ')}`)
    })
  assert.deepEqual(wrong, [])
})

test('the throwing hand moves without a jump', async () => {
  const rig = await loadGadgetRig()
  let last: Vector3 | null = null
  let most = 0
  film(rig, 'frag', () => {
    const at = rig.lobs.model.root.position.clone()
    if (last) most = Math.max(most, at.distanceTo(last))
    last = at
  })
  assert.ok(most < 0.12, `it jumps ${most.toFixed(3)} m in one frame`)
})

test('the gun goes down for a throw and comes back without a jump', () => {
  const swap = createSwap()
  const gun: number[] = [swap.step(null, 1, false).gun.draw]
  const seen: boolean[] = []
  throwing((toss) => {
    const held = swap.step(null, 1, false, -1, toss)
    gun.push(held.gun.draw)
    seen.push(!held.gadget.hidden)
  })
  gun.push(swap.step(null, 1, false).gun.draw)
  const at = (t: number): number => gun[Math.round(t / DT) + 1]
  assert.ok(at(0.12) < 0.02 && at(PULL + RELEASE) === 0 && gun[gun.length - 1] > 0.98)
  assert.ok(seen[Math.round((PULL + RELEASE) / DT)] && !seen[seen.length - 1])
  for (let i = 1; i < gun.length; i++) assert.ok(Math.abs(gun[i] - gun[i - 1]) < 0.36, `frame ${i}`)
})

test('a grenade that is put away sinks out of the view instead of vanishing', () => {
  const swap = createSwap()
  for (let i = 0; i < 20; i++) swap.step(null, 1, false, -1, { kind: 'frag', pull: 1, swing: -1 })
  const after = swap.step(null, 0, false)
  assert.equal(after.gadget.weapon, 'lob')
  assert.equal(after.gadget.hidden, false)
})

test('seen from outside the arm lands when the grenade leaves the hand', () => {
  const w = createWorld(prepare(yard()), 3)
  place(w, w.player, { at: [0, 0, 0], yaw: 0, team: 0 })
  const { pouch } = w.player
  assert.ok(pouch)
  assert.equal(swingOf(w.player), -1)
  Object.assign(pouch, { held: 'frag', pull: 1, swing: RELEASE })
  assert.ok(Math.abs(swingOf(w.player) - LANDS) < 1e-6)
})

test('the white comes at once, only ever fades, and never returns', () => {
  const w = createWorld(prepare(yard()), 3)
  const p = w.player
  p.alive = true
  p.blind = 2.5
  let white = 0
  for (let i = 0; i < 3; i++) white = glare(white, p, DT)
  assert.ok(white > 0.9)
  for (let i = 0; i < 12; i++) white = glare(white, p, DT)
  for (let i = 0; i < 180; i++) {
    p.blind = Math.max(0, (p.blind ?? 0) - DT)
    if (i === 60) p.alive = false
    const next = glare(white, p, DT)
    assert.ok(next <= white + 1e-3 && white - next < 0.06, `${white} to ${next}`)
    white = next
  }
  assert.equal(white, 0)
})

test('a bounce is as loud as it is hard, and dull on soft ground', () => {
  const at = [0, 0, 0] as [number, number, number]
  const bounce = (surface: 'metal' | 'sand', power: number): number =>
    lobbed({ type: 'lob', what: 'bounce', kind: 'frag', at, surface, power })[0].more
  assert.ok(bounce('metal', 1) > bounce('metal', 0.3) + 6)
  assert.ok(bounce('metal', 1) > bounce('sand', 1) + 6)
})

test('in the live match the keys throw nothing until the server hands out grenades', () => {
  const { world } = createMirror(
    prepare(yard()),
    () => 0,
    () => undefined,
  )
  const p = world.player
  Object.assign(p, { alive: true, slot: 0, guns: [{ id: 'carbine', ammo: 30, reserve: 0 }] })
  assert.equal(p.pouch, undefined)
  for (let i = 0; i < 90; i++) stepPlayer(world, p, { ...idle(0, 0), lob: i < 5 ? 'frag' : null }, DT)
  assert.equal(world.lobs.length, 0)
  assert.equal(world.events.filter((e) => e.type === 'lob').length, 0)
})
