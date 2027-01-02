import type { Cue, Ear, Sound, Taped } from '../audio/contract.ts'
import { createInput } from '../input.ts'
import type { Input } from '../input.ts'
import { createClock } from '../loop.ts'
import { FIRST_LOOK } from '../sim/cast.ts'
import type { LookId } from '../sim/cast.ts'
import type { Mirror } from '../net/mirror.ts'
import { REDEPLOY } from '../sim/arena.ts'
import type { Vec3 } from '../sim/level.ts'
import type { Finishes } from '../sim/finishes.ts'
import { granted, PLAIN } from '../sim/fittings.ts'
import type { Kit, Outfit } from '../sim/fittings.ts'
import type { RifleId } from '../sim/kinds.ts'
import { dress } from '../sim/person.ts'
import { createPilot, pilot } from '../sim/pilot.ts'
import type { Pilot } from '../sim/pilot.ts'
import { idle } from '../sim/player.ts'
import type { Controls, Rules, SimEvent, World } from '../sim/types.ts'
import { clamp, heading, wrap } from '../sim/vec.ts'
import { createWorld, deploy, step, STEP, warm } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import { orders } from './carry.ts'
import { createMuster } from './muster.ts'
import type { Muster } from './muster.ts'
import { createPresenter } from './present.ts'
import type { Parts, Presenter, View } from './present.ts'
import { createReplay } from './replay.ts'
import { LOBBY } from './standin.ts'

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
  killcam: boolean
  readonly muster: Muster
  live: Mirror | null
  tape: Taped[] | null
  tapeTime: number
  onEvent: (e: SimEvent) => void
  become(look: LookId): void
  onWear: (wanted: Kit, worn: Kit) => void
  wish: Kit
  start(seed: number, rules?: Partial<Rules>, warmup?: number): void
  lobby(seed: number): void
  join(mirror: Mirror): void
  wear(outfit: Outfit, level: number, rifle?: RifleId): void
  polish(finishes: Finishes): void
  rank(level: number): void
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
  const muster = createMuster(parts.soldiers.parade, ground.level)
  const replay = createReplay(ground)
  const view: View = {
    yaw: 0,
    pitch: 0,
    turnX: 0,
    turnY: 0,
    steady: false,
    board: false,
    asked: false,
    free: null,
    film: null,
    look: FIRST_LOOK,
    stand: null,
  }
  let drift = 0
  let lastYaw = 0
  let lastPitch = 0
  let worn = PLAIN

  const settle = (w: World): void => {
    game.world = w
    replay.drop()
    if (view.film) show.cutBack(w)
    view.film = null
    show.reset(w)
    clock.reset()
    input.clear()
    view.asked = false
  }
  const fresh = (seed: number, rules: Partial<Rules>, warmup: number): void => {
    const w = createWorld(ground, seed, rules)
    warm(w, warmup)
    game.live = null
    settle(w)
  }
  const look = (yaw: number): void => {
    input.face(yaw, 0)
    view.yaw = lastYaw = yaw
    view.pitch = lastPitch = 0
    if (!game.auto) return
    game.auto.c.yaw = yaw
    game.auto.c.pitch = 0
  }
  const wish = (w: World, c: Controls): void => {
    if (w.player.alive) view.asked = false
    else if (w.player.deadFor > REDEPLOY && (c.jump || (c.fire && !w.player.trigger))) view.asked = true
  }

  const cutBack = (w: World): void => {
    replay.drop()
    if (!view.film) return
    view.film = null
    show.cutBack(w)
  }
  const tell = (mirror: Mirror, events: SimEvent[]): void => {
    const w = mirror.world
    if (replay.hear(events, mirror, view.look) || !game.killcam) cutBack(w)
    if (view.film) show.behind(events, w)
    else show.handle(events, w)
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
    killcam: true,
    live: null,
    tape: null,
    tapeTime: 0,
    onEvent() {},
    muster,
    become(id) {
      view.look = id
      parts.arms.wear?.(id)
    },
    onWear() {},
    wish: PLAIN,
    start(seed, rules = {}, warmup = 14) {
      fresh(seed, rules, warmup)
      game.attract = false
      view.free = null
      dress(game.world.player, worn.outfit, worn.rifle)
      deploy(game.world)
    },
    lobby(seed) {
      fresh(seed, LOBBY, 14)
      game.attract = true
      drift = 0
    },
    join(mirror) {
      const w = mirror.world
      game.live = mirror
      game.attract = false
      view.free = null
      settle(w)
      look(w.player.yaw)
      show.handle(
        [
          { type: 'spawn', id: w.player.id },
          { type: 'round', number: mirror.round },
        ],
        w,
      )
    },
    wear(outfit, level, wanted = game.wish.rifle) {
      game.wish = { outfit, rifle: wanted }
      worn = granted(game.wish, level)
      game.onWear(game.wish, worn)
      parts.arms.bring(worn.rifle).catch((e: unknown) => console.warn('The rifle did not arrive', e))
      if (!game.attract && !game.live) dress(game.world.player, worn.outfit, worn.rifle)
    },
    polish: (finishes) => parts.arms.polish?.(finishes, () => parts.stage.rehearse()),
    rank: (level) => parts.arms.rank?.(level),
    tick() {
      const w = game.world
      let c: Controls
      if (game.attract) c = idle()
      else if (game.auto) c = { ...pilot(w, game.auto, STEP) }
      else {
        c = orders(input, w.player)
        c.yaw += show.rig.swayX
        c.pitch += show.rig.swayY
      }
      if (game.driver) c = game.driver(w, c)
      view.steady = c.hold && w.breath > 0
      if (game.auto || game.driver) {
        view.yaw = c.yaw
        view.pitch = c.pitch
      }
      if (game.live) {
        c = replay.order(c, w)
        wish(w, c)
        view.asked ||= replay.hurried(w)
      }
      const events = game.live ? game.live.step(c) : step(w, c)
      for (const e of events) {
        if (e.type === 'spawn' && e.id === w.player.id) look(w.player.yaw)
        game.onEvent(e)
      }
      if (game.live) tell(game.live, events)
      else show.handle(events, w)
    },
    frame(dt) {
      const flow = muster.flow(dt)
      const alpha = clock.advance(dt * flow, () => game.tick())
      present(alpha, dt, true, flow)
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

  function still(w: World, flow: number, draw: () => void): void {
    const { scale, slow } = w
    w.scale = scale * flow
    w.slow = Math.max(slow, 1 - flow)
    try {
      draw()
    } finally {
      w.scale = scale
      w.slow = slow
    }
  }

  function present(alpha: number, dt: number, render: boolean, flow = 1): void {
    const w = game.world
    view.stand = muster.stand
    if (muster.open) view.free = muster.camera(parts.stage.camera.aspect)
    else if (game.attract) {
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
    if (muster.open) cutBack(w)
    view.film = replay.step(dt, show.joints)
    parts.hud.credit = replay.credit
    if (view.film) {
      show.roll(view.film)
      show.draw(view.film.world, 1, dt, view, render)
    } else still(w, flow, () => show.draw(w, alpha, dt, view, render))
  }
  return game
}

export const autopilot = (game: Game, seed = 7): Pilot => (game.auto = createPilot(seed))
