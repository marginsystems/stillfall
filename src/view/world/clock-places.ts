import type { Vec3 } from '../../sim/level.ts'

type ClockKind = 'tower' | 'post' | 'bracket' | 'hung' | 'wall' | 'panel'

export interface ClockPlace {
  kind: ClockKind
  at: Vec3
  yaw: number
  r: number
  reach?: number
  count?: number
}

const EAST = Math.PI / 2
const WEST = -Math.PI / 2

export const CLOCKS: readonly ClockPlace[] = [
  { kind: 'post', at: [-9.5, 4.55, 2.5], yaw: 0, r: 0.56, reach: 3.75 },
  { kind: 'tower', at: [7.5, 10.68, -6], yaw: 0, r: 1.25 },
  { kind: 'bracket', at: [-8.3, 4.3, 24], yaw: 0, r: 0.42, reach: -1.16 },
  { kind: 'bracket', at: [8.85, 4.1, 20.9], yaw: 0, r: 0.42, reach: 1.15 },
  { kind: 'bracket', at: [15.95, 4.5, 3.2], yaw: 0, r: 0.4, reach: 1.05 },
  { kind: 'bracket', at: [8.9, 4.05, -30.5], yaw: 0, r: 0.42, reach: 1.1 },
  { kind: 'bracket', at: [-32.1, 4.15, -6], yaw: 0, r: 0.4, reach: 1.1 },
  { kind: 'hung', at: [-4.9, 4.72, -50.05], yaw: 0, r: 0.5, reach: 0.9 },
  { kind: 'wall', at: [-11, 1.92, 18.2], yaw: EAST, r: 0.21 },
  { kind: 'wall', at: [15, 2.96, 20.8], yaw: 0, r: 0.28 },
  { kind: 'wall', at: [22.35, 2.8, -15.7], yaw: 0, r: 0.28 },
  { kind: 'wall', at: [-30.7, 2.72, -14.8], yaw: EAST, r: 0.24 },
  { kind: 'wall', at: [-21, 5.85, -3.9], yaw: Math.PI, r: 0.24 },
  { kind: 'wall', at: [-22, 5.85, -13.1], yaw: 0, r: 0.24 },
  { kind: 'wall', at: [-22.7, 2.5, 19], yaw: EAST, r: 0.22 },
  { kind: 'wall', at: [-15.7, 2.72, 40.85], yaw: EAST, r: 0.17 },
  { kind: 'wall', at: [17.5, 3.45, -44.7], yaw: 0, r: 0.3 },
  { kind: 'wall', at: [44.85, 2.45, 10.3], yaw: 0, r: 0.18 },
  { kind: 'wall', at: [-21.1, 2.35, -44.9], yaw: 0, r: 0.24 },
  { kind: 'panel', at: [26.4, 1.95, -14], yaw: WEST, r: 0.085, count: 5 },
  { kind: 'panel', at: [-18.35, 2.3, -44.9], yaw: 0, r: 0.075, count: 4 },
]
