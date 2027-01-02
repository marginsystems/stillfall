import { partAt, rayBody } from './body.ts'
import { clear, rayCylinder } from './collide.ts'
import type { Part } from './kinds.ts'
import type { Vec3 } from './level.ts'
import type { Actor, Cinema, Stop, World } from './types.ts'
import { clamp, dist, dot, norm, sub } from './vec.ts'

export const CARRY = 2
export const PAUSE = 1.0
export const BRIEF = 0.9
const REACH = 30

const ease = (t: number): number => {
  const u = clamp(t, 0, 1)
  return u * u * (3 - 2 * u)
}

export const legTime = (gap: number): number => PAUSE + clamp(1.0 + gap / 16, 1.2, 1.9)

export function legShare(t: number, total: number, gap: number): number {
  const creep = Math.min(0.3, 0.55 / Math.max(gap, 0.5))
  if (t < PAUSE) return creep * (1 - (1 - clamp(t / PAUSE, 0, 1)) ** 2)
  const u = clamp((t - PAUSE) / Math.max(0.01, total - PAUSE), 0, 1)
  return creep + (1 - creep) * (0.35 * u + 0.65 * ease(u))
}

function open(w: World, from: Vec3, to: Vec3): boolean {
  if (!clear(w.field, from, to)) return false
  const l = dist(from, to)
  const d = norm(sub(to, from))
  return !w.level.hazards.some((h, i) => w.hazards[i].health > 0 && rayCylinder(h.at, h.r, h.h, from, d, l) >= 0)
}

export function behind(w: World, side: number, from: Vec3, d: Vec3, skip: readonly number[]): Stop | null {
  let best: Stop | null = null
  let top = Infinity
  for (const a of w.actors) {
    if (!a.alive || a.human || a.side === side || a.kind === 'warden' || a.shield > 0 || skip.includes(a.id)) continue
    for (const part of ['head', 'chest'] as const) {
      const c = partAt(a, part)
      const rel = sub(c, from)
      const along = dot(rel, d)
      if (along < 0.5 || along > REACH) continue
      const off = Math.sqrt(Math.max(0, dot(rel, rel) - along * along))
      if (off > Math.min(1, 0.4 + along * 0.04)) continue
      const score = along + off * 6 - (part === 'head' ? 0.6 : 0)
      if (score < top && open(w, from, c)) {
        top = score
        best = { id: a.id, part }
      }
    }
  }
  return best
}

export function screened(w: World, side: number, from: Vec3, to: Vec3): boolean {
  const l = dist(from, to)
  const d = norm(sub(to, from))
  return w.actors.some(
    (a) => a.alive && a.side !== side && (a.shield > 0 || a.kind === 'warden') && rayBody(a, from, d, l, 1.15) !== null,
  )
}

export function lineUp(w: World, first: Actor, part: Part, d: Vec3): Stop[] {
  const out: Stop[] = []
  if (first.kind === 'warden') return out
  const seen = [first.id]
  let from = partAt(first, part)
  let way = d
  while (out.length < CARRY) {
    const s = behind(w, w.player.side, from, way, seen)
    const a = s && w.actors.find((x) => x.id === s.id)
    if (!s || !a) break
    const to = partAt(a, s.part)
    if (screened(w, w.player.side, from, to)) break
    way = norm(sub(to, from))
    from = to
    seen.push(a.id)
    out.push(s)
  }
  return out
}

export const crossing = (c: Cinema): boolean => c.phase === 'fly' && (c.passed?.length ?? 0) > 0
