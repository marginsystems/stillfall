import { BufferAttribute, BufferGeometry, CircleGeometry, LatheGeometry, Vector2 } from 'three'
import type { Vec3 } from '../../sim/level.ts'

interface Hand {
  part: number
  lift: number
  ridge: number
  color: Vec3
  outline: readonly [along: number, half: number][]
}

const BLUED: Vec3 = [0.018, 0.027, 0.058]
const SIGNAL: Vec3 = [0.34, 0.018, 0.012]
const BRASS: Vec3 = [0.62, 0.42, 0.18]

const HANDS: readonly Hand[] = [
  {
    part: 0,
    lift: 0.034,
    ridge: 0.011,
    color: BLUED,
    outline: [
      [-0.17, 0.001],
      [-0.15, 0.034],
      [-0.04, 0.026],
      [0.05, 0.026],
      [0.33, 0.058],
      [0.37, 0.054],
      [0.545, 0.001],
    ],
  },
  {
    part: 1,
    lift: 0.05,
    ridge: 0.01,
    color: BLUED,
    outline: [
      [-0.21, 0.001],
      [-0.19, 0.03],
      [-0.04, 0.02],
      [0.05, 0.02],
      [0.6, 0.039],
      [0.64, 0.036],
      [0.865, 0.001],
    ],
  },
  {
    part: 2,
    lift: 0.066,
    ridge: 0.005,
    color: SIGNAL,
    outline: [
      [-0.3, 0.001],
      [-0.285, 0.03],
      [-0.25, 0.037],
      [-0.215, 0.03],
      [-0.2, 0.011],
      [0.2, 0.0085],
      [0.9, 0.005],
      [0.905, 0.001],
    ],
  },
]

const CAP: readonly [number, number][] = [
  [0.046, 0.06],
  [0.046, 0.074],
  [0.03, 0.084],
  [0.0001, 0.088],
]

export function handShapes(): BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const part: number[] = []
  const idx: number[] = []
  const face = (h: Hand, corners: readonly Vec3[], n: Vec3): void => {
    const i = pos.length / 3
    const l = Math.hypot(...n)
    for (const c of corners) {
      pos.push(...c)
      nor.push(n[0] / l, n[1] / l, n[2] / l)
      col.push(...h.color)
      part.push(h.part)
    }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  for (const h of HANDS)
    h.outline.slice(1).forEach(([y1, w1], i) => {
      const [y0, w0] = h.outline[i]
      const top = h.lift + h.ridge
      const wide = (w0 + w1) / 2
      const low = h.lift - 0.006
      const rise = y1 - y0
      const taper = w0 - w1
      face(
        h,
        [
          [w0, y0, h.lift],
          [w1, y1, h.lift],
          [0, y1, top],
          [0, y0, top],
        ],
        [h.ridge * 1.6, 0, wide],
      )
      face(
        h,
        [
          [0, y0, top],
          [0, y1, top],
          [-w1, y1, h.lift],
          [-w0, y0, h.lift],
        ],
        [-h.ridge * 1.6, 0, wide],
      )
      face(
        h,
        [
          [w0, y0, low],
          [w1, y1, low],
          [w1, y1, h.lift],
          [w0, y0, h.lift],
        ],
        [rise, taper, 0],
      )
      face(
        h,
        [
          [-w0, y0, h.lift],
          [-w1, y1, h.lift],
          [-w1, y1, low],
          [-w0, y0, low],
        ],
        [-rise, taper, 0],
      )
    })
  const sides = 20
  CAP.slice(1).forEach(([r1, z1], i) => {
    const [r0, z0] = CAP[i]
    const hub: Hand = { part: 3, lift: 0, ridge: 0, color: BRASS, outline: [] }
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2
      const b = ((k + 1) / sides) * Math.PI * 2
      const m = (a + b) / 2
      const at = (r: number, t: number, z: number): Vec3 => [Math.cos(t) * r, Math.sin(t) * r, z]
      face(
        hub,
        [at(r0, a, z0), at(r0, b, z0), at(r1, b, z1), at(r1, a, z1)],
        [Math.cos(m) * (z1 - z0), Math.sin(m) * (z1 - z0), r0 - r1 + 1e-4],
      )
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  g.setAttribute('aPart', new BufferAttribute(new Float32Array(part), 1))
  g.setIndex(idx)
  return g
}

export const dialShape = (): BufferGeometry => new CircleGeometry(0.985, 64)

export function glassShape(): BufferGeometry {
  const line = Array.from({ length: 8 }, (_, i) => {
    const r = (1 - i / 7) * 0.985
    return new Vector2(Math.max(r, 1e-4), 0.09 + 0.085 * (1 - (r / 0.985) ** 2))
  })
  const g = new LatheGeometry(line, 48)
  g.rotateX(Math.PI / 2)
  return g
}
