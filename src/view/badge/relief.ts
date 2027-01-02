import { BufferAttribute, BufferGeometry } from 'three'

export type Field = (x: number, y: number, z: number) => number
type Triple = readonly [x: number, y: number, z: number]

const far = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z)

export function egg(x: number, y: number, z: number, c: Triple, r: Triple, tilt = 0): number {
  const dx = x - c[0]
  const dy = y - c[1]
  const cos = tilt ? Math.cos(tilt) : 1
  const sin = tilt ? Math.sin(tilt) : 0
  const u = (dx * cos + dy * sin) / r[0]
  const v = (dy * cos - dx * sin) / r[1]
  const w = (z - c[2]) / r[2]
  const near = far(u, v, w)
  const slope = far(u / r[0], v / r[1], w / r[2])
  return slope < 1e-6 ? -Math.min(r[0], r[1], r[2]) : (near * (near - 1)) / slope
}

export function rod(x: number, y: number, z: number, a: Triple, b: Triple, r: number): number {
  const bx = b[0] - a[0]
  const by = b[1] - a[1]
  const bz = b[2] - a[2]
  const px = x - a[0]
  const py = y - a[1]
  const pz = z - a[2]
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)))
  return far(px - bx * t, py - by * t, pz - bz * t) - r
}

export function blend(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

export const carve = (a: number, b: number, k: number): number => -blend(-a, b, k)

interface Box {
  x: number
  low: number
  high: number
  floor: number
  top: number
  step: number
}

const REST = [0.05, 0.047, 0.043] as const
const LIT = [0.86, 0.865, 0.88] as const

export function relief(field: Field, box: Box): BufferGeometry {
  const nx = Math.ceil((box.x * 2) / box.step)
  const ny = Math.ceil((box.high - box.low) / box.step)
  const wide = nx + 1
  const count = wide * (ny + 1)
  const at = new Float32Array(count * 3)
  const state = new Uint8Array(count)
  const e = box.step * 0.35
  const normal: [number, number, number] = [0, 0, 1]
  const slope = (x: number, y: number, z: number): void => {
    const gx = field(x + e, y, z) - field(x - e, y, z)
    const gy = field(x, y + e, z) - field(x, y - e, z)
    const gz = field(x, y, z + e) - field(x, y, z - e)
    const l = far(gx, gy, gz) || 1
    normal[0] = gx / l
    normal[1] = gy / l
    normal[2] = gz / l
  }
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * wide + i
      const x = -box.x + i * box.step
      const y = box.low + j * box.step
      let z = box.top
      let best = Infinity
      let bestZ = z
      for (let s = 0; s < 48 && z > box.floor; s++) {
        const d = field(x, y, z)
        if (d < best) {
          best = d
          bestZ = z
        }
        if (d < 0.0025) {
          state[k] = 1
          break
        }
        z -= d * 0.85
      }
      at[k * 3] = x
      at[k * 3 + 1] = y
      at[k * 3 + 2] = bestZ
    }
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = j * wide + i
      if (state[k]) continue
      let near = false
      for (let b = Math.max(0, j - 1); b <= Math.min(ny, j + 1); b++)
        for (let a = Math.max(0, i - 1); a <= Math.min(nx, i + 1); a++) near ||= state[b * wide + a] === 1
      if (!near) continue
      state[k] = 2
      for (let s = 0; s < 5; s++) {
        const d = field(at[k * 3], at[k * 3 + 1], at[k * 3 + 2])
        slope(at[k * 3], at[k * 3 + 1], at[k * 3 + 2])
        for (let c = 0; c < 3; c++) at[k * 3 + c] -= normal[c] * d * 0.9
      }
    }
  const normals = new Float32Array(count * 3)
  const colours = new Float32Array(count * 3)
  for (let k = 0; k < count; k++) {
    if (!state[k]) continue
    const [x, y, z] = [at[k * 3], at[k * 3 + 1], at[k * 3 + 2]]
    slope(x, y, z)
    let open = 0
    for (const r of [0.05, 0.12, 0.24])
      open += Math.min(1, Math.max(0, field(x + normal[0] * r, y + normal[1] * r, z + normal[2] * r) / r)) / 3
    const light = Math.min(1, Math.max(0, (open - 0.42) / 0.5)) ** 1.25
    for (let c = 0; c < 3; c++) {
      normals[k * 3 + c] = normal[c]
      colours[k * 3 + c] = REST[c] + (LIT[c] - REST[c]) * light
    }
  }
  const index: number[] = []
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * wide + i
      const b = a + 1
      const c = a + wide
      const d = c + 1
      if (state[a] && state[b] && state[d]) index.push(a, b, d)
      if (state[a] && state[d] && state[c]) index.push(a, d, c)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(at, 3))
  g.setAttribute('normal', new BufferAttribute(normals, 3))
  g.setAttribute('color', new BufferAttribute(colours, 3))
  g.setIndex(index)
  const out = g.toNonIndexed()
  g.dispose()
  return out
}
