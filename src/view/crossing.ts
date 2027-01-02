import { legShare, PAUSE } from '../sim/collateral.ts'
import type { Part } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { add, clamp, dist, lerp3, mix, norm, sub } from '../sim/vec.ts'

interface Shot {
  pos: Vec3
  look: Vec3
  round: Vec3
  focus: number
  fov: number
  close: number
  pivot: Vec3
}

interface Leg {
  hole: Vec3
  axis: Vec3
  goal: Vec3
  part: Part
  next: Part
  t: number
  total: number
  side: number
  dive: boolean
}

export const ease = (t: number): number => {
  const u = clamp(t, 0, 1)
  return u * u * (3 - 2 * u)
}

const rightOfWay = (d: Vec3): Vec3 => norm([-d[2], 0, d[0]])

export function seat(at: Vec3, d: Vec3, s: number, part: Part, side: number, bulk = 1): Vec3 {
  const turn = ease((s - 0.18) / 0.6)
  const ang = mix(1.05 - 0.12 * ease(s / 0.3), 0.05, turn) * side
  const r = mix(1.15, 0.8, ease(s)) * (part === 'head' ? 1 : 1.7) * bulk
  const o = add(add(at, d, -Math.cos(ang) * r), rightOfWay(d), Math.sin(ang) * r)
  return [o[0], o[1] + mix(0.02, 0.012, turn), o[2]]
}

export function crossShot(l: Leg): Shot {
  const way = norm(sub(l.goal, l.hole))
  const gap = dist(l.hole, l.goal)
  const right = rightOfWay(way)
  const round = lerp3(l.hole, l.goal, legShare(l.t, l.total, gap))
  const s = clamp(l.t / PAUSE, 0, 1)
  const reach = (l.part === 'head' ? 0.8 : 1.36) * mix(1, 0.85, ease((s - 0.6) / 0.4))
  const turn = l.dive ? ease((s - 0.6) / 0.4) : 0
  const back = lerp3(seat(l.hole, l.axis, s, l.part, l.side), add(l.hole, way, -reach), turn)
  const deep = mix(0.12, 0.6, ease((s - 0.2) / 0.6))
  const peek = lerp3(add(l.hole, l.axis, deep), add(l.hole, way, deep), turn)
  const rack = mix(dist(back, l.hole), dist(back, l.goal), ease((s - 0.55) / 0.45) * 0.6)
  const u = clamp((l.t - PAUSE) / Math.max(0.01, l.total - PAUSE), 0, 1)
  if (u <= 0) return { pos: back, look: peek, round, focus: rack, fov: mix(40, 36, s), close: 1, pivot: l.hole }
  const away = ease(u / 0.25)
  const end = seat(l.goal, way, 0, l.next, l.side)
  const gone = dist(l.hole, round)
  const aim = lerp3(round, l.goal, 0.45)
  const arrive = ease((u - 0.45) / 0.5)
  let pos: Vec3
  let look: Vec3
  let fov: number
  if (l.dive) {
    const lead = Math.max(0.1, gone - 0.5)
    const along = mix(-reach, lead, ease(u / 0.45))
    const out = ease((along - 0.2) / 1.0)
    pos = add(add(l.hole, way, along), right, 0.16 * l.side * out)
    pos[1] += 0.05 * out
    look = lerp3(add(l.hole, way, Math.max(along + 1, gap)), aim, out)
    fov = mix(36, 58, ease(u / 0.25) * (1 - ease((u - 0.3) / 0.3)))
  } else {
    const k = ease(u / 0.55)
    const chase = add(add(round, way, -0.7), right, 0.45 * l.side)
    chase[1] += 0.12
    const wide = add(add(l.hole, way, -0.3), right, 2.4 * l.side)
    wide[1] += 0.2
    pos = lerp3(lerp3(back, wide, k), lerp3(wide, chase, k), k)
    look = lerp3(peek, aim, ease(u / 0.35))
    fov = mix(36, 46, k)
  }
  pos = lerp3(pos, end, arrive)
  look = lerp3(look, l.goal, ease((u - 0.45) / 0.4))
  return {
    pos,
    look,
    round,
    focus: mix(rack, dist(pos, look), away),
    fov: mix(fov, 40, arrive),
    close: mix(mix(1, 0.5, away), 1, arrive),
    pivot: arrive > 0.5 ? l.goal : round,
  }
}

export function groupShot(points: readonly Vec3[], d: Vec3, side: number, u: number, floor: number): Shot {
  let mid: Vec3 = [0, 0, 0]
  for (const p of points) mid = add(mid, p, 1 / points.length)
  let span = 0
  for (const p of points) span = Math.max(span, dist(p, mid) * 2)
  const flat = norm([d[0], 0, d[2]])
  const right = rightOfWay(flat)
  const ang = mix(1.1, 1.4, u) * side
  const r = clamp(span * 0.7 + 2.4, 3.4, 9) + u * 0.5
  const pos: Vec3 = [
    mid[0] - flat[0] * Math.cos(ang) * r + right[0] * Math.sin(ang) * r,
    Math.max(floor + 1.1, mid[1] + 0.3 + span * 0.06 + u * 0.3),
    mid[2] - flat[2] * Math.cos(ang) * r + right[2] * Math.sin(ang) * r,
  ]
  const look: Vec3 = [mid[0], Math.max(floor + 0.5, mid[1] - 0.1), mid[2]]
  return { pos, look, round: mid, focus: dist(pos, look), fov: 46, close: 0, pivot: mid }
}
