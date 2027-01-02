import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import type { Cue } from '../src/audio/contract.ts'
import { createGame, SILENT } from '../src/game/game.ts'
import type { Game } from '../src/game/game.ts'
import type { Parts } from '../src/game/present.ts'
import { createParty } from '../src/lab/party.ts'
import type { Guest, Party } from '../src/lab/party.ts'
import { createProjector } from '../src/moment/projector.ts'
import { createRecorder } from '../src/moment/recorder.ts'
import type { Moment, Recorder } from '../src/moment/recorder.ts'
import { RATE } from '../src/moment/reel.ts'
import { LENS, PACE, TIMES } from '../src/moment/script.ts'
import { readSnapshot } from '../src/net/scene.ts'
import { BOARD } from '../src/sim/arena.ts'
import { clear } from '../src/sim/collide.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import { idle } from '../src/sim/player.ts'
import type { Vec3 } from '../src/sim/level.ts'
import type { Controls } from '../src/sim/types.ts'
import { dist, norm, sub, up } from '../src/sim/vec.ts'
import { STEP } from '../src/sim/world.ts'
import type { Badge } from '../src/view/badge/index.ts'
import type { Arms, Effects, Look, Soldiers, Stage, WorldView } from '../src/view/contract.ts'
import type { Hud } from '../src/view/hud/hud.ts'
import { loadGround } from '../tools/net-rig.ts'

const ground = loadGround()
const GUESTS: readonly Guest[] = [
  { name: 'Ana', look: 'watchman' },
  { name: 'Bruno', look: 'diver' },
  { name: 'Cleo', look: 'aviator' },
]

function hollow<T extends object>(own: Partial<T>): T {
  return new Proxy(own, { get: (o, key) => (key in o ? (Reflect.get(o, key) as unknown) : () => undefined) }) as T
}

interface Seat {
  game: Game
  party: Party
  parts: Parts
  cues: Cue[]
  step(): void
}

function fakeParts(cues: Cue[]): Parts {
  const look: Look = {
    slow: 0,
    hurt: 0,
    flash: 0,
    scope: 0,
    starry: 0,
    focus: 0,
    blur: 0,
    cinema: 0,
    shake: 0,
    fade: 0,
    exposure: 1,
  }
  const same = (v: Vector3): Vector3 => v
  return {
    stage: hollow<Stage>({ camera: new PerspectiveCamera(60, 16 / 9, 0.05, 3000), look }),
    world: hollow<WorldView>({ level: ground.level, shelter: () => 0 }),
    soldiers: hollow<Soldiers>({ parade: undefined, joint: () => false, muzzle: () => false }),
    arms: hollow<Arms>({ root: new Group(), kick: (v) => v.set(0, 0, 0), muzzle: same, eject: same }),
    fx: hollow<Effects>({}),
    hud: hollow<Hud>({ moment: null, visible: true }),
    badge: hollow<Badge>({ live: false }),
    sound: { ...SILENT, play: (cue) => void cues.push(cue) },
  }
}

function sit(seed: number, recorded: boolean, party = createParty(ground, seed, GUESTS)): Seat {
  const cues: Cue[] = []
  const parts = fakeParts(cues)
  const game = createGame(ground, parts)
  const mind = createPilot(seed)
  const driver = (w: Game['world'], c: Controls): Controls =>
    w.player.alive ? { ...pilot(w, mind, STEP) } : { ...idle(c.yaw, 0), jump: w.player.deadFor > 2 && w.tick % 9 === 0 }
  game.driver = driver
  game.join(party.mirror, recorded ? party.recorder : null)
  return {
    game,
    party,
    parts,
    cues,
    step() {
      party.tick(false)
      game.advance(STEP)
    },
  }
}

const BODY = [1, 1.3, 1.6]
const SEED = 2
const TWINS = 19
const LAST = 50

test('a replay leaves the live match alone', () => {
  const [seen, plain] = [true, false].map((recorded) => sit(SEED, recorded))
  const both = [seen, plain]
  for (const { party } of both) party.host.arena.clock = party.host.arena.rules.length - LAST
  const step = (): void => {
    for (const s of both) s.step()
    assert.equal(plain.game.replay.on, false)
  }
  const same = (): void => {
    assert.deepEqual(seen.game.world, plain.game.world)
    assert.deepEqual(seen.party.host.arena.actors, plain.party.host.arena.actors)
  }
  const { arena } = seen.party.host
  while (!arena.over) step()
  same()
  const round = arena.round
  const shown: number[] = []
  let beat = seen.game.world.beat ?? 0
  while (arena.round === round) {
    const before = arena.overFor
    step()
    same()
    const now = seen.game.world.beat ?? 0
    assert.ok(now > beat && now - beat < 4, `the live match went from ${beat} to ${now}`)
    beat = now
    if (seen.game.replay.on) shown.push(before)
    assert.equal(seen.parts.hud.moment !== null, shown.length > 0 && seen.game.world.over)
  }
  assert.ok(shown.length > 3 * RATE, `${shown.length} steps of replay`)
  assert.ok(shown[0] >= TIMES.alone - 0.1, `began after ${shown[0]} s`)
  assert.ok((shown.at(-1) ?? 9) < BOARD - 0.2, `ended after ${shown.at(-1)} s`)
  assert.ok((shown.length + 1) * STEP <= TIMES.most)
  for (let i = 0; i < 2 * RATE; i++) {
    step()
    same()
    assert.equal(seen.game.replay.on, false)
  }
  assert.equal(seen.game.world.over, false)
  assert.equal(seen.parts.hud.moment, null)
  assert.ok(seen.game.world.clock > 1.5, 'the next round runs')
})

interface Taped {
  best: Moment
  trail: Map<number, Map<number, readonly number[]>>
}

function playRound(seed: number): Taped {
  const party = createParty(ground, seed, GUESTS)
  const { arena } = party.host
  arena.clock = arena.rules.length - LAST
  const trail: Taped['trail'] = new Map()
  for (let after = 0; after < 1.2; after += arena.over ? STEP : 0) {
    party.tick(true)
    trail.set(arena.tick, new Map(arena.actors.map((a) => [a.side, [...a.pos]])))
  }
  const { best } = party.recorder
  assert.ok(best)
  return { best, trail }
}

const taped = playRound(SEED)

test('the tape shows everybody where the server had them', () => {
  const { best, trail } = taped
  const film = createProjector(ground, best.tape, best.tape.shots[0].tick + 30)
  const last = best.chain.deeds[best.chain.deeds.length - 1]
  let off = 0
  let count = 0
  while (!film.done && film.at < last.tick + 30) {
    film.step()
    const hero = film.find(best.chain.by)
    const there = trail.get(Math.round(film.at))?.get(best.chain.by)
    if (!hero?.alive || !there) continue
    off = Math.max(off, Math.hypot(...hero.pos.map((v, i) => v - there[i])))
    count++
  }
  assert.ok(count > RATE, `${count} steps`)
  assert.ok(off < 0.25, `${off} m`)
  assert.equal(film.find(last.kill.victim)?.alive, false)
  assert.equal(film.world.player.alive, false)
})

test('whoever dies on the tape is seen falling once, also in the very step of a picture', () => {
  const { tape } = taped.best
  const from = tape.shots[0].tick + 30
  const film = createProjector(ground, tape, from)
  const told = tape.shots
    .flatMap(({ bytes }) => readSnapshot(bytes)?.scene.news ?? [])
    .flatMap(({ tick, event }) => (event.type === 'death' && tick > from + 2 ? [{ tick, id: event.id }] : []))
  const seen: number[] = []
  while (!film.done)
    for (const e of film.step())
      if (e.type === 'death') seen.push(film.world.actors.find((a) => a.id === e.id)?.side ?? 0)
  assert.ok(told.some(({ tick }) => tick % 2 === 0))
  assert.deepEqual(
    seen,
    told.map(({ id }) => id),
  )
})

interface Screen {
  seat: Seat
  on: (seconds: number) => boolean
  hang: (seconds: number) => void
}

function screenFor(recorder: Recorder): Screen {
  const seat = sit(SEED, true)
  const { game } = seat
  const live = game.world
  live.over = true
  game.replay.recorder = recorder
  let at = 0
  return {
    seat,
    on(seconds) {
      for (; at < seconds; at += STEP) {
        live.overFor = at
        game.replay.draw(live, STEP, false, true)
      }
      return game.replay.on
    },
    hang: (seconds) => void (at += seconds),
  }
}

const fixed = (more: Partial<Recorder> = {}): Recorder => ({
  ...createRecorder(() => 0),
  best: taped.best,
  stale: false,
  ...more,
})

function follow(best: Moment): void {
  const { seat, on } = screenFor(fixed({ best }))
  const { camera, look } = seat.parts.stage
  const { by, deeds } = best.chain
  const { victim } = deeds[deeds.length - 1].kill
  const eye = (): Vec3 => [camera.position.x, camera.position.y, camera.position.z]
  let frames = 0
  let slowest = 1
  let end: { away: number; off: number; seen: boolean } | null = null
  for (let t = TIMES.alone; t < BOARD; t += STEP) {
    if (!on(t)) continue
    const film = seat.game.replay.film
    const hero = film?.find(by)
    const last = film?.find(victim)
    if (!film || !hero || !last) continue
    frames++
    assert.equal(look.cinema, 1)
    slowest = Math.min(slowest, 1 - look.slow)
    const ahead = camera.getWorldDirection(new Vector3()).toArray()
    const way = norm(sub(up(last.pos, 0.6), eye()))
    const seen = clear(ground.field, up(last.pos, 0.4), eye())
    end = {
      seen,
      away: dist(eye(), last.pos),
      off: Math.acos(Math.min(1, ahead[0] * way[0] + ahead[1] * way[1] + ahead[2] * way[2])),
    }
    if (film.at >= deeds[deeds.length - 1].tick + LENS.rush.from * RATE) continue
    assert.ok(dist(eye(), hero.pos) < 4, `${dist(eye(), hero.pos)} m away at ${t} s`)
    assert.ok(
      BODY.some((height) => clear(ground.field, up(hero.pos, height), eye())),
      `a wall between at ${t} s`,
    )
  }
  assert.ok(frames > 3 * RATE)
  assert.ok(end)
  assert.ok(end.seen, 'nothing stands before the last one')
  assert.ok(end.away < 7, `${end.away} m from the last one`)
  assert.ok(end.off < 0.2, `${end.off} rad beside the last one`)
  assert.equal(seat.parts.hud.moment?.done, deeds.length)
  assert.ok(slowest < 1 - PACE.slow, 'the last kill looks like stopped time')
  assert.equal(seat.game.replay.on, false)
}

test('the camera stays behind the person, in the open, and then sees the last one fall', () => {
  follow(taped.best)
})

test('with two kills close together the camera goes to the last one', () => {
  const { best } = playRound(TWINS)
  const [last, before] = [...best.chain.deeds].reverse()
  assert.ok(last.tick - before.tick < LENS.eager * RATE)
  assert.notEqual(last.kill.victim, before.kill.victim)
  follow(best)
})

test('nothing worth showing, an old tape or a late arrival: no replay', () => {
  for (const [what, recorder] of Object.entries({ nothing: fixed({ best: null }), old: fixed({ stale: true }) })) {
    const { seat, on } = screenFor(recorder)
    for (let t = 0; t < BOARD; t += 0.1) assert.equal(on(t), false, what)
    assert.equal(seat.parts.hud.moment, null)
  }
  const { seat } = screenFor(fixed())
  const live = seat.game.world
  for (live.overFor = TIMES.alone + 1; live.overFor < BOARD; live.overFor += STEP)
    assert.equal(seat.game.replay.draw(live, STEP, false, true), false)
})

test('a line that falls silent ends a running replay', () => {
  let stale = false
  const recorder = fixed()
  Object.defineProperty(recorder, 'stale', { get: () => stale })
  const { seat, on } = screenFor(recorder)
  assert.equal(on(4), true)
  stale = true
  assert.equal(on(4.1), false)
  assert.equal(seat.parts.hud.moment, null)
  stale = false
  assert.equal(on(6), false, 'and it does not start again')
})

test('a key skips the replay, but not one that was still meant for the fight', () => {
  const { seat, on } = screenFor(fixed())
  const { replay } = seat.game
  assert.equal(replay.press(), false, 'there is nothing to skip yet')
  let begun = 0
  for (let t = 0; !begun; t += STEP) if (on(t)) begun = t
  assert.equal(replay.press(), true)
  assert.equal(replay.on, true, 'the click came from the fight')
  on(begun + TIMES.guard + 0.1)
  assert.equal(replay.press(), true)
  assert.equal(replay.on, false)
  assert.equal(seat.parts.hud.moment, null, 'the board is back')
  assert.equal(replay.press(), false)
  assert.equal(on(BOARD - 0.1), false)
})

test('a short hang is caught up, after a long one the board comes back', () => {
  const { seat, on, hang } = screenFor(fixed())
  on(2.5)
  hang(0.6)
  assert.equal(on(3.2), true)
  let done = 0
  for (let t = 3.2; t < BOARD; t += STEP) if (on(t)) done = seat.parts.hud.moment?.done ?? 0
  assert.equal(done, taped.best.chain.deeds.length)
  const gone = screenFor(fixed())
  assert.equal(gone.on(3), true)
  gone.hang(2)
  assert.equal(gone.on(5.1), false)
  assert.equal(gone.seat.parts.hud.moment, null)
})
