import assert from 'node:assert/strict'
import test from 'node:test'
import { eyeOf, partAt } from '../src/sim/body.ts'
import { launch } from '../src/sim/combat.ts'
import {
  arcOf,
  BLIND_MOST,
  blastAt,
  dazzle,
  DEADLY,
  FRAGS,
  FUSE,
  handling,
  HURTS,
  SECONDS,
} from '../src/sim/grenades.ts'
import type { LobId } from '../src/sim/kinds.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import { addCloud, CLOUD_LIFE, CLOUD_ROOM, cloudAt, haze, veiled } from '../src/sim/smoke.ts'
import { sees } from '../src/sim/bots.ts'
import type { Actor, Controls, Lob, SimEvent, World } from '../src/sim/types.ts'
import { dist, norm, pitchOf, sub, yawOf } from '../src/sim/vec.ts'
import { createWorld, deploy, place, prepare, step, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())
const HERE: Vec3 = [-28, 0, 30]

function field(foes = 0, extra = {}): World {
  const w = createWorld(ground, 5, { allies: 0, foes, cinema: false, bossAt: 999, ...extra })
  deploy(w)
  w.player.pos = [...HERE]
  for (const a of w.actors) a.shield = 0
  w.player.draw = 1
  w.player.cool = 0
  return w
}

function run(w: World, seconds: number, c: (i: number) => Partial<Controls>, hold?: () => void): SimEvent[] {
  const out: SimEvent[] = []
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    hold?.()
    out.push(...step(w, { ...idle(0, 0), ...c(i) }))
  }
  return out
}

type Told<W> = Extract<SimEvent, { type: 'lob'; what: W }>
const lobs = <W extends Told<unknown>['what'] | 'ready' | 'throw' | 'bounce' | 'burst'>(
  events: readonly SimEvent[],
  what: W,
): Told<W>[] => events.filter((e): e is Told<W> => e.type === 'lob' && e.what === what)

function put(w: World, kind: LobId, pos: Vec3, by: Actor = w.player): Lob {
  const t: Lob = {
    id: w.nextId++,
    kind,
    owner: by.id,
    side: by.side,
    pos: [...pos],
    prev: [...pos],
    vel: [0, 0, 0],
    from: [...pos],
    age: 0,
    still: false,
    free: false,
    hung: 0,
  }
  w.lobs.push(t)
  return t
}

const tap = (kind: LobId) => (i: number) => ({ lob: i < 3 ? kind : null })

test('a tap throws the frag once and the pouch is empty until the next life', () => {
  const w = field()
  const events = run(w, 1, tap('frag'))
  assert.equal(lobs(events, 'ready').length, 1)
  assert.equal(lobs(events, 'throw').length, 1)
  assert.equal(w.player.pouch?.frag, FRAGS - 1)
  assert.equal(lobs(run(w, 1, tap('frag')), 'throw').length, 0)
  place(w, w.player, { at: HERE, yaw: 0, team: 0 })
  assert.equal(w.player.pouch?.frag, FRAGS)
  assert.equal(w.player.pouch?.second, SECONDS)
})

test('flash and smoke share their two places', () => {
  const w = field()
  run(w, 1, tap('flash'))
  run(w, 1, tap('smoke'))
  assert.equal(w.player.pouch?.second, SECONDS - 2)
  assert.equal(lobs(run(w, 1, tap('flash')), 'throw').length, 0)
})

test('holding keeps it in the hand, without firing, and letting go throws it', () => {
  const w = field()
  w.player.slot = 1
  const held = run(w, 1.5, () => ({ lob: 'frag', fire: true }))
  assert.equal(lobs(held, 'throw').length, 0)
  assert.equal(held.filter((e) => e.type === 'shot').length, 0)
  assert.ok(handling(w.player))
  assert.equal(
    lobs(
      run(w, 0.3, () => ({})),
      'throw',
    ).length,
    1,
  )
  run(w, 0.5, () => ({}))
  assert.ok(!handling(w.player))
  assert.ok(run(w, 0.3, () => ({ fire: true })).some((e) => e.type === 'shot'))
})

test('changing the weapon puts a held grenade away without losing it', () => {
  const w = field()
  run(w, 0.6, () => ({ lob: 'frag' }))
  const events = run(w, 1, (i) => ({ lob: i < 2 ? 'frag' : null, slot: i === 0 ? 1 : -1 }))
  assert.equal(lobs(events, 'throw').length, 0)
  assert.equal(w.player.pouch?.frag, FRAGS)
})

test('the drawn arc is the way the grenade takes', () => {
  const w = field()
  run(w, 0.6, () => ({ lob: 'frag' }))
  const arc = arcOf(w, w.player, 'frag', STEP)
  run(w, 0.15, () => ({}))
  const t = w.lobs[0]
  const before = Math.round(t.age / STEP)
  run(w, 1, () => ({}))
  assert.ok(dist(t.pos, arc[before + Math.round(1 / STEP)]) < 0.05)
})

test('a frag bounces, comes to rest and bursts three seconds after the throw', () => {
  const w = field()
  const events = run(w, 0.5, tap('frag'))
  const t = w.lobs[0]
  events.push(...run(w, FUSE.frag - t.age - 0.1, () => ({})))
  assert.ok(lobs(events, 'bounce').length >= 1)
  assert.equal(lobs(events, 'burst').length, 0)
  assert.ok(t.pos[1] > 0 && t.pos[1] < 0.3)
  const end = run(w, 0.3, () => ({}))
  assert.equal(lobs(end, 'burst').length, 1)
  assert.equal(end.filter((e) => e.type === 'explode').length, 1)
  assert.equal(w.lobs.length, 0)
})

test('a frag never leaves through a wall or the ground', () => {
  for (let i = 0; i < 40; i++) {
    const w = field()
    const yaw = (i / 40) * Math.PI * 2
    w.player.pos = [-10, 0, 24]
    let low = 1
    const inside = (p: Vec3): boolean => p[0] < -13 && p[0] > -23 && p[2] > 19 && p[2] < 29 && p[1] < 5.9
    for (let k = 0; k < 190; k++) {
      step(w, { ...idle(yaw, -0.4 + (i % 5) * 0.2), lob: k < 3 ? 'frag' : null })
      for (const t of w.lobs) {
        low = Math.min(low, t.pos[1])
        assert.ok(!inside(t.pos), `turn ${i} went into the house`)
      }
    }
    assert.ok(low > 0.02)
  }
})

test('the blast kills close by, hurts further out and stops at walls', () => {
  assert.ok(blastAt(DEADLY) >= 100)
  assert.ok(blastAt(DEADLY + 0.1) < 100)
  assert.equal(blastAt(HURTS), 0)
  const at = (gap: number): Actor => {
    const w = field(1)
    const foe = w.actors[1]
    const spot: Vec3 = [-28, 0, 10]
    put(w, 'frag', [-28, 0.1, 10 + gap]).age = FUSE.frag - 0.05
    run(
      w,
      0.2,
      () => ({}),
      () => (foe.pos = [...spot]),
    )
    return foe
  }
  assert.ok(!at(2.5).alive)
  const hurt = at(5)
  assert.ok(hurt.alive && hurt.health < 100)
  assert.equal(at(8).health, 100)
  const w = field(1)
  const foe = w.actors[1]
  put(w, 'frag', [-12.5, 0.1, 24]).age = FUSE.frag - 0.05
  run(
    w,
    0.2,
    () => ({}),
    () => (foe.pos = [-15, 7, 24]),
  )
  assert.equal(foe.health, 100)
})

test('a kill with a frag counts for the thrower, and the own frag hurts', () => {
  const w = field(1)
  const foe = w.actors[1]
  put(w, 'frag', [-28, 0.1, 10]).age = FUSE.frag - 0.05
  const events = run(
    w,
    0.2,
    () => ({}),
    () => (foe.pos = [-28, 0, 9]),
  )
  const kill = events.find((e) => e.type === 'kill')
  assert.ok(kill?.type === 'kill' && kill.kill.cause === 'frag' && kill.kill.by === w.player.id)
  assert.equal(w.player.kills, 1)
  put(w, 'frag', [HERE[0], 0.1, HERE[2] - 1]).age = FUSE.frag - 0.05
  run(w, 0.2, () => ({}))
  assert.ok(!w.player.alive)
  assert.equal(w.player.kills, 1)
})

test('a shot at a frag in the air sets it off and it counts for the shooter', () => {
  const w = field(1)
  const [p, foe] = w.actors
  p.slot = 1
  const t = put(w, 'frag', [-28, 2, 12], foe)
  const d = norm(sub(t.pos, eyeOf(p)))
  p.yaw = yawOf(d)
  p.pitch = pitchOf(d)
  launch(w, p, d, 0)
  const events = run(
    w,
    0.2,
    () => ({ yaw: p.yaw, pitch: p.pitch }),
    () => (foe.pos = [-28, 0, 11]),
  )
  const end = lobs(events, 'burst')
  assert.ok(end.length === 1 && end[0].shot)
  assert.ok(!foe.alive && p.kills === 1)
  assert.ok(events.some((e) => e.type === 'score' && e.award === 'setoff'))
})

test('held time holds a grenade in the air and its fuse', () => {
  const far = (slow: boolean): number => {
    const w = field()
    w.player.pouch = undefined
    const t = put(w, 'frag', [-28, 3, 20])
    t.vel = [0, 0, -12]
    if (slow) w.slow = 1
    w.slowing = slow
    w.charge = 1
    run(w, 0.5, () => ({}))
    return 20 - t.pos[2] + t.age * 1e-6
  }
  assert.ok(far(false) > 5)
  assert.ok(far(true) < 0.5)
})

test('whoever looks at the flash goes blind longest, whoever looks away hardly', () => {
  const w = field()
  const p = w.player
  const at: Vec3 = [-28, 1.5, 25]
  p.yaw = 0
  const towards = dazzle(w, p, at)
  p.yaw = Math.PI / 2
  const aside = dazzle(w, p, at)
  p.yaw = Math.PI
  assert.equal(dazzle(w, p, at), 0)
  assert.ok(towards > 2.9 && towards <= BLIND_MOST)
  assert.ok(aside < towards)
  p.yaw = 0
  assert.ok(dazzle(w, p, [-28, 1.5, 5]) < towards)
  p.pos = [-10, 0, 24]
  p.yaw = Math.PI / 2
  assert.equal(dazzle(w, p, [-25, 1.5, 24]), 0)
})

test('the thrower goes blind too, and sees again', () => {
  const w = field()
  put(w, 'flash', [-28, 1.5, 25]).age = FUSE.flash - 0.02
  run(w, 0.1, () => ({}))
  assert.ok((w.player.blind ?? 0) > 2)
  run(w, BLIND_MOST, () => ({}))
  assert.equal(w.player.blind, 0)
})

test('nobody sees through smoke until it has thinned out', () => {
  const w = field(1)
  const [p, foe] = w.actors
  foe.pos = [-28, 0, 12]
  assert.ok(sees(w, p, foe))
  w.clouds.push(cloudAt(w.field, 1, [-28, 0.1, 21], 2))
  assert.ok(!sees(w, p, foe) && !sees(w, foe, p))
  const beside = haze(w, [-38, 1.5, 30], [-38, 1.5, 12])
  assert.ok(beside < 0.05, `beside the cloud ${beside}`)
  w.clouds[0].age = CLOUD_LIFE - 0.3
  assert.ok(sees(w, p, foe))
  run(w, 1, () => ({}))
  assert.equal(w.clouds.length, 0)
})

test('smoke hides a fighter for about ten seconds and reaches about four and a half metres', () => {
  const w = field()
  const c = cloudAt(w.field, 1, [-28, 0.1, 10])
  w.clouds.push(c)
  let hidden = 0
  for (c.age = 0; c.age < CLOUD_LIFE; c.age += 0.1) if (veiled(w, [-28, 1.5, 20], [-28, 1.2, 0])) hidden += 0.1
  assert.ok(hidden > 9 && hidden < 12, `hidden for ${hidden} s`)
  c.age = 5
  let wide = 0
  for (let x = 0; x < 8; x += 0.1) if (haze(w, [-28 + x, 1.3, 20], [-28 + x, 1.3, 0]) > 0.4) wide = x
  assert.ok(wide > 3.6 && wide < 5.4, `${wide} m wide`)
})

test('a smoke thrown stands where it lands', () => {
  const w = field()
  const events = run(w, 3, tap('smoke'))
  const [end] = lobs(events, 'burst')
  assert.equal(end.kind, 'smoke')
  assert.equal(w.clouds.length, 1)
  assert.ok(dist(w.clouds[0].at, end.at) < 1.5)
  assert.ok(partAt(w.player, 'chest')[2] - end.at[2] > 8)
})

test('never more clouds hide people than the view has room to draw, and the newest stay', () => {
  const w = createWorld(prepare(yard()), 3)
  for (let id = 1; id <= CLOUD_ROOM + 4; id++) addCloud(w, cloudAt(w.field, id, [-28, 0.1, 10]))
  assert.equal(w.clouds.length, CLOUD_ROOM)
  assert.equal(w.clouds.at(-1)?.id, CLOUD_ROOM + 4)
  assert.equal(w.clouds.at(-1)?.age, 0)
})
