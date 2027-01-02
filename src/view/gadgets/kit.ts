import type { P } from '../arms/track.ts'

interface Tool {
  file: string
  grip: P
  yaw: number
  scale: number
  hold: P
  weight: number
}

export const TOOLS: readonly Tool[] = [
  { file: 'wrench', grip: [0.0335, -0.14, 0], yaw: 0.3, scale: 0.82, hold: [0, 0, 0], weight: 1 },
  { file: 'sledge', grip: [-0.005, -0.15, 0], yaw: 0.5, scale: 0.8, hold: [0, -0.005, -0.01], weight: 1.2 },
  { file: 'cutters', grip: [0.061, -0.16, 0], yaw: 0.35, scale: 0.8, hold: [0.03, -0.005, -0.01], weight: 0.9 },
  { file: 'pliers', grip: [0.054, -0.13, -0.003], yaw: 0.5, scale: 0.85, hold: [0.02, 0.02, 0.03], weight: 0.8 },
  { file: 'pan', grip: [0, -0.19, 0.01], yaw: 0.3, scale: 0.9, hold: [0.08, -0.04, -0.06], weight: 1.3 },
]

export const FILES: readonly string[] = [
  'ripper',
  'blade',
  'driver',
  'gear',
  'knife',
  'grenades',
  ...TOOLS.map((t) => t.file),
]

export const toolIndex = (variant: number): number =>
  ((Math.round(variant) % TOOLS.length) + TOOLS.length) % TOOLS.length
