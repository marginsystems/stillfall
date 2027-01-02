import { clamp, ease, Spring } from '../arms/spring.ts'

export interface View {
  yaw: number
  pitch: number
  wide: number
  at: readonly [number, number, number]
  half?: readonly [number, number, number]
  roams: boolean
}

export interface Turn {
  readonly yaw: number
  readonly pitch: number
  readonly wide: number
  readonly close: number
  readonly at: readonly [number, number, number]
  show(view: View, jump?: boolean): void
  resize(view: View): void
  grab(): void
  drag(dx: number, dy: number, dt: number): void
  drop(): void
  nudge(yaw: number, pitch: number): void
  zoom(steps: number): void
  step(dt: number): void
}

const ROUND = Math.PI * 2
const LOWEST = -0.7
const HIGHEST = 1.1
const REST_SECONDS = 4
const SHOW = { speed: -0.115, rate: 0.29 }
const SWAY = { speed: 0.11, rate: 0.55 }
const NEAREST = 0.45
const FARTHEST = 1.3
const TOP_SPEED = 9

export const nearestTurn = (from: number, to: number): number => to + Math.round((from - to) / ROUND) * ROUND

export function createTurn(first: View, options: { still: boolean }): Turn {
  const yaw = new Spring(0.95, 1)
  const pitch = new Spring(0.95, 1)
  const wide = new Spring(1.05, 1)
  const close = new Spring(1.7, 1)
  const at = [new Spring(1.05, 1), new Spring(1.05, 1), new Spring(1.05, 1)]
  let view = first
  let free = false
  let held = false
  let nearness = 1
  let quiet = 0
  let phase = 0
  let lastMove = 0

  const settle = (jump: boolean): void => {
    if (!jump) return
    yaw.rest(view.yaw)
    pitch.rest(view.pitch)
    wide.rest(view.wide)
    close.rest(nearness)
    at.forEach((s, i) => s.rest(view.at[i]))
  }
  settle(true)

  const coast = (dt: number): void => {
    quiet += dt
    const idle = quiet > REST_SECONDS && !options.still
    phase = idle ? phase + dt : 0
    const { speed, rate } = view.roams ? SHOW : SWAY
    const drift = idle ? speed * Math.cos(phase * rate) : 0
    yaw.v = ease(yaw.v, drift, idle ? 1.1 : 2.6, dt)
    yaw.x += yaw.v * dt
    const inside = clamp(pitch.x, LOWEST, HIGHEST)
    if (inside !== pitch.x) pitch.step(dt, inside)
    else {
      pitch.v = ease(pitch.v, 0, 3.4, dt)
      pitch.x += pitch.v * dt
    }
  }
  const touch = (): void => {
    free = true
    quiet = 0
  }

  return {
    get yaw() {
      return yaw.x
    },
    get pitch() {
      return pitch.x
    },
    get wide() {
      return wide.x
    },
    get close() {
      return close.x
    },
    get at() {
      return [at[0].x, at[1].x, at[2].x] as const
    },
    show(next, jump = false) {
      view = { ...next, yaw: jump ? next.yaw : nearestTurn(yaw.x, next.yaw) }
      nearness = 1
      free = held = false
      quiet = 0
      settle(jump)
    },
    resize(next) {
      view = { ...next, yaw: view.yaw, pitch: view.pitch }
    },
    grab() {
      touch()
      held = true
      yaw.v = pitch.v = 0
    },
    drag(dx, dy, dt) {
      if (!held) return
      const over = pitch.x > HIGHEST || pitch.x < LOWEST ? 0.3 : 1
      yaw.x += dx
      pitch.x += dy * over
      lastMove = 0
      const share = 1 - Math.exp(-dt * 22)
      const rate = 1 / Math.max(dt, 1 / 240)
      yaw.v = clamp(yaw.v + (dx * rate - yaw.v) * share, -TOP_SPEED, TOP_SPEED)
      pitch.v = clamp(pitch.v + (dy * over * rate - pitch.v) * share, -TOP_SPEED, TOP_SPEED)
    },
    drop() {
      if (!held) return
      held = false
      quiet = 0
      if (lastMove > 0.08) yaw.v = pitch.v = 0
    },
    nudge(turn, tilt) {
      touch()
      yaw.v = clamp(yaw.v + turn * 2.6, -TOP_SPEED, TOP_SPEED)
      pitch.v = clamp(pitch.v + tilt * 3.4, -TOP_SPEED, TOP_SPEED)
    },
    zoom(steps) {
      quiet = 0
      nearness = clamp(nearness * Math.exp(steps * 0.14), NEAREST, FARTHEST)
    },
    step(dt) {
      lastMove += dt
      wide.step(dt, view.wide)
      close.step(dt, nearness)
      at.forEach((s, i) => s.step(dt, view.at[i]))
      if (held) return
      if (free) return coast(dt)
      yaw.step(dt, view.yaw)
      pitch.step(dt, view.pitch)
      if (Math.abs(yaw.x - view.yaw) < 0.002 && Math.abs(yaw.v) < 0.004) free = true
    },
  }
}
