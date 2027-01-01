import { key, knock, ramp, still, through } from './track.ts'
import type { Key, Mark, Offset, Stop } from './track.ts'

export interface Knock {
  at: number
  by: Offset
}

export interface Drill {
  seconds: number
  clock: readonly Stop[]
  gun: readonly Mark[]
  mag?: readonly Mark[]
  left?: readonly Key[]
  right?: readonly Key[]
  slide?: readonly Stop[]
  lift?: readonly Stop[]
  fresh?: number
  release?: number
  knocks: readonly Knock[]
}

export interface Pose {
  gun: Offset
  mag: Offset
  slide: number
  lift: number
  fresh: boolean
  left: readonly Key[] | null
  right: readonly Key[] | null
  t: number
}

export const createPose = (): Pose => ({
  gun: still(),
  mag: still(),
  slide: 0,
  lift: 0,
  fresh: true,
  left: null,
  right: null,
  t: 0,
})

export function clearPose(p: Pose): void {
  p.gun.fill(0)
  p.mag.fill(0)
  p.slide = p.lift = p.t = 0
  p.fresh = true
  p.left = p.right = null
}

export function perform(d: Drill, share: number, hip: readonly number[], p: Pose, locked = 0): void {
  const t = ramp(share, d.clock)
  const span = d.clock[d.clock.length - 1][1] - d.clock[0][1]
  p.t = t
  through(d.gun, t, p.gun, hip)
  if (d.mag) through(d.mag, t, p.mag)
  p.slide = d.slide ? Math.max(key(t, d.slide), t < (d.release ?? 0) ? locked : 0) : 0
  p.lift = d.lift ? key(t, d.lift) : 0
  p.fresh = d.fresh === undefined || t >= d.fresh
  p.left = d.left ?? null
  p.right = d.right ?? null
  for (const k of d.knocks) knock(p.gun, t, k.at, d.seconds / span, k.by)
}

export const LINEAR: readonly Stop[] = [
  [0, 0],
  [1, 1],
]
