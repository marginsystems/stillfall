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

export interface Eyepiece {
  near: number
  glass: number
  deep: number
}

export interface Feel {
  hip: Offset
  run: Offset
  eye: number
  zoom: number
  trim: readonly [cross: number, depth: number]
  weight: number
  length: number
  scope: Eyepiece | null
  kick: Chain
  sights: number
  ride: { back: number; up: number; take: number }
  interval: number
  view: ViewKick
  action: Action | null
  grain: number
  tower?: readonly [z: number, y: number]
}

export const FEEL: Record<HeldId, Feel> = {
  sniper: {
    hip: [0.135, -0.146, -0.345, 0.025, 0.165, -0.12],
    run: [0.1, -0.175, -0.35, -0.12, 0.62, 0.3],
    eye: 0.12,
    zoom: 1,
    trim: [1, 1],
    weight: 1.3,
    length: 1.1,
    scope: { near: 0.031, glass: 0.0158, deep: 0.0064 },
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
    hip: [0.118, -0.146, -0.375, 0.025, 0.15, -0.13],
    run: [0.085, -0.165, -0.37, -0.1, 0.72, 0.32],
    eye: 0.4,
    zoom: 1.04,
    trim: [1, 1],
    weight: 1.1,
    length: 0.9,
    scope: null,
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
    tower: [-0.55, 0.046],
  },
  repeater: {
    hip: [0.116, -0.15, -0.365, 0.025, 0.15, -0.13],
    run: [0.085, -0.17, -0.36, -0.1, 0.72, 0.32],
    eye: 0.2,
    zoom: 1.04,
    trim: [1, 1],
    weight: 1,
    length: 0.82,
    scope: null,
    kick: {
      back: 0.04,
      up: 0.052,
      roll: 0.034,
      hz: 7.4,
      damp: 0.84,
      late: 0.28,
      lag: 0.011,
      shoulder: { back: 0.011, lift: 0.001, up: 0.006, roll: 0.007, hz: 3.3, lag: 0.02 },
      butt: 0.13,
    },
    sights: 0.3,
    ride: { back: 0.013, up: 0.016, take: 0.15 },
    interval: 0.075,
    view: {
      pitch: 0.0038,
      yaw: 0.0032,
      roll: 0.0045,
      hold: 0.024,
      rate: 16,
      pattern: [
        [1, -0.2],
        [1, 0.25],
        [0.95, 0.4],
        [0.9, -0.3],
        [0.85, -0.6],
        [0.8, -0.35],
        [0.8, 0.45],
        [0.8, 0.65],
      ],
      loop: 2,
    },
    action: {
      travel: 0.085,
      rear: 0.024,
      home: 0.066,
      staysOpen: true,
      back: [0.16, 0.3, -0.26],
      forward: [-0.2, -0.38, 0.26],
    },
    grain: 9,
  },
  pistol: {
    hip: [0.1, -0.112, -0.37, 0.03, 0.17, -0.09],
    run: [0.08, -0.13, -0.35, -0.22, 0.6, 0.25],
    eye: 0.46,
    zoom: 1,
    trim: [1, 1],
    weight: 1.15,
    length: 0.5,
    scope: null,
    kick: {
      back: 0.05,
      up: 0.12,
      roll: 0.14,
      hz: 5.4,
      damp: 0.75,
      late: 0.5,
      lag: 0.024,
      shoulder: { back: 0.012, lift: 0.006, up: 0.02, roll: 0.02, hz: 4.6, lag: 0.03 },
      butt: 0,
      flip: { up: 0.31, back: 0.035, lift: 0.016, rise: 0.055, fall: 0.19 },
    },
    sights: 0.42,
    ride: { back: 0.003, up: 0.012, take: 0.15 },
    interval: 0.26,
    view: {
      pitch: 0.03,
      yaw: 0.009,
      roll: 0.024,
      hold: 0.035,
      rate: 20,
      pattern: [
        [1, 0.3],
        [0.95, -0.5],
        [1.05, 0.6],
        [1, -0.3],
      ],
      loop: 0,
    },
    action: {
      travel: 0.042,
      rear: 0.03,
      home: 0.095,
      staysOpen: true,
      back: [0.4, 1.2, -0.4],
      forward: [-0.5, -1.2, 0.5],
    },
    grain: 12,
  },
}

export const HELD: readonly HeldId[] = ['sniper', 'carbine', 'pistol', 'repeater']
