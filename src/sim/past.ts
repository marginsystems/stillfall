import type { Actor, Bullet, Past, Stance, Thrown, World } from './types.ts'
import { clamp, copy, lerp3, mix, wrap } from './vec.ts'

const KEPT = 20
export const FARTHEST = 15
const FULL = 8
const FADE = 12

const stanceOf = (a: Actor): Stance => ({
  kind: a.kind,
  pos: copy(a.pos),
  vel: copy(a.vel),
  yaw: a.yaw,
  crouch: a.crouch,
  low: a.low,
})

export function remember(w: World): void {
  const past: Past = (w.past ??= new Map<number, (Stance | undefined)[]>())
  for (const a of w.actors) {
    let ring = past.get(a.id)
    if (!ring) past.set(a.id, (ring = new Array<Stance | undefined>(KEPT)))
    ring[w.tick % KEPT] = a.alive ? stanceOf(a) : undefined
  }
}

export const forget = (w: World, id: number): void => void w.past?.delete(id)

export function lateOf(w: World, shot: Bullet | Thrown): number {
  if (!shot.late) return 0
  return shot.late * clamp(1 - (w.tick - (shot.born ?? w.tick) - FULL) / FADE, 0, 1)
}

export function asSeen(w: World, a: Actor, late: number): Stance {
  const ring = late > 0 ? w.past?.get(a.id) : undefined
  if (!ring) return a
  const back = Math.min(late, FARTHEST, w.tick)
  const whole = Math.floor(back)
  const near = ring[(w.tick - whole) % KEPT]
  if (!near) return a
  const far = w.tick > whole ? ring[(w.tick - whole - 1) % KEPT] : undefined
  const u = back - whole
  if (!far || u === 0) return near
  return {
    kind: near.kind,
    pos: lerp3(near.pos, far.pos, u),
    vel: lerp3(near.vel, far.vel, u),
    yaw: near.yaw + wrap(far.yaw - near.yaw) * u,
    crouch: mix(near.crouch, far.crouch, u),
    low: mix(near.low ?? 0, far.low ?? 0, u),
  }
}
