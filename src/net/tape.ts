import type { Vec3 } from '../sim/level.ts'
import type { Kill } from '../sim/types.ts'
import { clamp, mix, wrap } from '../sim/vec.ts'
import type { Fresh } from './news.ts'
import type { Fighter, Scene } from './scene.ts'

const KEPT = 360
const AFTER = 120

export interface Fall {
  tick: number
  kill: Kill
}

export interface Reel {
  readonly me: number
  readonly fall: Fall
  readonly first: number
  readonly last: number
  at(tick: number): Scene
  stand(id: number, tick: number): Fighter | null
  since(id: number, tick: number): number
  news(after: number, upTo: number): Fresh[]
}

export interface Tape {
  readonly length: number
  keep(scene: Scene, me: number): void
  cut(): Reel | null
  clear(): void
}

export const bodyOf = (f: { id: number; life: number }): number => f.id + (f.life + 1) * 256

function between(scenes: readonly Scene[], tick: number): number {
  let low = 0
  let high = scenes.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (scenes[middle].tick <= tick) low = middle
    else high = middle - 1
  }
  return low
}

const find = (scene: Scene | undefined, id: number, life?: number): Fighter | undefined =>
  scene?.fighters.find((f) => f.id === id && f.alive && (life === undefined || f.life === life))

function curve(a: number, b: number, c: number, d: number, spans: Vec3, u: number): number {
  const [before, span, after] = spans
  const rise = before > 0 ? ((c - a) / (before + span)) * span : c - b
  const fall = after > 0 ? ((d - b) / (span + after)) * span : c - b
  const u2 = u * u
  const u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * b + (u3 - 2 * u2 + u) * rise + (3 * u2 - 2 * u3) * c + (u3 - u2) * fall
}

function createReel(scenes: Scene[], me: number, fall: Fall): Reel {
  return {
    me,
    fall,
    first: scenes[0].tick,
    get last() {
      return scenes[scenes.length - 1].tick
    },
    at: (tick) => scenes[between(scenes, tick)],
    stand(id, tick) {
      const i = between(scenes, tick)
      const f = find(scenes[i], id)
      if (!f) return null
      const g = find(scenes[i + 1], id, f.life)
      if (!g) return f
      const before = find(scenes[i - 1], id, f.life)
      const after = find(scenes[i + 2], id, f.life)
      const span = scenes[i + 1].tick - scenes[i].tick
      const u = clamp((tick - scenes[i].tick) / span, 0, 1)
      const spans: Vec3 = [
        before ? scenes[i].tick - scenes[i - 1].tick : 0,
        span,
        after ? scenes[i + 2].tick - scenes[i + 1].tick : 0,
      ]
      const place = (k: 0 | 1 | 2): number =>
        curve((before ?? f).pos[k], f.pos[k], g.pos[k], (after ?? g).pos[k], spans, u)
      return {
        ...f,
        pos: [place(0), place(1), place(2)],
        vel: [mix(f.vel[0], g.vel[0], u), (g.pos[1] - f.pos[1]) / (span / 60), mix(f.vel[2], g.vel[2], u)],
        yaw: f.yaw + wrap(g.yaw - f.yaw) * u,
        pitch: mix(f.pitch, g.pitch, u),
        crouch: mix(f.crouch, g.crouch, u),
        low: mix(f.low, g.low, u),
        aim: mix(f.aim, g.aim, u),
        slow: mix(f.slow, g.slow, u),
        strike: f.strike < 0 || g.strike < f.strike || g.blow !== f.blow ? f.strike : mix(f.strike, g.strike, u),
      }
    },
    since(id, tick) {
      let i = between(scenes, tick)
      const f = find(scenes[i], id)
      if (!f) return Infinity
      while (i > 0 && find(scenes[i - 1], id, f.life)) i--
      return scenes[i].tick
    },
    news(after, upTo) {
      const out: Fresh[] = []
      for (let i = scenes.length - 1; i >= 0 && scenes[i].tick > after; i--)
        for (const n of scenes[i].news) if (n.tick > after && n.tick <= upTo) out.push(n)
      return out.sort((a, b) => a.tick - b.tick)
    },
  }
}

export function createTape(): Tape {
  let scenes: Scene[] = []
  let fall: { fall: Fall; me: number } | null = null
  let open: Scene[] | null = null
  return {
    get length() {
      return scenes.length
    },
    keep(scene, me) {
      if (scenes.at(-1)?.round !== scene.round) {
        scenes = []
        fall = open = null
      }
      scenes.push(scene)
      while (scenes[0].tick < scene.tick - KEPT) scenes.shift()
      if (open && scene.tick <= open[0].tick + KEPT + AFTER) open.push(scene)
      else open = null
      for (const { tick, event } of scene.news)
        if (event.type === 'kill' && event.kill.victim === me) fall = { fall: { tick, kill: event.kill }, me }
    },
    cut() {
      if (!fall || scenes.length < 2) return null
      open = [...scenes]
      const reel = createReel(open, fall.me, fall.fall)
      fall = null
      return reel
    },
    clear() {
      scenes = []
      fall = open = null
    },
  }
}
