import type { HeldId } from '../../sim/kinds.ts'
import type { Chain } from './recoil.ts'
import type { Offset } from './track.ts'

export type Blow = readonly [back: number, up: number, roll: number]

export interface ViewKick {
  pitch: number
  yaw: number
  roll: number
  hold: number
  rate: number
  pattern: readonly (readonly [number, number])[]
  loop: number
}

export interface Action {
  travel: number
  rear: number
  home: number
  staysOpen: boolean
  back: Blow
  forward: Blow
}

export interface Feel {
  hip: Offset
  run: Offset
  eye: number
  zoom: number
  trim: readonly [cross: number, depth: number]
  weight: number
  length: number
  scoped: boolean
  kick: Chain
  sights: number
  ride: { back: number; up: number; take: number }
  interval: number
  view: ViewKick
  action: Action | null
  grain: number
}

export const FEEL: Record<HeldId, Feel> = {
  sniper: {
    hip: [0.14, -0.178, -0.375, 0.035, 0.15, -0.08],
    run: [0.1, -0.195, -0.37, -0.12, 0.62, 0.3],
    eye: 0.12,
    zoom: 1,
    trim: [1, 1],
    weight: 1.3,
    length: 1.1,
    scoped: true,
    kick: {
      back: 0.11,
      up: 0.17,
      roll: 0.06,
      hz: 3.6,
      damp: 0.85,
      late: 0.5,
      lag: 0.03,
      shoulder: { back: 0.06, lift: -0.008, up: 0.05, roll: 0.03, hz: 1.8, lag: 0.05 },
      butt: 0.24,
    },
    sights: 0.6,
    ride: { back: 0, up: 0, take: 0 },
    interval: 1.05,
    view: { pitch: 0.022, yaw: 0.006, roll: 0.02, hold: 0.03, rate: 12, pattern: [[1, 0.5]], loop: 0 },
    action: null,
    grain: 9,
  },
  carbine: {
    hip: [0.14, -0.17, -0.415, 0.035, 0.13, -0.08],
    run: [0.085, -0.188, -0.395, -0.1, 0.72, 0.32],
    eye: 0.38,
    zoom: 1.1,
    trim: [0.84, 0.78],
    weight: 1.1,
    length: 0.9,
    scoped: false,
    kick: {
      back: 0.048,
      up: 0.07,
      roll: 0.045,
      hz: 6.2,
      damp: 0.82,
      late: 0.3,
      lag: 0.014,
      shoulder: { back: 0.013, lift: 0.001, up: 0.008, roll: 0.009, hz: 2.9, lag: 0.025 },
      butt: 0.15,
    },
    sights: 0.32,
    ride: { back: 0.016, up: 0.022, take: 0.15 },
    interval: 0.095,
    view: {
      pitch: 0.005,
      yaw: 0.004,
      roll: 0.006,
      hold: 0.03,
      rate: 14,
      pattern: [
        [1, 0.2],
        [1, -0.3],
        [0.95, 0.5],
        [0.9, 0.7],
        [0.85, 0.3],
        [0.8, -0.5],
        [0.8, -0.8],
        [0.8, -0.4],
      ],
      loop: 3,
    },
    action: {
      travel: 0.085,
      rear: 0.03,
      home: 0.085,
      staysOpen: false,
      back: [0.2, 0.4, -0.35],
      forward: [-0.24, -0.5, 0.35],
    },
    grain: 9,
  },
  pistol: {
    hip: [0.105, -0.118, -0.405, 0.03, 0.11, -0.02],
    run: [0.08, -0.13, -0.36, -0.22, 0.6, 0.25],
    eye: 0.44,
    zoom: 0.94,
    trim: [1, 1],
    weight: 0.9,
    length: 0.4,
    scoped: false,
    kick: {
      back: 0.075,
      up: 0.32,
      roll: 0.06,
      hz: 5,
      damp: 0.82,
      late: 0.5,
      lag: 0.022,
      shoulder: { back: 0.026, lift: 0.016, up: 0.035, roll: 0.012, hz: 2.8, lag: 0.036 },
      butt: 0,
    },
    sights: 0.47,
    ride: { back: 0.006, up: 0.03, take: 0.22 },
    interval: 0.14,
    view: {
      pitch: 0.01,
      yaw: 0.005,
      roll: 0.011,
      hold: 0.03,
      rate: 16,
      pattern: [
        [1, 0.2],
        [0.95, -0.5],
        [1.05, 0.6],
        [1, -0.2],
      ],
      loop: 0,
    },
    action: {
      travel: 0.034,
      rear: 0.025,
      home: 0.075,
      staysOpen: true,
      back: [0.25, 0.9, -0.25],
      forward: [-0.3, -1.1, 0.3],
    },
    grain: 12,
  },
}

export const HELD: readonly HeldId[] = ['sniper', 'carbine', 'pistol']
