import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aimDir, drift, spreadNow, spreadOf } from '../src/sim/accuracy.ts'
import { gunOf } from '../src/sim/body.ts'
import { damageOf, launch } from '../src/sim/combat.ts'
import type { CarryId } from '../src/sim/kinds.ts'
import { armsOf, personOf } from '../src/sim/person.ts'
import { idle } from '../src/sim/player.ts'
import type { Controls, World } from '../src/sim/types.ts'
import { pitchOf } from '../src/sim/vec.ts'
import { carried, LOADOUT, specOf, WEAPONS } from '../src/sim/weapons.ts'
import { createWorld, deploy, prepare, step } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())

function holding(arm: CarryId): World {
  const w = createWorld(ground, 3, { allies: 0, foes: 1, god: true, goal: 99, length: 999 })
  deploy(w)
  w.actors = w.actors.filter((a) => a.human)
  w.player.slot = armsOf(w.player).indexOf(arm)
  run(w, 60)
  return w
}

function run(w: World, steps: number, keys: Partial<Controls> = {}): void {
  for (let i = 0; i < steps; i++) step(w, { ...idle(w.player.yaw), ...keys })
}

const loose = (w: World): number => spreadOf(w.player, specOf(w.player, gunOf(w.player).id))

test('crouched is tighter than standing, then walking, running and the air', () => {
  for (const arm of ['sniper', 'carbine', 'pistol'] as const) {
    const after = (keys: Partial<Controls>, steps = 40): number => {
      const w = holding(arm)
      run(w, steps, keys)
      return loose(w)
    }
    const order = [
      after({ crouch: true }),
      after({}),
      after({ right: 1 }),
      after({ forward: 1, sprint: true }),
      after({ jump: true }, 12),
    ]
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
      `${arm} ${order.join(' ')}`,
    )
    assert.ok(order[4] > order[1] * 1.8, `${arm} in the air`)
  }
})

test('pushing against the run steadies the rifle sooner than letting go', () => {
  const steps = (keys: Partial<Controls>): number => {
    const w = holding('carbine')
    const calm = loose(w)
    run(w, 40, { right: 1, aim: true })
    run(w, 40, { right: 1 })
    let n = 0
    for (; n < 60 && loose(w) > calm * 1.02; n++) run(w, 1, keys)
    return n
  }
  const [letting, pushing] = [steps({}), steps({ right: -1 })]
  assert.ok(pushing < letting * 0.75, `${pushing} against ${letting} steps`)
})

test('a landing unsettles the aim for a moment', () => {
  const w = holding('sniper')
  run(w, 1, { jump: true, aim: true })
  while (!w.player.grounded) run(w, 1, { aim: true })
  const landed = loose(w)
  run(w, 45, { aim: true })
  assert.ok(landed > 0.02 && loose(w) < 0.001, `${landed} then ${loose(w)}`)
})

test('the first aimed shot of a calm stand lands within a head at 60 m', () => {
  for (const arm of ['sniper', 'carbine', 'repeater'] as const) {
    const w = holding(arm === 'repeater' ? 'carbine' : arm)
    w.player.guns[w.player.slot].id = arm
    run(w, 40, { aim: true })
    assert.ok(loose(w) * 60 < 0.14, `${arm} ${loose(w) * 60} m`)
  }
})

test('each rifle climbs the same way every time and comes back to where it began', () => {
  const path = (arm: CarryId, seed: number): number[] => {
    const w = holding(arm)
    w.seed = seed
    const out: number[] = []
    for (let i = 0; i < 60; i++) {
      run(w, 1, { fire: true, aim: true })
      out.push(w.player.recoil, drift(w.player))
    }
    run(w, 60)
    assert.ok(Math.abs(pitchOf(aimDir(w.player))) < 0.001 && Math.abs(drift(w.player)) < 0.001, arm)
    return out
  }
  assert.deepEqual(path('carbine', 1), path('carbine', 99))
  const right = path('carbine', 1).filter((_, i) => i % 2)
  const w = holding('carbine')
  w.player.rifle = 'repeater'
  w.player.guns[w.player.slot].id = 'repeater'
  run(w, 50, { fire: true, aim: true })
  assert.ok(Math.min(...right) < -0.004 && drift(w.player) > 0.002)
})

test('rounds lose force over distance, except those of the long rifle', () => {
  const w = holding('carbine')
  const b = launch(w, w.player, [0, 0, -1], 0)
  const at = (away: number): number => damageOf(w, b, w.player, { ...w.player, human: false }, 'chest', away)
  assert.equal(at(0), WEAPONS.carbine.damage)
  assert.equal(at(WEAPONS.carbine.reach), WEAPONS.carbine.damage)
  assert.ok(at(60) < WEAPONS.carbine.damage * 0.85)
  assert.equal(carried(WEAPONS.sniper, 120), 1)
})

test('a sidearm is in the hand before a rifle', () => {
  const quickest = Math.min(...LOADOUT.map((id) => WEAPONS[id].draw))
  assert.equal(WEAPONS.pistol.draw, quickest)
})

test('somebody who has not arrived yet has no weapon and no recoil', () => {
  const w = createWorld(ground, 3)
  assert.deepEqual(w.player.guns, [])
  assert.equal(drift(w.player), 0)
})

test('the crosshair and the shot read the same spread, also in held time and with a steady hand', () => {
  const w = holding('carbine')
  const spec = specOf(w.player, 'carbine')
  const plain = spreadOf(w.player, spec)
  assert.equal(spreadNow(w, w.player, spec), plain)
  personOf(w, w.player).slow = 1
  assert.ok(spreadNow(w, w.player, spec) < plain * 0.4)
  w.rules.steady = true
  assert.ok(spreadNow(w, w.player, spec) < plain * 0.2)
})
