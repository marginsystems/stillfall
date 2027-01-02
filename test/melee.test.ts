import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrders } from '../src/game/carry.ts'
import { createInput } from '../src/input.ts'
import { awardsFor } from '../src/sim/awards.ts'
import { eyeOf, partAt } from '../src/sim/body.ts'
import type { Blow } from '../src/sim/kinds.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { BLOWS, fromBehind, LUNGE, swing } from '../src/sim/melee.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, Controls, SimEvent, Stance, World } from '../src/sim/types.ts'
import { flat, norm, pitchOf, sub, yawOf } from '../src/sim/vec.ts'
import { KNIFE } from '../src/sim/weapons.ts'
import { createWorld, deploy, prepare, step, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())
const CARBINE = 1
const FACING = Math.PI
const AWAY = 0

interface Bout {
  w: World
  foe: Actor
}

function bout(gap: number, yaw = FACING, at: Vec3 = [-9, 0, 45]): Bout {
  const w = createWorld(ground, 3, { allies: 0, foes: 1 })
  deploy(w)
  const foe = w.actors[1]
  const p = w.player
  p.pos = [...at]
  foe.pos = [at[0], at[1], at[2] - gap]
  foe.yaw = yaw
  p.shield = foe.shield = 0
  p.slot = CARBINE
  p.draw = 1
  p.cool = 0
  return { w, foe }
}

function aimAt(w: World, at: Vec3, extra: Partial<Controls> = {}): Controls {
  const d = norm(sub(at, eyeOf(w.player)))
  return { ...idle(yawOf(d), pitchOf(d)), ...extra }
}

const ahead = (extra: Partial<Controls> = {}): Controls => ({ ...idle(0, 0), ...extra })

function run(w: World, seconds: number, c: (i: number) => Controls, hold?: () => void): SimEvent[] {
  const out: SimEvent[] = []
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    hold?.()
    out.push(...step(w, c(i)))
  }
  return out
}

type Of<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>
const only = <T extends SimEvent['type']>(events: readonly SimEvent[], type: T): Of<T>[] =>
  events.filter((e): e is Of<T> => e.type === type)

function strike(b: Bout, blow: Blow = 'quick', part: 'chest' | 'head' | 'pack' = 'chest'): SimEvent[] {
  const { w, foe } = b
  const spot: Vec3 = [...foe.pos]
  swing(w, w.player, blow)
  return run(
    w,
    BLOWS[blow].lands + STEP * 3,
    () => aimAt(w, partAt(foe, part)),
    () => {
      foe.pos = [...spot]
      foe.vel = [0, 0, 0]
    },
  )
}

test('one key strikes with any gun in hand: the blade lands early and the gun is back after 0.7 s', () => {
  const b = bout(1.2)
  const spot: Vec3 = [...b.foe.pos]
  const at = { lands: -1, ready: -1 }
  let pressed = false
  for (let i = 0; i < 60; i++) {
    b.foe.pos = [...spot]
    b.foe.vel = [0, 0, 0]
    const events = step(b.w, aimAt(b.w, partAt(b.foe, 'chest'), { melee: !pressed }))
    pressed = true
    if (only(events, 'cut').length) at.lands = i * STEP
    if (at.ready < 0 && i > 0 && b.w.player.strike < 0) at.ready = i * STEP
  }
  assert.ok(at.lands >= 0.14 && at.lands <= 0.2, `the blade lands at ${at.lands}`)
  assert.ok(Math.abs(at.ready - 0.7) < 0.04, `the gun is back at ${at.ready}`)
  assert.equal(b.w.player.slot, CARBINE)
})

test('a slash takes 70, a second one finishes', () => {
  const b = bout(1.2)
  strike(b, 'slash')
  assert.equal(b.foe.health, 30)
  const events = strike(b, 'return')
  assert.ok(!b.foe.alive)
  assert.equal(only(events, 'kill')[0].kill.cause, 'knife')
})

test('the head, the pack and the back die at once', () => {
  const head = bout(1.2)
  strike(head, 'slash', 'head')
  assert.ok(!head.foe.alive)
  const back = bout(1.2, AWAY)
  const chain = only(strike(back, 'slash'), 'chain')[0]
  assert.ok(!back.foe.alive)
  assert.equal(chain.kill.behind, true)
  assert.ok(awardsFor(chain).includes('behind'))
  const front = bout(1.2)
  front.foe.health = 40
  const plain = only(strike(front, 'slash'), 'chain')[0]
  assert.ok(!plain.kill.behind)
  assert.ok(awardsFor(plain).includes('knife'))
})

test('behind means the rear 120 degrees', () => {
  const s: Stance = { kind: 'rifleman', pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, crouch: 0 }
  assert.ok(fromBehind([0, 0, 1], s))
  assert.ok(fromBehind([0.8, 0, 1], s))
  assert.ok(!fromBehind([1, 0, 0], s))
  assert.ok(!fromBehind([0, 0, -1], s))
})

test('the blade has a short reach and a narrow cone', () => {
  const far = bout(2.9)
  strike(far, 'slash')
  assert.equal(far.foe.health, 100)
  const thrust = bout(2.3)
  strike(thrust, 'stab')
  assert.ok(thrust.foe.health <= 0, `a stab reaches further, ${thrust.foe.health} left`)
  const aside = bout(1.3)
  const spot: Vec3 = [...aside.foe.pos]
  swing(aside.w, aside.w.player, 'slash')
  run(
    aside.w,
    0.25,
    () => idle(0.8, 0),
    () => {
      aside.foe.pos = [...spot]
    },
  )
  assert.equal(aside.foe.health, 100)
})

test('one slash cuts one body', () => {
  const w = createWorld(ground, 4, { allies: 0, foes: 2 })
  deploy(w)
  const p = w.player
  p.pos = [-9, 0, 45]
  const [a, b] = w.actors.slice(1)
  swing(w, p, 'slash')
  run(
    w,
    0.25,
    () => ahead(),
    () => {
      a.pos = [-9.3, 0, 43.8]
      b.pos = [-8.7, 0, 43.8]
      a.yaw = b.yaw = FACING
      a.shield = b.shield = p.shield = 0
    },
  )
  assert.equal([a, b].filter((v) => v.health < 100).length, 1)
})

test('a wall stops the blade and gives off its own sound', () => {
  const b = bout(8, FACING, [0, 0, 3.9])
  b.foe.pos = [0, 0, -4]
  swing(b.w, b.w.player, 'slash')
  const cuts = only(
    run(b.w, 0.25, () => ahead()),
    'cut',
  )
  assert.equal(cuts.length, 1)
  assert.equal(cuts[0].surface, 'concrete')
  assert.deepEqual(cuts[0].normal, [0, 0, 1])
})

test('nobody is cut through a wall', () => {
  const b = bout(2, FACING, [0, 0, 3.5])
  const at = b.w.player
  at.pos = [3.4, 0, -2.6]
  b.foe.pos = [3.4, 0, -4]
  strike(b, 'stab')
  assert.ok(b.foe.health < 100, 'with a clear line the same strike lands')
  const hidden = bout(2, FACING, [0, 0, 3.5])
  hidden.w.player.pos = [0, 0, 3.4]
  hidden.foe.pos = [0, 0, 1.6]
  swing(hidden.w, hidden.w.player, 'stab')
  run(
    hidden.w,
    0.4,
    () => ahead(),
    () => {
      hidden.foe.pos = [0, 0, 1.6]
    },
  )
  assert.equal(hidden.foe.health, 100)
})

test('a pane breaks and takes the blow', () => {
  const b = bout(1.8, FACING, [0, 0, 31])
  const events = strike(b, 'stab')
  assert.equal(b.w.panes[0] !== 0, true)
  assert.equal(only(events, 'cut')[0].surface, 'glass')
  assert.equal(b.foe.health, 100)
})

test('two strikes set a barrel off', () => {
  const b = bout(30, FACING, [-9, 0, 21.2])
  const p = b.w.player
  const before = b.w.hazards[0].health
  swing(b.w, p, 'slash')
  const look = (): Controls => aimAt(b.w, [-9, 0.5, 20])
  const first = run(b.w, 0.6, look)
  assert.equal(only(first, 'cut')[0].surface, 'metal')
  assert.ok(b.w.hazards[0].health < before)
  assert.equal(only(first, 'explode').length, 0)
  swing(b.w, p, 'slash')
  assert.equal(only(run(b.w, 1, look), 'explode').length, 1)
})

test('a quick strike steps the last bit towards somebody close', () => {
  const b = bout(2.5)
  const from = flat(b.w.player.pos, b.foe.pos)
  const events = strike(b)
  assert.ok(from < LUNGE)
  assert.ok(flat(b.w.player.pos, b.foe.pos) < 1.85, `still ${flat(b.w.player.pos, b.foe.pos)} m away`)
  assert.equal(b.foe.health, 30)
  assert.equal(only(events, 'cut')[0].surface, 'flesh')
})

test('no step towards somebody out of range, aside or behind glass', () => {
  const moved = (b: Bout, c: () => Controls): number => {
    const from: Vec3 = [...b.w.player.pos]
    const spot: Vec3 = [...b.foe.pos]
    swing(b.w, b.w.player, 'quick')
    run(b.w, 0.3, c, () => {
      b.foe.pos = [...spot]
      b.foe.vel = [0, 0, 0]
    })
    return flat(from, b.w.player.pos)
  }
  assert.ok(moved(bout(3.2), () => ahead()) < 0.05)
  assert.ok(moved(bout(2.4), () => idle(0.9, 0)) < 0.05)
  assert.ok(moved(bout(2.4, FACING, [0, 0, 31.2]), () => ahead()) < 0.05)
})

test('no step off a ledge', () => {
  const b = bout(2.4, FACING, [0, 3, -2.2])
  const from: Vec3 = [...b.w.player.pos]
  b.foe.pos = [0, 3, -4.5]
  swing(b.w, b.w.player, 'quick')
  run(
    b.w,
    0.3,
    () => ahead(),
    () => {
      b.foe.pos = [0, 3, -4.5]
      b.foe.vel = [0, 0, 0]
    },
  )
  assert.ok(flat(from, b.w.player.pos) < 0.05)
  assert.equal(b.w.player.pos[1], 3)
})

test('the knife in hand alternates two swings while fire is held, and aim stabs once', () => {
  const b = bout(30)
  const p = b.w.player
  p.slot = KNIFE
  p.draw = 1
  const blows = only(
    run(b.w, 2.1, () => ahead({ fire: true })),
    'strike',
  ).map((e) => e.blow)
  assert.deepEqual(blows.slice(0, 4), ['slash', 'return', 'slash', 'return'])
  run(b.w, 0.6, () => ahead())
  const stabs = only(
    run(b.w, 2, () => ahead({ aim: true })),
    'strike',
  ).map((e) => e.blow)
  assert.deepEqual(stabs, ['stab'])
})

test('a toggled aim is one stab for every press while the knife is in hand', () => {
  const p = bout(30).w.player
  const keys = createInput()
  const press = (): boolean[] => {
    keys.press('KeyZ')
    keys.release('KeyZ')
    const orders = createOrders()
    return [orders(keys, p).aim, orders(keys, p).aim]
  }
  assert.deepEqual(
    [press(), press()],
    [
      [true, true],
      [false, false],
    ],
  )
  p.slot = KNIFE
  assert.deepEqual(
    [press(), press()],
    [
      [true, false],
      [true, false],
    ],
  )
})

test('the knife fires no rounds and never reloads', () => {
  const b = bout(30)
  b.w.player.slot = KNIFE
  const events = run(b.w, 1.5, (i) => ahead({ fire: i % 20 < 10, reload: i % 30 === 5 }))
  assert.equal(only(events, 'shot').length, 0)
  assert.equal(only(events, 'reload').length, 0)
  assert.equal(only(events, 'empty').length, 0)
  assert.equal(b.w.bullets.length, 0)
})

test('a strike stops a reload and holds fire until it ends', () => {
  const b = bout(30)
  const p = b.w.player
  p.guns[CARBINE].ammo = 3
  run(b.w, 0.3, (i) => ahead({ reload: i === 0 }))
  assert.ok(p.reload >= 0)
  const events = run(b.w, 0.6, (i) => ahead({ melee: i === 0, fire: true }))
  assert.equal(p.reload, -1)
  assert.equal(only(events, 'shot').length, 0)
  const after = run(b.w, 0.4, () => ahead({ fire: true }))
  assert.ok(only(after, 'shot').length > 0)
})

test('changing the weapon drops the strike', () => {
  const b = bout(1.2)
  const p = b.w.player
  run(b.w, 0.05, (i) => ahead({ melee: i === 0 }))
  assert.ok(p.strike >= 0)
  run(b.w, 0.4, (i) => ahead({ slot: i === 0 ? 2 : -1 }))
  assert.equal(p.strike, -1)
  assert.equal(b.foe.health, 100)
})

test('the knife makes its owner a little faster on foot', () => {
  const walk = (slot: number): number => {
    const b = bout(60)
    b.w.player.slot = slot
    const from: Vec3 = [...b.w.player.pos]
    run(b.w, 1.5, () => ahead({ forward: 1 }))
    return flat(from, b.w.player.pos)
  }
  const ratio = walk(KNIFE) / walk(CARBINE)
  assert.ok(ratio > 1.03 && ratio < 1.25, `${ratio} times as far`)
})

test('the blade works while time stands still', () => {
  const b = bout(1.3)
  const spot: Vec3 = [...b.foe.pos]
  const hold = (): void => {
    b.foe.pos = [...spot]
  }
  b.w.charge = 1
  run(b.w, 1, (i) => ahead({ slow: i === 0 }), hold)
  assert.ok(b.w.slow > 0.9)
  const events = run(b.w, 0.6, (i) => ahead({ melee: i === 0 }), hold)
  assert.equal(only(events, 'cut')[0].surface, 'flesh')
  assert.ok(b.foe.health <= 30)
})

test('a soldier within reach strikes back, slower than a player and one at a time', () => {
  const w = createWorld(ground, 11, { allies: 0, foes: 3 })
  deploy(w)
  const p = w.player
  const foes = w.actors.slice(1)
  let blows = 0
  let together = 0
  let took = 0
  for (let i = 0; i < 60 / STEP; i++) {
    p.pos = [-9, 0, 45]
    p.health = 100
    p.shield = 0
    foes.forEach((f, k) => {
      if (!f.alive) return
      const turn = (k - 1) * 0.9
      f.pos = [-9 + Math.sin(turn) * 1.5, 0, 45 - Math.cos(turn) * 1.5]
      f.health = 100
    })
    const events = step(w, ahead())
    blows += only(events, 'strike').length
    took += only(events, 'hit').filter((e) => e.id === p.id && e.damage >= 40).length
    together = Math.max(together, foes.filter((f) => f.strike >= 0).length)
  }
  assert.ok(blows >= 5, `${blows} blows in a minute`)
  assert.ok(took >= 1, 'some of them land')
  assert.equal(together, 1)
  assert.ok(BLOWS.hack.lands > BLOWS.quick.lands * 2)
  assert.ok(BLOWS.hack.damage < 100)
})
