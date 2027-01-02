import { LINEAR } from '../arms/drill.ts'
import type { Drill } from '../arms/drill.ts'
import type { ViewKick } from '../arms/feel.ts'
import type { Chain } from '../arms/recoil.ts'
import { clamp, smooth } from '../arms/spring.ts'
import type { Key, Mark, Offset } from '../arms/track.ts'

export const SAW_HIP: Offset = [0.268, -0.302, -0.5, 0.035, 0.2, 0.04]
export const SAW_RUN: Offset = [0.13, -0.28, -0.45, -0.1, 0.7, 0.3]
export const SAW_AIM: Offset = [0.13, -0.275, -0.5, 0.02, 0.15, 0.1]

export const TOOL_HIP: Offset = [0.235, -0.215, -0.52, -0.2, 0.3, 0.3]
export const TOOL_RUN: Offset = [0.2, -0.24, -0.47, -0.5, 0.45, 0.55]
export const TOOL_AIM: Offset = [0.27, -0.17, -0.48, 0.12, 0.2, 0.15]

export const SAW_KICK: Chain = {
  back: 0.11,
  up: 0.12,
  roll: 0.09,
  hz: 4.2,
  damp: 0.7,
  late: 0.45,
  lag: 0.025,
  shoulder: { back: 0.04, lift: -0.006, up: 0.035, roll: 0.04, hz: 2.2, lag: 0.045 },
  butt: 0.2,
}

const pattern: ViewKick['pattern'] = [
  [1, 0.6],
  [0.95, -0.5],
  [1.05, 0.4],
  [1, -0.7],
]
export const SAW_VIEW: ViewKick = { pitch: 0.022, yaw: 0.007, roll: 0.02, hold: 0.03, rate: 11, pattern, loop: 0 }
export const TOOL_VIEW: ViewKick = {
  pitch: -0.012,
  yaw: 0.012,
  roll: 0.016,
  hold: 0.04,
  rate: 12,
  pattern: [[1, 1]],
  loop: 0,
}

export const THROW_TIME = 0.48
export const SWAP_AT = 0.23

export const THROW: readonly Mark[] = [
  [0, 0, 0, 0, 0, 0, 0],
  [0.03, -0.03, 0.12, -0.03, 0.5, -0.53, 0.65],
  [0.07, -0.09, 0.13, -0.1, 0.56, -0.62, 0.91],
  [0.12, -0.15, 0.04, -0.1, 0.52, -0.52, 1.06],
  [0.17, -0.16, -0.14, -0.05, 0.41, -0.35, 1.19],
  [0.21, -0.1, -0.45, 0, -0.38, -0.2, 0.75],
  [0.23, 0.04, -0.5, 0.04, -0.5, 0, -0.2],
  [0.26, 0.04, -0.46, 0.04, -0.5, 0, -0.2],
  [0.39, -0.005, 0.015, -0.005, 0.08, 0.03, 0.05],
  [0.48, 0, 0, 0, 0, 0, 0],
]

export const LET_GO = 0.05
export const THROW_HAND: readonly Key[] = [
  { t: 0, take: 'gun', open: 0.4 },
  { t: 0.035, take: 'gun', open: 1 },
  { t: 0.16, take: 'gun', open: 0.8 },
  { t: 0.23, take: 'gun', open: 0 },
]

export const FEED_FROM = 0.14
export const FEED_TO = 0.36
export const fed = (since: number): number => smooth((since - FEED_FROM) / (FEED_TO - FEED_FROM))

interface Load {
  jaws: boolean
  stack: number
}

export function loadOf(ammo: number, since: number): Load {
  const n = clamp(Math.round(ammo), 0, 6)
  if (n === 0) return { jaws: false, stack: 0 }
  if (since < FEED_FROM) return { jaws: false, stack: n }
  return { jaws: true, stack: n - 1 }
}

const tilt = (t: number, dy = 0, drx = 0, drz = 0): Mark => [t, 0.2, -0.27 + dy, -0.52, 0.16 + drx, 0.4, 0.12 + drz]
const rack = (t: number, dz = 0, drz = 0): Mark => [t, 0.19, -0.25, -0.5 + dz, 0.1, 0.35, -0.12 + drz]

export const SAW_RELOAD: Drill = {
  seconds: 2.2,
  clock: LINEAR,
  gun: [
    [0],
    tilt(0.12, -0.01, -0.04, -0.05),
    tilt(0.24, 0.01, 0.04, 0.04),
    tilt(0.4),
    tilt(0.56, -0.008, -0.03, -0.03),
    tilt(0.62),
    rack(0.72),
    rack(0.8, 0.012, -0.04),
    rack(0.85),
    [1],
  ],
  mag: [
    [0, 0, 0, 0],
    [0.15, 0, 0, 0],
    [0.21, 0, 0.08, 0, 0, 0, 0.04],
    [0.27, -0.14, 0.06, 0.03, 0.05, 0, 0.35],
    [0.34, -0.3, -0.45, 0.1, 0.2, 0, 0.6],
    [0.37, -0.3, -0.45, 0.1, 0.2, 0, 0.6],
    [0.45, -0.14, 0.07, 0.03, 0.05, 0, 0.3],
    [0.51, 0, 0.08, 0, 0, 0, 0.03],
    [0.54, 0, 0.07, 0],
    [0.575, 0, 0, 0],
  ],
  left: [
    { t: 0, take: 'gun' },
    { t: 0.04, take: 'gun', off: [-0.02, -0.05, 0.02], open: 0.9 },
    { t: 0.1, take: 'mag', off: [-0.05, -0.02, 0.04], open: 1, bow: [-0.08, 0, 0] },
    { t: 0.14, take: 'mag' },
    { t: 0.59, take: 'mag' },
    { t: 0.63, take: 'mag', off: [-0.05, -0.03, 0.03], open: 0.8 },
    { t: 0.7, take: 'bolt', off: [-0.04, 0.02, 0], open: 0.8, bow: [-0.06, -0.03, 0] },
    { t: 0.735, take: 'bolt' },
    { t: 0.81, take: 'bolt' },
    { t: 0.85, take: 'bolt', off: [-0.05, -0.02, 0.03], open: 0.9, way: 'off' },
    { t: 0.91, take: 'gun', off: [0, -0.05, 0], open: 0.6 },
    { t: 0.96, take: 'gun' },
  ],
  slide: [
    [0.74, 0],
    [0.79, 1],
    [0.81, 1],
    [0.84, 0],
  ],
  fresh: 0.355,
  knocks: [
    { at: 0.15, by: [0, 0.006, 0, 0.04, 0, 0.04] },
    { at: 0.57, by: [0, -0.018, 0.004, -0.07, 0.02, 0.05] },
    { at: 0.79, by: [0, 0.002, 0.012, 0.03, 0, 0.03] },
    { at: 0.84, by: [0, 0.004, -0.016, 0.05, 0, 0.05] },
  ],
}

export const TOOL_RELOAD: readonly Mark[] = [
  [0, 0, 0, 0, 0, 0, 0],
  [0.16, -0.04, -0.42, 0.05, -0.7, 0.2, 0.2],
  [0.28, -0.08, -0.4, 0.02, -0.6, 0.3, 0.3],
  [0.38, 0, -0.44, 0.06, -0.75, 0.1, 0.1],
  [0.48, -0.07, -0.4, 0.03, -0.6, 0.3, 0.3],
  [0.6, 0.02, -0.46, 0.05, -0.7, 0, -0.1],
  [0.8, -0.01, 0.03, -0.01, 0.15, 0.05, 0.08],
  [1, 0, 0, 0, 0, 0, 0],
]
export const TOOL_FRESH = 0.6
