import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame } from '../src/game/game.ts'
import type { Game } from '../src/game/game.ts'
import type { Parts } from '../src/game/present.ts'
import { copyOf, createNotes } from '../src/moment/rerun.ts'
import type { Notes } from '../src/moment/rerun.ts'
import { RATE } from '../src/moment/reel.ts'
import { TAPE, TIMES } from '../src/moment/script.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import type { Kill, Rules, World } from '../src/sim/types.ts'
import { createWorld, deploy, step, STEP } from '../src/sim/world.ts'
import { ending } from '../src/view/hud/race.ts'
import { firstOf, hollowParts } from '../tools/hollow.ts'
import { loadGround } from '../tools/net-rig.ts'

const ground = loadGround()
const SEED = 5
const SHORT: Partial<Rules> = { length: 45, cinema: true }

const steps = (seconds: number): number => Math.round(seconds * RATE)

test('a copy of a world takes the same way with the same keys', () => {
  const w = createWorld(ground, SEED)
  deploy(w)
  const mind = createPilot(SEED)
  for (let i = 0; i < steps(3); i++) {
    const throws = i > steps(2) && i < steps(2.5)
    step(w, { ...pilot(w, mind, STEP), lob: throws ? 'frag' : null })
  }
  const twin = copyOf(w)
  assert.equal(twin.actors[0], twin.player)
  assert.equal(twin.lobs.length, 1, 'the copy is taken while a grenade flies')
  for (let i = 0; i < steps(8); i++) {
    const c = { ...pilot(w, mind, STEP) }
    step(w, c)
    step(twin, { ...c })
  }
  assert.equal(w.lobs.length, 0)
  assert.deepEqual(twin, w)
})

interface Match {
  w: World
  notes: Notes
  kills: Kill[]
}

function play(seed: number, each?: (w: World, t: number) => void): Match {
  const w = createWorld(ground, seed, SHORT)
  deploy(w)
  const mind = createPilot(seed)
  const notes = createNotes()
  const kills: Kill[] = []
  for (let t = 0; !w.over || w.overFor < TIMES.alone; t++) {
    const c = { ...pilot(w, mind, STEP) }
    each?.(w, t)
    notes.before(w, c)
    const events = step(w, c)
    notes.after(w, events)
    for (const e of events) if (e.type === 'kill') kills.push(e.kill)
  }
  return { w, notes, kills }
}

test('the match against bots runs again from a copy and the keys', () => {
  const { w, notes, kills } = firstOf('a moment of the player', (seed) => {
    const match = play(seed)
    return match.notes.best?.chain.by === match.w.player.id ? match : null
  })
  const { best } = notes
  assert.ok(best)
  const { by, deeds, human } = best.chain
  assert.equal(human, true)
  assert.equal(by, w.player.id)
  assert.equal(best.name, w.player.name)
  for (const { kill } of deeds) assert.ok(kills.includes(kill))
  const film = best.film(ground, best.from)
  assert.ok(Math.abs(film.at - best.from) < 2)
  assert.notEqual(film.world.player.id, by)
  assert.ok(film.find(by)?.alive, 'the player is one of the soldiers now')
  const again: { at: number; victim: number }[] = []
  let pace = 0
  while (!film.done) {
    const { at } = film
    for (const e of film.step())
      if (e.type === 'kill' && e.kill.by === by) again.push({ at: film.at, victim: e.kill.victim })
    assert.equal(film.world.cinema, null)
    pace = Math.max(pace, film.at - at)
  }
  assert.ok(pace < 2, 'the bullet camera takes no time')
  assert.deepEqual(
    again.map(({ victim }) => victim),
    deeds.map(({ kill }) => kill.victim),
  )
  again.forEach(({ at }, i) => assert.ok(Math.abs(at - deeds[i].tick) < 2, `kill ${i} at ${at}, was ${deeds[i].tick}`))
  assert.ok(best.to - deeds[deeds.length - 1].tick <= TAPE.after * RATE + 1)
  const first = best.film(ground, best.from)
  assert.ok(first.at < film.at, 'and it can be shown twice')
})

test('a change from outside makes the notes begin anew', () => {
  const cut = steps(20)
  const best = firstOf('a moment', (seed) => {
    const { notes } = play(seed, (w, t) => {
      if (t === cut) w.rules.cinema = false
    })
    return notes.best
  })
  const film = best.film(ground, best.from)
  const again: number[] = []
  while (!film.done)
    for (const e of film.step()) if (e.type === 'kill' && e.kill.by === best.chain.by) again.push(e.kill.victim)
  assert.deepEqual(
    again,
    best.chain.deeds.map(({ kill }) => kill.victim),
  )
})

interface Table {
  game: Game
  parts: Parts
}

function table(seed: number, rules = SHORT): Table {
  const parts = hollowParts(ground.level, () => undefined)
  const game = createGame(ground, parts)
  game.start(seed, rules)
  game.auto = createPilot(seed)
  return { game, parts }
}

test('after the match against bots the replay runs by itself and changes nothing', () => {
  const seed = firstOf('a moment', (n) => {
    const { game } = table(n)
    while (!game.world.over || game.world.overFor < TIMES.alone) game.tick()
    return game.replay.source?.best ? n : null
  })
  const [seen, plain] = [table(seed), table(seed)]
  plain.game.replay.source = null
  let on = 0
  let first = 0
  for (let i = 0; !seen.game.world.over || seen.game.world.overFor < TIMES.alone + TIMES.most + 0.5; i++) {
    seen.game.advance(STEP)
    plain.game.advance(STEP)
    if (seen.game.world.over || i % 60 === 0) assert.deepEqual(seen.game.world, plain.game.world)
    assert.equal(plain.game.replay.on, false)
    if (seen.game.world.over && !on) assert.equal(seen.game.replay.busy, true, 'the result has to wait')
    if (!seen.game.replay.on) continue
    first ||= seen.game.world.overFor
    on++
  }
  assert.ok(on > (TAPE.least + TAPE.after) * RATE, `${on} steps`)
  assert.ok((on + steps(TIMES.leave)) / RATE <= TIMES.most + 0.05, `${on / RATE} s`)
  assert.ok(first >= TIMES.alone && first < TIMES.alone + 0.4, `began after ${first} s`)
  const { replay } = seen.game
  assert.equal(replay.busy, false)
  assert.equal(replay.shade, 1)
  replay.stop()
  replay.source = null
  seen.game.advance(STEP)
  assert.ok(replay.shade > 0.9, 'behind the result the picture opens softly')
  for (let i = 0; i < steps(TIMES.open); i++) seen.game.advance(STEP)
  assert.ok(replay.shade < 0.01, `still ${replay.shade} dark`)
})

test('without a chain the result after the match against bots comes as early as ever', () => {
  const { game } = table(SEED, { ...SHORT, length: 1 })
  while (!game.world.over || game.world.overFor < TIMES.alone + 0.1) game.advance(STEP)
  assert.equal(game.replay.busy, false)
  assert.equal(game.replay.on, false)
})

test('after the match against bots nobody is promised a next round', () => {
  const w = createWorld(ground, SEED, SHORT)
  assert.equal(ending(w), '')
  w.rules.free = true
  assert.match(ending(w), /NEXT ROUND IN/)
})
