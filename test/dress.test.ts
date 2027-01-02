import assert from 'node:assert/strict'
import test from 'node:test'
import { damageOf, launch } from '../src/sim/combat.ts'
import { fitted, rifleAt, RIFLES } from '../src/sim/fittings.ts'
import type { Outfit } from '../src/sim/fittings.ts'
import { dress } from '../src/sim/person.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import { idle } from '../src/sim/player.ts'
import type { Controls, SimEvent, World } from '../src/sim/types.ts'
import { LOADOUT, PART_SCALE, specOf, WEAPONS } from '../src/sim/weapons.ts'
import { createWorld, deploy, prepare, step, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())
const RIFLE = LOADOUT.indexOf('carbine')

function armed(outfit: Outfit, foes = 0): World {
  const w = createWorld(ground, 5, { allies: 0, foes })
  dress(w.player, outfit)
  deploy(w)
  w.player.slot = RIFLE
  w.player.draw = 1
  w.player.cool = 0
  w.player.shield = 0
  return w
}

const run = (w: World, steps: number, c: Partial<Controls>): SimEvent[] =>
  Array.from({ length: steps }, () => step(w, { ...idle(), ...c })).flat()

test('a match without an outfit and one with an empty outfit are the same to the last digit', () => {
  const play = (outfit?: Outfit): string => {
    const w = createWorld(ground, 11)
    if (outfit) dress(w.player, outfit)
    deploy(w)
    const hands = createPilot(4)
    const told: SimEvent[] = []
    for (let i = 0; i < 2400; i++) told.push(...step(w, { ...pilot(w, hands, STEP) }))
    assert.ok(told.some((e) => e.type === 'shot' && e.id === w.player.id))
    const { pos, guns, recoil, bloom, health } = w.player
    return JSON.stringify([told, pos, guns, recoil, bloom, health, w.seed, w.score])
  }
  const bare = play()
  assert.equal(play({}), bare)
  assert.equal(play({ carbine: {} }), bare)
})

test('a longer magazine is full after deploying and takes longer to change', () => {
  const w = armed({ carbine: { magazine: 'mainspring' } })
  const gun = w.player.guns[RIFLE]
  assert.equal(gun.ammo, 45)
  gun.ammo = 3
  const told = run(w, 2, { reload: true }).find((e) => e.type === 'reload')
  assert.ok(told && Math.abs(told.seconds - WEAPONS.carbine.reload * 1.2) < 1e-9)
  run(w, Math.ceil(told.seconds / STEP) + 1, {})
  assert.equal(gun.ammo, 45)
  assert.equal(gun.reserve, WEAPONS.carbine.reserve - 42)
})

test('taking the long magazine off leaves no more rounds than fit', () => {
  const w = armed({ carbine: { magazine: 'mainspring' } })
  dress(w.player, {})
  assert.equal(w.player.guns[RIFLE].ammo, 30)
  assert.deepEqual(specOf(w.player, 'carbine'), WEAPONS.carbine)
})

test('a front grip and a brake hold the rifle down', () => {
  const climb = (outfit: Outfit): number => {
    const w = armed(outfit)
    run(w, 1, { fire: true })
    return w.player.recoil
  }
  assert.ok(climb({ carbine: { grip: 'crowngrip', muzzle: 'brake' } }) < climb({}) * 0.62)
})

test('a part counts for whoever wears it and for nobody else', () => {
  const w = armed({ carbine: { muzzle: 'hush' } }, 1)
  const foe = w.actors[1]
  const mine = launch(w, w.player, [0, 0, -1], 0)
  launch(w, foe, [0, 0, -1], 0)
  assert.ok(Math.abs(damageOf(w, mine, w.player, foe, 'chest') - fitted('carbine', { muzzle: 'hush' }).damage) < 1e-9)
  const bare = armed({})
  assert.equal(damageOf(bare, mine, bare.player, foe, 'chest'), WEAPONS.carbine.damage)
  assert.deepEqual(
    w.events.filter((e) => e.type === 'shot').map((e) => e.quiet),
    [true, undefined],
  )
})

test('nobody turns round for a quiet shot', () => {
  const heard = (outfit: Outfit): number => {
    const w = armed(outfit, 6)
    const near = w.actors.slice(1)
    for (const a of near) {
      a.pos = [w.player.pos[0] + 6, 0, w.player.pos[2]]
      a.brain.target = -1
      a.brain.mode = 'roam'
    }
    launch(w, w.player, [0, 1, 0], 0)
    return near.filter((a) => a.brain.mode === 'hunt').length
  }
  assert.ok(heard({}) > 0)
  assert.equal(heard({ carbine: { muzzle: 'hush' } }), 0)
})

const seconds = (id: 'carbine' | 'repeater', part: number): number =>
  (Math.ceil(100 / (WEAPONS[id].damage * part)) - 1) * WEAPONS[id].interval

test('the Metronome takes the place of the Tessel and brings a full magazine', () => {
  const w = armed({})
  dress(w.player, {}, 'repeater')
  deploy(w)
  assert.deepEqual(
    w.player.guns.map((g) => g.id),
    LOADOUT.map((id) => (id === 'carbine' ? 'repeater' : id)),
  )
  assert.equal(w.player.guns[RIFLE].ammo, WEAPONS.repeater.mag)
  assert.ok(run(w, 30, { fire: true }).some((e) => e.type === 'shot' && e.weapon === 'repeater'))
})

test('both rifles need about the same time for a kill', () => {
  const parts = [PART_SCALE.head, PART_SCALE.chest, PART_SCALE.gut, PART_SCALE.arm, PART_SCALE.leg]
  const mean = (id: 'carbine' | 'repeater'): number => parts.reduce((sum, p) => sum + seconds(id, p), 0) / parts.length
  assert.ok(Math.abs(seconds('carbine', 1) - seconds('repeater', 1)) < 0.02)
  assert.ok(Math.abs(mean('repeater') / mean('carbine') - 1) < 0.05)
})

test('the Metronome opens at its level', () => {
  assert.equal(rifleAt('repeater', RIFLES.repeater - 1), 'carbine')
  assert.equal(rifleAt('repeater', RIFLES.repeater), 'repeater')
  assert.equal(rifleAt(undefined, 50), 'carbine')
})
