import type { BufferGeometry } from 'three'
import { blend, carve, egg, relief, rod } from './relief.ts'
import type { Field } from './relief.ts'

const GAP = 0.088

export const EYES = { x: 0.305, y: -0.015, z: 0.3 } as const
export const WOUND = { x: 0.13, y: 0.52, z: 0.5 } as const

function bones(x: number, y: number, z: number): number {
  const s = Math.abs(x)
  let d = egg(s, y, z, [0, 0.3, -0.05], [0.735, 0.67, 0.66])
  d = blend(d, rod(s, y, z, [0.1, 0.165, 0.53], [0.5, 0.215, 0.42], 0.075), 0.12)
  d = carve(d, egg(s, y, z, [0.93, 0.02, 0.3], [0.26, 0.32, 0.42]), 0.14)
  d = blend(d, egg(s, y, z, [0, -0.36, 0.2], [0.33, 0.34, 0.32]), 0.12)
  d = blend(d, rod(s, y, z, [0.6, -0.1, 0.2], [0.34, -0.27, 0.4], 0.085), 0.07)
  d = blend(d, rod(s, y, z, [0.6, -0.1, 0.2], [0.7, 0, -0.08], 0.06), 0.05)
  d = blend(d, rod(s, y, z, [0.52, -0.26, 0], [0.4, -0.74, 0.1], 0.125), 0.07)
  d = blend(d, rod(s, y, z, [0.4, -0.74, 0.1], [0.1, -0.91, 0.3], 0.135), 0.09)
  d = blend(d, egg(s, y, z, [0, -0.63, 0.14], [0.4, 0.28, 0.27]), 0.05)
  d = carve(d, egg(s, y, z, [EYES.x, -0.01, 0.56], [0.215, 0.18, 0.36], -0.22), 0.045)
  d = carve(d, egg(s, y, z, [0.055, -0.285, 0.58], [0.062, 0.135, 0.22], 0.3), 0.025)
  d = carve(d, egg(s, y, z, [0.5, -0.5, 0.42], [0.12, 0.15, 0.22]), 0.08)
  const tooth = Math.min(3, Math.round(s / GAP)) * GAP
  const arc = 0.475 - tooth * tooth * 1.25
  d = blend(d, egg(s, y, z, [tooth, -0.56, arc], [0.043, 0.1, 0.055]), 0.012)
  d = blend(d, egg(s, y, z, [tooth, -0.735, arc - 0.01], [0.04, 0.085, 0.05]), 0.012)
  return carve(d, egg(s, y, z, [0, -0.652, 0.55], [0.4, 0.013, 0.24]), 0.014)
}

const CRACKS = Array.from({ length: 7 }, (_, i) => {
  const a = (i / 7) * Math.PI * 2 + Math.sin(i * 7.3) * 0.3
  const r = 0.28 + 0.2 * Math.abs(Math.sin(i * 3.7))
  const mid = a + Math.sin(i * 5.1) * 0.25
  return [
    [WOUND.x + Math.cos(a) * 0.06, WOUND.y + Math.sin(a) * 0.06],
    [WOUND.x + Math.cos(mid) * r * 0.5, WOUND.y + Math.sin(mid) * r * 0.5],
    [WOUND.x + Math.cos(a) * r, WOUND.y + Math.sin(a) * r],
  ] as const
})

function shot(x: number, y: number, z: number): number {
  let d = bones(x, y, z)
  if (Math.hypot(x - WOUND.x, y - WOUND.y) > 0.6) return d
  for (const [a, b, c] of CRACKS) {
    d = carve(d, rod(x, y, z, [a[0], a[1], 0.6], [b[0], b[1], 0.57], 0.03), 0.02)
    d = carve(d, rod(x, y, z, [b[0], b[1], 0.57], [c[0], c[1], 0.5], 0.022), 0.02)
  }
  return carve(d, egg(x, y, z, [WOUND.x, WOUND.y, 0.6], [0.105, 0.105, 0.2]), 0.03)
}

function visor(x: number, y: number, z: number): number {
  const s = Math.abs(x)
  let d = egg(s, y, z, [0, 0.22, -0.05], [0.74, 0.76, 0.66])
  d = blend(d, egg(s, y, z, [0, -0.4, 0.06], [0.6, 0.56, 0.5]), 0.16)
  d = blend(d, rod(s, y, z, [0, 0.33, 0.6], [0.56, 0.27, 0.34], 0.075), 0.05)
  d = blend(d, rod(s, y, z, [0, 0.98, 0.1], [0, 0.4, 0.66], 0.05), 0.04)
  d = carve(d, rod(s, y, z, [0, 0.13, 0.66], [0.47, 0.13, 0.42], 0.085), 0.03)
  d = blend(d, rod(s, y, z, [0.5, -0.16, 0.34], [0.24, -0.74, 0.5], 0.06), 0.05)
  d = blend(d, egg(s, y, z, [0, -0.44, 0.34], [0.27, 0.34, 0.3]), 0.06)
  for (const h of [-0.3, -0.42, -0.54, -0.66]) d = carve(d, rod(s, y, z, [0, h, 0.7], [0.19, h, 0.62], 0.032), 0.015)
  d = blend(d, egg(s, y, z, [0.66, -0.3, 0.16], [0.16, 0.2, 0.2]), 0.03)
  return carve(d, egg(s, y, z, [0.68, -0.3, 0.38], [0.085, 0.11, 0.1]), 0.02)
}

const cast = (field: Field, step: number): BufferGeometry =>
  relief(field, { x: 0.86, low: -1.1, high: 1.04, floor: -0.12, top: 0.9, step })

export const plainSkull = (): BufferGeometry => cast(bones, 0.024)
export const shotSkull = (step = 0.022): BufferGeometry => cast(shot, step)
export const helmet = (): BufferGeometry => cast(visor, 0.024)
export const sawnSkull = (height: number): { base: BufferGeometry; cap: BufferGeometry } => ({
  base: cast((x, y, z) => Math.max(bones(x, y, z), y - height), 0.026),
  cap: cast((x, y, z) => Math.max(bones(x, y, z), height - y), 0.026),
})
