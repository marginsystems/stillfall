import assert from 'node:assert/strict'
import test from 'node:test'
import { deedOf, hitsIn, LEAVES, shotOf, shotsIn } from '../src/game/deed.ts'
import { AGAIN, prepareKillcam } from '../src/game/killcam.ts'
import type { Joints, Killcam, Moment } from '../src/game/killcam.ts'
import { createReplay } from '../src/game/replay.ts'
import type { Film, Replay } from '../src/game/replay.ts'
import { createMirror } from '../src/net/mirror.ts'
import type { Mirror } from '../src/net/mirror.ts'
import { isNews } from '../src/net/news.ts'
import type { Fresh } from '../src/net/news.ts'
import { readSnapshot, writeScene, writeSnapshot } from '../src/net/scene.ts'
import type { Scene } from '../src/net/scene.ts'
import { bodyOf } from '../src/net/tape.ts'
import type { Reel } from '../src/net/tape.ts'
import { createArena, enter, PATIENCE, REDEPLOY, stepArena } from '../src/sim/arena.ts'
import type { Arena } from '../src/sim/arena.ts'
import { eyeOf, partAt } from '../src/sim/body.ts'
import { cast } from '../src/sim/collide.ts'
import type { ArmId } from '../src/sim/kinds.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, Controls, SimEvent } from '../src/sim/types.ts'
import { dist, pitchOf, scale, sub } from '../src/sim/vec.ts'
import { prepare, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())
const NOWHERE: Joints = { joint: () => null, muzzle: () => null }
const WALK = 90
const SCOPED = 90

interface Match {
  w: Arena
  a: Actor
  v: Actor
  mirror: Mirror
  replay: Replay
  scenes: Scene[]
  heard: SimEvent[]
  on: number
  step(killer: Partial<Controls>, victim?: Partial<Controls>): Film | null
}

function match(weapon: ArmId, gap: number, human = true, watched = true): Match {
  const w = createArena(ground, 2)
  const v = enter(w, 'Bo', 11)
  const a = human ? enter(w, 'Ana', 9) : w.actors.find((o) => !o.human)
  assert.ok(a)
  for (const o of w.actors) if (o !== a && o !== v) Object.assign(o, { pos: [50, 0, -50], alive: false, deadFor: -99 })
  const slot = a.guns.findIndex((g) => g.id === weapon)
  assert.ok(slot >= 0 || !human)
  Object.assign(a, { pos: [-9, 0, 45], yaw: 0, pitch: 0, slot: Math.max(0, slot), shield: 0 })
  Object.assign(v, { pos: [-9, 0, 45 - gap], yaw: Math.PI, shield: 0 })
  let now = 0
  const mirror = createMirror(
    ground,
    () => now,
    () => undefined,
  )
  const replay = createReplay(ground, () => 0)
  let news: Fresh[] = []
  const m: Match = {
    w,
    a,
    v,
    mirror,
    replay,
    scenes: [],
    heard: [],
    on: 0,
    step(killer, victim = {}) {
      now += STEP
      const pitch = pitchOf(sub(partAt(v, 'chest'), eyeOf(a)))
      const given = replay.order({ ...idle(v.yaw, 0), ...victim }, mirror.world)
      const aimed = { ...idle(a.yaw, pitch), ...killer }
      const told = stepArena(w, (o) => [{ ...(o === a ? aimed : given), view: w.tick - 1 }])
      news.push(...told.filter(isNews).map((event) => ({ tick: w.tick, event })))
      if (w.tick % 2 === 0) {
        const bytes = writeSnapshot(w, writeScene(w, news), v, 0, [])
        const got = readSnapshot(bytes)
        assert.ok(got)
        m.scenes.push(got.scene)
        mirror.take(bytes)
        news = []
      }
      m.heard = mirror.step(given)
      if (watched) replay.hear(m.heard, mirror, 'surveyor')
      const film = replay.step(STEP, NOWHERE)
      if (film) m.on++
      return film
    },
  }
  return m
}

function pressed(press: Partial<Controls>, i: number): Partial<Controls> {
  const pace = press.aim ? SCOPED : 3
  return press.fire ? { ...press, fire: i % pace === pace - 1 } : press
}

function killed(weapon: ArmId, gap: number, press: Partial<Controls>, human = true): Match {
  const m = match(weapon, gap, human)
  for (let i = 0; i < WALK; i++) m.step({})
  for (let i = 0; i < 400 && m.v.alive; i++) m.step(pressed(press, i))
  assert.equal(m.v.alive, false, `${weapon} did not kill`)
  return m
}

function cutOf(weapon: ArmId, gap: number, press: Partial<Controls>): { m: Match; reel: Reel } {
  const m = match(weapon, gap, true, false)
  for (let i = 0; i < WALK; i++) m.step({})
  let reel: Reel | null = null
  for (let i = 0; i < 400 && !reel; i++) {
    m.step(pressed(press, i))
    if (m.scenes.at(-1)?.news.some((n) => n.event.type === 'kill')) reel = m.mirror.tape.cut()
  }
  assert.ok(reel)
  for (let i = 0; i < 60; i++) m.step({})
  return { m, reel }
}

function camOf(reel: Reel): Killcam {
  const v = reel.stand(reel.me, reel.fall.tick - 1)
  assert.ok(v)
  const plan = prepareKillcam({
    ground,
    reel,
    kill: reel.fall.kill,
    shown: reel.fall.tick + LEAVES * 60,
    leaving: { pos: [v.pos[0], v.pos[1] + 1, v.pos[2]], drift: [0, -2, 0], ahead: [0, 0, 1] },
    since: LEAVES,
    look: () => null,
  })
  for (;;) {
    const next = plan.next()
    if (!next.done) continue
    assert.ok(next.value)
    return next.value
  }
}

function roll(cam: Killcam): { s: number; moment: Moment }[] {
  const out: { s: number; moment: Moment }[] = []
  for (let s = cam.moments.start; s < cam.moments.end; s += STEP)
    out.push({ s: s + STEP, moment: cam.step(STEP, NOWHERE) })
  return out
}

const WAYS: readonly (readonly [ArmId, number, Partial<Controls>])[] = [
  ['carbine', 22, { fire: true }],
  ['sniper', 30, { fire: true, aim: true }],
  ['pistol', 4, { fire: true }],
  ['saw', 9, { fire: true }],
  ['tools', 9, { fire: true }],
  ['knife', 1.3, { melee: true }],
]

test('the tape gives back every body where the server had it', () => {
  const { m, reel } = cutOf('carbine', 22, { fire: true })
  let seen = 0
  for (const scene of m.scenes)
    for (const f of scene.fighters) {
      if (!f.alive || scene.tick < reel.first || scene.tick > reel.last) continue
      const got = reel.stand(f.id, scene.tick)
      assert.ok(got)
      assert.equal(bodyOf(got), bodyOf(f))
      assert.ok(dist(got.pos, f.pos) < 1e-9)
      seen++
    }
  assert.ok(seen > 100)
  assert.equal(m.mirror.tape.cut(), null)
})

for (const [weapon, gap, press] of WAYS)
  test(`a kill with the ${weapon} runs back, then slowly forward, and ends on the hit`, () => {
    const { reel } = cutOf(weapon, gap, press)
    const deed = deedOf(reel)
    assert.ok(deed)
    assert.equal(deed.follow, gap > 7 && deed.gun !== null)
    const cam = camOf(reel)
    const { start, arrive, shot, hit, end } = cam.moments
    assert.ok(end <= PATIENCE - 0.3 + 1e-9)
    assert.ok(shot - arrive >= 0.5)
    for (let s = start + 0.35; s < end; s += STEP) {
      const rate = (cam.tape(s + 0.01) - cam.tape(s)) / 0.01 / 60
      if (s < arrive - 0.05) assert.ok(rate < 0.01, `time runs on at ${s}`)
      else if (s > arrive + 0.05) assert.ok(rate > 0 && rate < 1, `time runs at ${rate} at ${s}`)
    }
    assert.ok(Math.abs(cam.tape(shot) - deed.release.tick) < 0.01)
    const frames = roll(cam)
    const deaths = frames.filter(({ moment }) => moment.events.some((e) => e.type === 'death' && e.id === cam.own))
    assert.equal(deaths.length, 1)
    assert.ok(Math.abs(deaths[0].s - hit) < 2 * STEP)
    assert.ok(cam.own >= AGAIN)
  })

test('a round belongs to the hit its flight ends at, and stops there', () => {
  const { reel } = cutOf('carbine', 22, { fire: true })
  const cam = camOf(reel)
  const news = reel.news(-1, Infinity)
  const [hit] = hitsIn(news)
  const shot = shotOf(shotsIn(news), hit)
  assert.ok(shot)
  const flight = (dist(shot.event.at, hit.event.at) / 480) * 60
  assert.ok(Math.abs(hit.tick - shot.tick - flight) < 1.5)
  let furthest = Infinity
  for (let s = cam.moments.start; s < cam.moments.end; s += STEP) {
    cam.step(STEP, NOWHERE)
    for (const b of cam.world.bullets) if (b.id === 2e6 + shot.event.bullet) furthest = Math.min(furthest, b.pos[2])
  }
  assert.ok(furthest < Infinity && furthest > hit.event.at[2] - 0.5, `the round flies to ${furthest.toFixed(1)}`)
})

test('a later shot that misses the line of the hit is not taken for the deadly one', () => {
  const { reel } = cutOf('sniper', 30, { fire: true, aim: true })
  const { release } = deedOf(reel) ?? {}
  assert.ok(release)
  const beside: Reel = {
    ...reel,
    last: reel.last,
    news: (after, upTo) => [
      ...reel.news(after, upTo),
      {
        tick: release.tick + 1,
        event: {
          type: 'shot',
          id: reel.fall.kill.by,
          weapon: 'sniper',
          at: [release.at[0] + 0.12, release.at[1], release.at[2]],
          dir: release.dir,
          bullet: 999,
        },
      },
    ],
  }
  assert.equal(deedOf(beside)?.release.bullet, release.bullet)
})

test('of two thrown tools the one that hit is the deadly one', () => {
  const { reel } = cutOf('tools', 9, { fire: true })
  const { release } = deedOf(reel) ?? {}
  assert.ok(release)
  const second: Reel = {
    ...reel,
    last: reel.last,
    news: (after, upTo) =>
      reel
        .news(after, upTo)
        .flatMap((n) =>
          n.event.type === 'throw' && n.tick === release.tick
            ? [n, { tick: n.tick + 3, event: { ...n.event, thrown: 998 } }]
            : [n],
        ),
  }
  assert.equal(deedOf(second)?.release.tick, release.tick)
})

test('a thrown tool falls in the film as it fell in the match', () => {
  const cam = camOf(cutOf('tools', 9, { fire: true }).reel)
  const falls = new Set<number>()
  for (let s = cam.moments.start; s < cam.moments.end; s += STEP) {
    cam.step(STEP, NOWHERE)
    for (const t of cam.world.thrown) falls.add(t.vel[1])
  }
  assert.ok(falls.size > 4)
})

test('a tool thrown a little past somebody bends to them in the film without a jump', () => {
  const cam = camOf(cutOf('tools', 20, { fire: true, yaw: 0.1 }).reel)
  let last: Vec3 | null = null
  let before = 0
  let most = 0
  for (let s = cam.moments.start; s < cam.moments.end; s += STEP) {
    cam.step(STEP, NOWHERE)
    const tick = cam.tape(s)
    const at = s > cam.moments.shot ? (cam.world.thrown.at(-1)?.pos ?? null) : null
    if (last && at) most = Math.max(most, dist(at, last) / Math.max(0.5, tick - before))
    last = at
    before = tick
  }
  assert.ok(most > 0 && most < 0.75, `the tool jumps ${most.toFixed(2)} m`)
})

test('the camera goes through no wall and never jumps', () => {
  for (const [weapon, gap, press] of WAYS) {
    const cam = camOf(cutOf(weapon, gap, press).reel)
    const { start, end } = cam.moments
    let last = cam.flight.at(start)
    for (let s = start + STEP; s < end; s += STEP) {
      const next = cam.flight.at(s)
      const way = sub(next.pos, last.pos)
      const length = Math.hypot(...way)
      assert.ok(length < 1.2, `${weapon} leaps ${length} m at ${s}`)
      if (length > 1e-4) assert.equal(cast(ground.field, last.pos, scale(way, 1 / length), length, true), null)
      last = next
    }
  }
})

test('the kill cam runs for a human, and is over before the return', () => {
  const m = killed('carbine', 22, { fire: true })
  let film: Film | null = null
  let slowest = 0
  for (let i = 0; i < 400 && !m.v.alive; i++) {
    film = m.step({})
    if (film) slowest = Math.min(slowest, film.world.scale)
    if (film) assert.equal(m.replay.credit?.kill.byName, film.live.feed.at(-1)?.byName)
  }
  assert.ok(m.on > 200)
  assert.ok(slowest < -0.9)
  for (let i = 0; i < 30; i++) film = m.step({})
  assert.equal(film, null)
  assert.equal(m.replay.credit, null)
  assert.equal(m.mirror.world.player.alive, true)
})

test('a kill by a custodian shows no film', () => {
  const m = match('carbine', 22, false)
  for (let i = 0; i < 20; i++) m.step({})
  const { kill } = cutOf('carbine', 22, { fire: true }).reel.fall
  const by = m.mirror.world.actors.find((a) => a !== m.mirror.world.player)
  assert.ok(by && !by.human)
  const told: SimEvent = { type: 'kill', kill: { ...kill, by: by.id, victim: m.mirror.world.player.id } }
  m.replay.hear([told], m.mirror, 'surveyor')
  assert.equal(m.replay.credit, null)
  by.human = true
  const own = { ...told, kill: { ...told.kill, by: m.mirror.world.player.id } }
  m.replay.hear([own], m.mirror, 'surveyor')
  assert.equal(m.replay.credit, null)
})

test('space skips to the earliest return, and a held trigger does not', () => {
  const back = (held: Partial<Controls>): number => {
    const m = killed('carbine', 22, { fire: true })
    let steps = 0
    for (; steps < 400 && !m.v.alive; steps++) m.step({}, held)
    return steps
  }
  const alone = back({})
  assert.equal(back({ fire: true }), alone)
  assert.ok(alone * STEP > REDEPLOY + 1 && alone * STEP < PATIENCE, `back after ${alone * STEP}`)

  const m = killed('carbine', 22, { fire: true })
  for (let i = 0; i < 20; i++) m.step({})
  m.step({}, { jump: true })
  assert.equal(m.replay.credit?.asked, true)
  let waited = 21
  for (; waited < 400 && !m.v.alive; waited++) m.step({})
  assert.ok(Math.abs(waited * STEP - REDEPLOY) < 0.1, `back after ${waited * STEP}`)
})
