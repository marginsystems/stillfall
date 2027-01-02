import type { Cue, Ear, Sound, Taped } from '../audio/contract.ts'
import { createInput } from '../input.ts'
import type { Input } from '../input.ts'
import { createClock } from '../loop.ts'
import type { Vec3 } from '../sim/level.ts'
import { createPilot, pilot } from '../sim/pilot.ts'
import type { Pilot } from '../sim/pilot.ts'
import { idle } from '../sim/player.ts'
import type { Controls, Rules, SimEvent, World } from '../sim/types.ts'
import { clamp, heading, wrap } from '../sim/vec.ts'
import { createWorld, deploy, step, STEP, warm } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import { createPresenter } from './present.ts'
import type { Parts, Presenter, View } from './present.ts'

export type Driver = (w: World, c: Controls) => Controls

export interface Game {
  world: World
  parts: Parts
  show: Presenter
  input: Input
  view: View
  auto: Pilot | null
  driver: Driver | null
  attract: boolean
  tape: Taped[] | null
  tapeTime: number
  onEvent: (e: SimEvent) => void
  start(seed: number, rules?: Partial<Rules>, warmup?: number): void
  lobby(seed: number): void
  tick(): void
  frame(dt: number): void
  advance(seconds: number, render?: boolean): void
}

const TITLE = { clock: 0.048, side: 0.27, sway: 0.05, push: 2, fov: 55 } as const

export const SILENT: Sound = { play() {}, listen() {}, mute() {}, resume() {} }

export function createGame(ground: Ground, parts: Parts): Game {
  const bus: Sound = {
    play(cue: Cue) {
      if (game.tape) game.tape.push({ t: game.tapeTime, cue })
      else if (!game.attract) parts.sound.play(cue)
    },
    listen(ear: Ear, dt: number) {
      if (game.tape) game.tape.push({ t: game.tapeTime, ear })
      else if (!game.attract) parts.sound.listen(ear, dt)
    },
    mute: (on) => parts.sound.mute(on),
    resume: () => parts.sound.resume(),
  }
  const show = createPresenter({ ...parts, sound: bus })
  const input = createInput()
  const clock = createClock()
  const view: View = { yaw: 0, pitch: 0, turnX: 0, turnY: 0, steady: false, board: false, free: null }
  let drift = 0
  let lastYaw = 0
  let lastPitch = 0

  const fresh = (seed: number, rules: Partial<Rules>, warmup: number): void => {
    game.world = createWorld(ground, seed, rules)
    warm(game.world, warmup)
    show.reset(game.world)
    clock.reset()
    input.clear()
  }

  const game: Game = {
    world: createWorld(ground, 1, { allies: 0, foes: 0 }),
    parts,
    show,
    input,
    view,
    auto: null,
    driver: null,
    attract: false,
    tape: null,
    tapeTime: 0,
    onEvent() {},
    start(seed, rules = {}, warmup = 14) {
      fresh(seed, rules, warmup)
      game.attract = false
      view.free = null
      deploy(game.world)
    },
    lobby(seed) {
      fresh(seed, { allies: 5, foes: 6 }, 14)
      game.attract = true
      drift = 0
    },
    tick() {
      const w = game.world
      let c: Controls
      if (game.attract) c = idle()
      else if (game.auto) c = { ...pilot(w, game.auto, STEP) }
      else {
        c = input.read()
        c.yaw += show.rig.swayX
        c.pitch += show.rig.swayY
      }
      if (game.driver) c = game.driver(w, c)
      view.steady = c.hold && w.breath > 0
      if (game.auto || game.driver) {
        view.yaw = c.yaw
        view.pitch = c.pitch
      }
      const events = step(w, c)
      for (const e of events) {
        if (e.type === 'spawn' && e.id === w.player.id) {
          input.face(w.player.yaw, 0)
          view.yaw = lastYaw = w.player.yaw
          view.pitch = lastPitch = 0
          if (game.auto) {
            game.auto.c.yaw = w.player.yaw
            game.auto.c.pitch = 0
          }
        }
        game.onEvent(e)
      }
      show.handle(events, w)
    },
    frame(dt) {
      const alpha = clock.advance(dt, () => game.tick())
      present(alpha, dt, true)
    },
    advance(seconds, render = true) {
      const n = Math.max(1, Math.round(seconds / STEP))
      for (let i = 0; i < n; i++) {
        game.tick()
        present(1, STEP, render && i === n - 1)
        game.tapeTime += STEP
      }
    },
  }

  function present(alpha: number, dt: number, render: boolean): void {
    const w = game.world
    if (game.attract) {
      drift += dt
      const o = w.level.opening
      const { aspect } = parts.stage.camera
      const side = TITLE.side * clamp((aspect - 0.8) / 0.9, 0, 1) * Math.tan((TITLE.fov * Math.PI) / 360) * aspect
      const yaw = TITLE.clock + Math.atan(side) + Math.sin(drift * 0.06) * TITLE.sway
      const f = heading(o.yaw)
      const along = TITLE.push * (1 - Math.cos(drift * 0.04))
      const pos: Vec3 = [o.at[0] + f[0] * along, o.at[1] + 1.9, o.at[2] + f[2] * along]
      const d = heading(yaw, 0.04)
      view.free = { pos, at: [pos[0] + d[0] * 10, pos[1] + d[1] * 10, pos[2] + d[2] * 10], fov: TITLE.fov }
    } else if (game.auto || game.driver) {
      view.turnX = wrap(view.yaw - lastYaw)
      view.turnY = view.pitch - lastPitch
    } else {
      view.yaw = input.yaw
      view.pitch = input.pitch
      ;[view.turnX, view.turnY] = input.takeLook()
    }
    lastYaw = view.yaw
    lastPitch = view.pitch
    view.board = input.held('board')
    show.draw(w, alpha, dt, view, render)
  }
  return game
}

export const autopilot = (game: Game, seed = 7): Pilot => (game.auto = createPilot(seed))
