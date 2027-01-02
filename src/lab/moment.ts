import { bothHands } from '../game/carry.ts'
import { createGame, SILENT } from '../game/game.ts'
import type { Game } from '../game/game.ts'
import { prepare, STEP } from '../sim/world.ts'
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
const DRESSING = 2500

const ANA: Guest = { name: 'Ana', look: 'watchman' }
const BRUNO: Guest = { name: 'Bruno', look: 'diver' }
const CLEO: Guest = { name: 'Cleo', look: 'aviator' }

interface Act {
  seed: number
  guests: readonly Guest[]
}

const ACTS: Record<string, Act> = {
  far: { seed: 9, guests: [ANA, BRUNO, CLEO] },
  near: { seed: 6, guests: [ANA, BRUNO, CLEO] },
  bot: { seed: 8, guests: [{ ...ANA, quiet: true }] },
}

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
  let party: Party | null = null
  let playing = ''
  let past = START

  function begin(name: string): Party {
    const { seed, guests } = ACTS[name]
    const p = createParty(ground, seed, guests)
    for (let t = 0; t < LONGEST && !p.host.arena.over; t += STEP) p.tick(true)
    game.driver = (_w, c) => c
    game.join(p.mirror, p.recorder)
    playing = name
    party = p
    past = START
    step(p, false)
    return p
  }

  function step(p: Party, render: boolean): void {
    p.tick(false)
    game.advance(STEP, render)
    const { over, overFor } = p.host.arena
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
    shots: Object.keys(ACTS).flatMap((act) => Object.keys(SCENES).map((scene) => `${act}-${scene}`)),
    async show(shot) {
      const [act, scene] = shot.split('-')
      const reached = SCENES[scene]
      if (playing !== act || !party || reached(past)) {
        begin(act)
        await pause(DRESSING)
      }
      if (!party) return
      for (let t = 0; t < LONGEST && !reached(past); t += STEP) step(party, false)
      for (let i = 0; i < CALM; i++) step(party, true)
      inspect(stage)?.snap()
      stage.draw({ ...game.show.frame, dt: 0, real: 0 })
    },
    advance(seconds) {
      if (!party) return
      for (let t = 0; t < seconds; t += STEP) step(party, t + STEP >= seconds)
      if (past.next > CALM) begin(playing)
    },
    info() {
      const { name = '', words = '', detail = '' } = hud.moment ?? {}
      return { act: playing, name, words, detail, ...past }
    },
  }
})
