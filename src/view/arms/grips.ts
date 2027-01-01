import type { HeldId } from '../../sim/kinds.ts'
import type { P } from './track.ts'

export type MarkName = 'sight' | 'front' | 'muzzle' | 'eject' | 'knob' | 'pull' | 'fore' | 'hold' | 'foot'
export type PartName = 'body' | 'bolt' | 'shroud' | 'mag' | 'trigger'

export interface Take {
  pose: string
  at: P
  from?: MarkName
  turn?: P
  hand?: readonly [fingers: P, palm: P]
  on?: PartName
  follow?: number
  solid?: readonly (PartName | 'hand')[]
  fit?: false
  seat?: boolean
  trigger?: P
  around?: readonly number[]
  thumb?: P
  tuck?: readonly [number, number, number, number]
}

export type Takes = Record<'left' | 'right', Record<string, Take>>

const knob = (x: number, follow: number): Take => ({
  pose: 'bolt',
  from: 'knob',
  at: [x, 0, 0],
  hand: [
    [-0.3, 0.5, -1],
    [-1, 0.2, 0.2],
  ],
  on: 'bolt',
  follow,
  solid: ['bolt'],
  seat: false,
})

const fore: Take = { pose: 'break_open', from: 'fore', at: [0, -0.004, 0.03], around: [0, 1, 2, 3] }

const magazine = (y: number, lean: number): Take => ({
  pose: 'mag_hold',
  from: 'hold',
  at: [0, y, 0],
  turn: [lean, -15, 0],
  on: 'mag',
  solid: ['mag'],
})

export const GRIPS: Record<HeldId, Takes> = {
  sniper: {
    right: {
      gun: {
        pose: 'stock',
        at: [0.005, -0.004, 0.012],
        turn: [-30, 10, -8],
        trigger: [0, -0.02, -0.044],
        around: [1, 2],
      },
      bolt: knob(0, 0.35),
    },
    left: { gun: fore, mag: magazine(-0.004, 0) },
  },
  carbine: {
    right: {
      gun: {
        pose: 'rifle',
        at: [0.003, -0.03, -0.004],
        turn: [-2, 0, -4],
        trigger: [0, -0.02, -0.047],
        around: [1, 2, 3],
      },
      bolt: knob(0.002, 1),
    },
    left: { gun: fore, mag: magazine(0, 18) },
  },
  pistol: {
    right: {
      gun: { pose: 'pistol', at: [0.0005, -0.0307, 0.0072], turn: [-8.1, 11, -7.8], trigger: [0, -0.019, -0.0422] },
    },
    left: {
      gun: {
        pose: 'support',
        at: [0.01, -0.026, 0.008],
        turn: [-0.5, -4, -1.5],
        solid: ['body', 'hand'],
        thumb: [-0.026, -0.016, -0.04],
      },
      mag: {
        pose: 'foreend',
        at: [-0.0218, -0.0833, 0.026],
        turn: [-5.4, 22, 3],
        tuck: [0.49, -0.23, -0.23, -0.52],
        on: 'mag',
        solid: ['mag'],
        seat: false,
      },
      rack: {
        pose: 'bolt',
        at: [-0.014, 0.024, 0.009],
        turn: [-109, -73, -114],
        on: 'bolt',
        solid: ['bolt'],
        seat: false,
      },
    },
  },
}
