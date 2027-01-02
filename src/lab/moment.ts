import { bothHands } from '../game/carry.ts'
import { createGame, SILENT } from '../game/game.ts'
import type { Game } from '../game/game.ts'
import type { Moment } from '../moment/recorder.ts'
import { TIMES } from '../moment/script.ts'
import { BOARD } from '../sim/arena.ts'
import { createPilot } from '../sim/pilot.ts'
import { prepare, STEP } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import { loadArms } from '../view/arms/index.ts'
import { mintBadge } from '../view/badge/index.ts'
import { loadEffects } from '../view/fx/index.ts'
import { loadGadgets } from '../view/gadgets/index.ts'
import { createHud } from '../view/hud/hud.ts'
import { createStage, inspect } from '../view/render/index.ts'
import { loadSoldiers } from '../view/soldiers/index.ts'
import { loadWorld } from '../view/world/index.ts'
import { runBench } from './bench.ts'
import { createParty } from './party.ts'
import type { Guest, Party } from './party.ts'

const CALM = 2
const LONGEST = 300
const SHORT = 90
const DRESSING = 2500
const FAR = 50
const NEAR = 35
const TRIES = 40

const ANA: Guest = { name: 'Ana', look: 'watchman' }
const BRUNO: Guest = { name: 'Bruno', look: 'diver' }
const CLEO: Guest = { name: 'Cleo', look: 'aviator' }
const ALL = [ANA, BRUNO, CLEO]

interface Act {
  guests: readonly Guest[]
  fits: (m: Moment) => boolean
}

const mine = (m: Moment): boolean => m.name === ANA.name
const reach = ({ chain }: Moment): number => chain.deeds[chain.deeds.length - 1].kill.distance

const ACTS: Record<string, Act> = {
  far: { guests: ALL, fits: (m) => !mine(m) && reach(m) > FAR },
  near: { guests: ALL, fits: (m) => !mine(m) && reach(m) < NEAR },
  own: { guests: ALL, fits: mine },
  bot: { guests: [{ ...ANA, quiet: true }], fits: (m) => !mine(m) },
}
const SOLO = { name: 'solo', seed: 14 }

interface Past {
  over: number
  shown: number
  first: number
  last: number
  next: number
}

const START: Past = { over: 0, shown: 0, first: 0, last: 0, next: 0 }

const SCENES: Record<string, (p: Past) => boolean> = {
  board: (p) => p.over > 1.2,
  lead: (p) => p.shown > 0.7,
  first: (p) => p.first > 0.3,
  kill: (p) => p.last > 0.1,
  rush: (p) => p.last > 0.35,
  fall: (p) => p.last > 0.9,
  next: (p) => p.next > 1,
}

const count = (on: boolean, seconds: number): number => (on ? seconds + STEP : 0)
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

function playRound(ground: Ground, seed: number, guests: readonly Guest[]): Party {
  const party = createParty(ground, seed, guests)
  for (let t = 0; t < LONGEST && !party.host.arena.over; t += STEP) party.tick(true)
  return party
}

function seedFor(ground: Ground, name: string): number {
  const { guests, fits } = ACTS[name]
  for (let seed = 1; seed <= TRIES; seed++) {
    const party = playRound(ground, seed, guests)
    for (let t = 0; t < TIMES.alone; t += STEP) party.tick(true)
    const { best } = party.recorder
    if (best && fits(best)) return seed
  }
  throw Error(`No round for ${name} in ${TRIES}`)
}

function overlay(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none'
  document.body.append(canvas)
  return canvas
}

runBench(async (canvas) => {
  const ratio = Number(new URLSearchParams(location.search).get('ratio') ?? 1)
  const stage = createStage(canvas)
  const font = new FontFace('Saira', 'url(ui/saira.woff2)', { weight: '400 900', stretch: '75% 100%' })
  document.fonts.add(await font.load())
  const town = loadWorld(stage.renderer, stage.scene, { progress() {} })
  const [world, soldiers, arms, gadgets, fx, badge] = await Promise.all([
    town,
    loadSoldiers(stage.scene, town),
    loadArms(stage.scene, town),
    loadGadgets(stage.scene, town),
    loadEffects(stage.renderer, stage.scene, town),
    mintBadge(stage.renderer),
  ])
  stage.attach(world, bothHands(arms, gadgets))
  stage.resize(innerWidth, innerHeight, ratio)
  const hud = createHud(overlay(), world.level)
  hud.resize(innerWidth, innerHeight, devicePixelRatio)
  const ground = prepare(world.level)
  const game: Game = createGame(ground, { stage, world, soldiers, arms, gadgets, fx, hud, badge, sound: SILENT })
  const seeds: Record<string, number> = {}
  let party: Party | null = null
  let playing = ''
  let past = START

  function begin(name: string): void {
    playing = name
    past = START
    party = null
    game.auto = game.driver = null
    if (name === SOLO.name) {
      game.start(SOLO.seed, { length: SHORT })
      game.auto = createPilot(SOLO.seed)
      for (let t = 0; t < LONGEST && !game.world.over; t += STEP) game.tick()
    } else {
      party = playRound(ground, (seeds[name] ??= seedFor(ground, name)), ACTS[name].guests)
      game.driver = (_w, c) => c
      game.join(party.mirror, party.recorder)
    }
    step(false)
  }

  function step(render: boolean): void {
    party?.tick(false)
    game.advance(STEP, render)
    const { over, overFor } = game.world
    const { on } = game.replay
    const { done = 0, kills = 0 } = hud.moment ?? {}
    past = {
      over: over ? overFor : past.over,
      shown: count(on || past.shown > 0, past.shown),
      first: count(done > 0 || past.first > 0, past.first),
      last: count((done > 0 && done === kills) || past.last > 0, past.last),
      next: count(!over, past.next),
    }
  }

  return {
    renderer: stage.renderer,
    shots: [...Object.keys(ACTS), SOLO.name].flatMap((act) =>
      Object.keys(SCENES).flatMap((scene) => (act !== SOLO.name || scene !== 'next' ? [`${act}-${scene}`] : [])),
    ),
    async show(shot) {
      const [act, scene] = shot.split('-')
      const reached = SCENES[scene]
      if (playing !== act || reached(past)) {
        begin(act)
        await pause(DRESSING)
      }
      for (let t = 0; t < LONGEST && !reached(past); t += STEP) step(false)
      for (let i = 0; i < CALM; i++) step(true)
      inspect(stage)?.snap()
      stage.draw({ ...game.show.frame, dt: 0, real: 0 })
    },
    advance(seconds) {
      if (!playing) return
      for (let t = 0; t < seconds; t += STEP) step(t + STEP >= seconds)
      if (past.next > CALM || past.over > BOARD + CALM) begin(playing)
    },
    info() {
      const { name = '', words = '', detail = '' } = hud.moment ?? {}
      return { act: playing, name, words, detail, ...past }
    },
  }
})
