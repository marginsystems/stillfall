import type { PerspectiveCamera, Vector3 } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import type { Pen } from './flaps.ts'

export const FRIEND = '#8fd6f5'
export const FOE = '#ff7a60'
export const TIME = '#9eeef7'
export const INK = '#f4f2ec'
export const GOLD = '#f2d48a'
export const DIM = 'rgba(244,242,236,0.88)'

export interface Brush {
  readonly g: Pen
  readonly v: Vector3
  middle: () => number
  least: (size: number, pixels: number) => number
  font: (size: number, weight?: number) => void
  text: (s: string, x: number, y: number, color?: string, align?: CanvasTextAlign, spacing?: number) => void
  project: (p: Vec3, cam: PerspectiveCamera) => boolean
}
