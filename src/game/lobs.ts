import type { Cue } from '../audio/contract.ts'
import { eyeOf } from '../sim/body.ts'
import { arcOf, FUSE, HURTS, PULL, RELEASE } from '../sim/grenades.ts'
import type { Vec3 } from '../sim/level.ts'
import type { Actor, SimEvent, World } from '../sim/types.ts'
import { add, clamp, damp, dist, ease, lerp3, sub } from '../sim/vec.ts'
import { glare } from '../view/hud/pouch.ts'
import type { Ball, Effects, Frame, Gadgets, Look, Toss } from '../view/contract.ts'

const EASES = 0.2
const BLOWN = 5
const ARC_STEP = 1 / 30
const HEARD = 60

type Lobbed = Extract<SimEvent, { type: 'lob' }>

interface LobView {
  handle(e: Lobbed, w: World, eye: Vec3, hand: () => Vec3): number
  draw(w: World, alpha: number, dt: number, frame: Frame, look: Look): void
  reset(): void
}

export function tossOf(a: Actor): Toss | null {
  const p = a.pouch
  return p?.held ? { kind: p.held, pull: p.pull, swing: p.swing } : null
}

export function createLobView(fx: Effects, gadgets: Gadgets | undefined, cue: (c: Cue) => void): LobView {
  const offsets = new Map<number, Vec3>()
  let level = 0
  let arc: Vec3[] | null = null
  let white = 0

  return {
    handle(e, w, eye, hand) {
      const p = w.player
      switch (e.what) {
        case 'ready':
          if (e.id === p.id) cue({ type: 'lob', what: 'ready', kind: e.kind, own: true })
          return 0
        case 'throw': {
          const own = e.id === p.id
          if (own && gadgets) offsets.set(e.lob, sub(hand(), eyeOf(p)))
          cue({ type: 'lob', what: 'throw', kind: e.kind, own, at: e.at })
          return own ? 0.06 : 0
        }
        case 'bounce':
          if (dist(e.at, eye) < HEARD)
            cue({ type: 'lob', what: 'bounce', kind: e.kind, at: e.at, surface: e.surface, power: e.power })
          return 0
        case 'burst':
          fx.lob?.(e.kind, e.at)
          cue({ type: 'lob', what: 'burst', kind: e.kind, at: e.at })
          return e.kind === 'flash' ? 0.5 * clamp(1 - dist(e.at, eye) / (HURTS * 2), 0, 1) : 0
      }
    },
    draw(w, alpha, dt, frame, look) {
      const p = w.player
      const balls: Ball[] = w.lobs.map((t) => {
        const off = offsets.get(t.id)
        const at = lerp3(t.prev, t.pos, alpha)
        const pos = off ? add(at, off, clamp(1 - t.age / EASES, 0, 1)) : at
        return { id: t.id, kind: t.kind, pos, vel: t.vel, age: t.age }
      })
      if (offsets.size > 16) for (const id of offsets.keys()) if (!w.lobs.some((t) => t.id === id)) offsets.delete(id)
      gadgets?.lobs(balls, frame)
      const toss = p.alive && !w.cinema ? tossOf(p) : null
      const aims = !!toss && toss.swing < RELEASE && toss.pull * PULL > PULL * 0.6
      level = damp(level, aims ? 1 : 0, aims ? 9 : 16, dt)
      if (aims) arc = arcOf(w, p, toss.kind, ARC_STEP)
      fx.clouds?.(w.clouds)
      fx.lobs?.(
        level > 0.01 ? arc : null,
        level,
        balls.map((b, i) => {
          const t = w.lobs[i]
          return { at: b.pos, left: clamp(1 - t.age / FUSE[t.kind], 0, 1), held: ease(clamp(t.hung * 1.4 - 0.3, 0, 1)) }
        }),
      )
      white = glare(white, p, dt)
      if (white > 0.001) look.exposure *= 1 + BLOWN * white
    },
    reset() {
      offsets.clear()
      level = white = 0
      arc = null
    },
  }
}
