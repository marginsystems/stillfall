import type { PartName, Take, Takes } from '../arms/grips.ts'
import { TOOLS } from './kit.ts'

export const SAW_GRIPS: Takes = {
  right: {
    gun: {
      pose: 'rifle',
      at: [0.004, -0.04, 0.004],
      turn: [5, 0, -4],
      trigger: [0, -0.022, -0.044],
      around: [1, 2, 3],
      solid: ['body'],
    },
  },
  left: {
    gun: {
      pose: 'foreend',
      from: 'fore',
      at: [0, 0, -0.02],
      turn: [0, -12, 0],
      around: [0, 1, 2, 3],
      thumb: [-0.018, 0.024, -0.395],
      solid: ['body'],
    },
    mag: {
      pose: 'knife',
      from: 'hold',
      at: [0, 0, 0],
      hand: [
        [0.35, 0.2, -1],
        [1, 0, 0.3],
      ],
      on: 'mag',
      solid: ['mag'],
      around: [0, 1, 2, 3],
    },
    bolt: {
      pose: 'bolt',
      from: 'knob',
      at: [0, 0.004, 0],
      hand: [
        [0.5, 0.1, -1],
        [0.1, -1, 0.1],
      ],
      on: 'bolt',
      solid: ['bolt'],
      seat: false,
    },
  },
}

export const SLOTS: readonly PartName[] = ['body', 'bolt', 'shroud', 'mag', 'trigger']
export const takeOf = (i: number): string => (i === 0 ? 'gun' : `tool${i}`)

const fist = (i: number): Take => ({
  pose: 'knife',
  at: [0.002, 0, 0],
  hand: [
    [0, 0.35, -1],
    [-1, 0, 0],
  ],
  solid: [SLOTS[i]],
  ...(i === 3 ? { thumb: [0.01, 0.06, 0.02] as const } : {}),
  around: [0, 1, 2, 3],
})

export const KNIFE_GRIPS: Takes = {
  right: {
    gun: {
      pose: 'knife',
      at: [-0.003, 0.014, 0.012],
      hand: [
        [0, 0.5, -1],
        [-1, 0, 0],
      ],
      solid: ['body'],
      around: [0, 1, 2, 3],
    },
  },
  left: { gun: { pose: 'knife', at: [-0.5, -0.6, 0.3], fit: false } },
}

export const TOOL_GRIPS: Takes = {
  right: Object.fromEntries(TOOLS.map((_, i) => [takeOf(i), fist(i)])),
  left: { gun: { pose: 'knife', at: [-0.5, -0.6, 0.3], fit: false } },
}
