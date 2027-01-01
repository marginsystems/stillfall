import { LINEAR } from '../drill.ts'
import type { Drill, Knock } from '../drill.ts'
import { later, shift } from '../track.ts'
import type { Key, Mark, Offset, Stop } from '../track.ts'

export const BOLT_LIFT = 1.25
export const BOLT_TRAVEL = 0.09

const LIFT: readonly Stop[] = [
  [0.22, 0],
  [0.33, 1],
  [0.66, 1],
  [0.76, 0],
]
const SLIDE: readonly Stop[] = [
  [0.34, 0],
  [0.47, 1],
  [0.52, 1],
  [0.65, 0],
]
const HAND: readonly Key[] = [
  { t: 0.07, take: 'gun' },
  { t: 0.12, take: 'gun', off: [0.045, 0.0, 0.03], open: 0.9 },
  { t: 0.17, take: 'bolt', off: [0.03, 0.02, 0.02], open: 0.7, bow: [0.02, 0.01, 0.01] },
  { t: 0.21, take: 'bolt' },
  { t: 0.78, take: 'bolt' },
  { t: 0.84, take: 'bolt', off: [0.035, 0.015, 0.03], open: 0.8 },
  { t: 0.93, take: 'gun', off: [0.04, 0.0, 0.02], open: 0.8, bow: [0.02, 0, 0.01] },
  { t: 1, take: 'gun' },
]
const WORK: readonly Knock[] = [
  { at: 0.3, by: [0, 0.003, 0, 0.015, 0, 0.05] },
  { at: 0.46, by: [0, 0.002, 0.014, 0.03, -0.01, 0.02] },
  { at: 0.64, by: [0, 0.001, -0.012, -0.02, 0.01, 0] },
  { at: 0.75, by: [0, -0.004, 0, -0.02, 0, -0.06] },
]
const CANT: readonly [number, number, number, number, number, number] = [0.06, -0.16, -0.46, 0.06, 0.22, 0.22]
const cant = (t: number, dz = 0, drx = 0, drz = 0): Mark => [
  t,
  CANT[0],
  CANT[1],
  CANT[2] + dz,
  CANT[3] + drx,
  CANT[4],
  CANT[5] + drz,
]

export const SNIPER_CYCLE: Drill = {
  seconds: 1.05,
  clock: LINEAR,
  gun: [
    [0],
    [0.06],
    cant(0.22),
    cant(0.33, 0, 0.01, 0.08),
    cant(0.48, 0.015, 0.03, 0.1),
    cant(0.65, -0.008, 0, 0.08),
    cant(0.78),
    [1],
  ],
  right: HAND,
  lift: LIFT,
  slide: SLIDE,
  knocks: WORK,
}

const FROM = 0.6,
  SPAN = 0.4
const TILT: Offset = [0.09, -0.1, -0.4, 0.2, 0.36, -0.45]
const tilt = (t: number, dy = 0, drz = 0): Mark => [t, TILT[0], TILT[1] + dy, TILT[2], TILT[3], TILT[4], TILT[5] + drz]

export const SNIPER_RELOAD: Drill = {
  seconds: 2.6,
  clock: LINEAR,
  gun: [
    [0],
    tilt(0.1, -0.01, 0.1),
    tilt(0.2, 0.01, -0.08),
    tilt(0.36),
    tilt(0.5, -0.005, 0.05),
    tilt(0.56, -0.005, 0.08),
    cant(0.68),
    cant(0.73, 0, 0.01, 0.08),
    cant(0.79, 0.015, 0.03, 0.1),
    cant(0.86, -0.008, 0, 0.08),
    cant(0.91),
    [1],
  ],
  mag: [
    [0, 0, 0, 0],
    [0.16, 0, 0, 0],
    [0.23, 0, -0.1, 0.005],
    [0.31, -0.14, -0.36, 0.1, 0.3, 0, 0.35],
    [0.34, -0.14, -0.36, 0.1, 0.3, 0, 0.35],
    [0.43, 0, -0.11, 0.008],
    [0.47, 0, -0.04, 0],
    [0.5, 0, -0.035, 0],
    [0.53, 0, 0, 0],
  ],
  left: [
    { t: 0, take: 'gun' },
    { t: 0.05, take: 'gun', off: [0.01, -0.05, 0.02], open: 0.9 },
    { t: 0.1, take: 'mag', off: [-0.07, -0.03, -0.04], open: 1, bow: [0, -0.02, -0.03] },
    { t: 0.15, take: 'mag' },
    { t: 0.55, take: 'mag' },
    { t: 0.58, take: 'mag', off: [-0.04, -0.05, 0.01], open: 0.6 },
    { t: 0.66, take: 'gun', off: [0.005, -0.04, -0.02], open: 0.5, bow: [-0.02, -0.06, -0.02] },
    { t: 0.7, take: 'gun' },
  ],
  right: later(HAND, FROM, SPAN),
  lift: shift(LIFT, FROM, SPAN),
  slide: shift(SLIDE, FROM, SPAN),
  fresh: 0.325,
  knocks: [
    { at: 0.16, by: [0, 0.005, 0, 0.04, 0, 0.04] },
    { at: 0.45, by: [0, 0.004, 0.002, 0.02, 0, 0.03] },
    { at: 0.525, by: [0, 0.016, 0.004, 0.07, 0.02, -0.05] },
    ...WORK.map((k) => ({ at: FROM + k.at * SPAN, by: k.by })),
  ],
}
