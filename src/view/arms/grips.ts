import type { HeldId, RifleId } from '../../sim/kinds.ts'
import type { P } from './track.ts'

export type MarkName = 'sight' | 'front' | 'muzzle' | 'eject' | 'knob' | 'pull' | 'fore' | 'hold' | 'foot'
export type PartName = 'body' | 'bolt' | 'shroud' | 'mag' | 'trigger' | 'crowngrip'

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

const fore = (right: number, back: number, turn: P, thumb: P): Take => ({
  pose: 'foreend',
  from: 'fore',
  at: [right, -0.004, back],
  turn,
  around: [0, 1, 2, 3, 4],
  thumb,
})

const magazine = (y: number, lean: number): Take => ({
  pose: 'mag_hold',
  from: 'hold',
  at: [0, y, 0],
  turn: [lean, -15, 0],
  on: 'mag',
  solid: ['mag'],
})

export const FRONT_GRIP: Record<RifleId, P> = {
  carbine: [0, 0.0045, -0.3],
  repeater: [0, 0.0034, -0.3],
}

const upright = ([x, y, z]: P): Take => ({
  pose: 'mag_hold',
  at: [x, y - 0.032, z - 0.003],
  turn: [-4, -22, 0],
  solid: ['crowngrip'],
})

export const GRIPS: Record<HeldId, Takes> = {
  sniper: {
    right: {
      gun: {
        pose: 'stock',
        at: [-0.004, 0.012, 0.028],
        turn: [0, 5, -5],
        trigger: [0, -0.02, -0.044],
        around: [1, 2, 4],
        thumb: [-0.026, 0.062, 0.02],
      },
      bolt: knob(0, 0.35),
    },
    left: { gun: fore(0.014, -0.01, [0, 10, 0], [-0.03, 0.043, -0.358]), mag: magazine(-0.004, 0) },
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
    left: {
      gun: fore(0.01, 0.008, [6, 19, -3.5], [-0.03, 0.056, -0.338]),
      mag: magazine(0, 18),
      grip: upright(FRONT_GRIP.carbine),
    },
  },
  repeater: {
    right: {
      gun: {
        pose: 'rifle',
        at: [0.003, -0.036, -0.008],
        turn: [-2, 0, -4],
        trigger: [0, -0.0205, -0.0445],
        around: [1, 2, 3],
      },
    },
    left: {
      gun: { ...fore(0.005, 0.008, [10, 8, -5], [-0.03, 0.056, -0.338]), at: [0.005, -0.024, 0.008] },
      mag: magazine(0, 6),
      grip: upright(FRONT_GRIP.repeater),
    },
  },
  pistol: {
    right: {
      gun: { pose: 'pistol', at: [0.0035, -0.0307, 0.0072], turn: [-8.1, 11, -7.8], trigger: [0, -0.0147, -0.043] },
    },
    left: {
      gun: {
        pose: 'support',
        at: [0.018, -0.02, 0.004],
        turn: [-0.5, -12, -4],
        solid: ['body', 'hand'],
        around: [4],
        thumb: [-0.025, 0, -0.06],
      },
      mag: {
        pose: 'foreend',
        at: [-0.0228, -0.0833, 0.01],
        turn: [-5.4, 22, 3],
        tuck: [0.49, -0.23, -0.23, -0.52],
        on: 'mag',
        solid: ['mag'],
        seat: false,
      },
      rack: {
        pose: 'bolt',
        at: [-0.021, 0.038, 0],
        turn: [-109, -73, -114],
        on: 'bolt',
        solid: ['bolt'],
        seat: false,
      },
    },
  },
}
