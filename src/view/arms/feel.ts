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
    hip: [0.135, -0.165, -0.34, 0.03, 0.17, -0.1],
    run: [0.1, -0.18, -0.34, -0.12, 0.62, 0.3],
    eye: 0.12,
    zoom: 1,
    length: 1.1,
    scoped: true,
    kick: {
      back: 0.1,
      up: 0.2,
      roll: 0.08,
      hz: 4,
      damp: 0.75,
      late: 0.45,
      lag: 0.025,
      shoulder: { back: 0.05, lift: -0.006, up: 0.05, roll: 0.04, hz: 1.9, lag: 0.045 },
      butt: 0.24,
    },
    sights: 0.6,
    ride: { back: 0, up: 0, take: 0 },
    interval: 1.05,
    view: { pitch: 0.022, yaw: 0.006, roll: 0.02, hold: 0.03, rate: 12, pattern: [[1, 0.5]], loop: 0 },
    action: null,
    grain: 22,
  },
  carbine: {
    hip: [0.135, -0.16, -0.39, 0.03, 0.15, -0.1],
    run: [0.08, -0.175, -0.37, -0.1, 0.72, 0.32],
    eye: 0.42,
    zoom: 1.08,
    length: 0.9,
    scoped: false,
    kick: {
      back: 0.04,
      up: 0.085,
      roll: 0.06,
      hz: 7,
      damp: 0.7,
      late: 0.25,
      lag: 0.012,
      shoulder: { back: 0.009, lift: 0.001, up: 0.008, roll: 0.012, hz: 3.2, lag: 0.022 },
      butt: 0.15,
    },
    sights: 0.4,
    ride: { back: 0.014, up: 0.03, take: 0.15 },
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
    grain: 30,
  },
  pistol: {
    hip: [0.105, -0.115, -0.38, 0.02, 0.1, -0.04],
    run: [0.08, -0.12, -0.33, -0.22, 0.6, 0.25],
    eye: 0.42,
    zoom: 0.92,
    length: 0.4,
    scoped: false,
    kick: {
      back: 0.07,
      up: 0.4,
      roll: 0.079,
      hz: 5.25,
      damp: 0.73,
      late: 0.5,
      lag: 0.021,
      shoulder: { back: 0.021, lift: 0.022, up: 0.038, roll: 0.016, hz: 2.95, lag: 0.034 },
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
      back: [0.27, 1.1, -0.3],
      forward: [-0.32, -1.38, 0.4],
    },
    grain: 13,
  },
}

export const HELD: readonly HeldId[] = ['sniper', 'carbine', 'pistol']
