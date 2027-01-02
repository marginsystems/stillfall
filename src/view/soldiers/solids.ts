import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three'

export interface Grip {
  joints: number[]
  pulls: number[]
}

export interface Solid {
  at: number[]
  up: number[]
  tag: number[]
  index: number[]
  seed?: number
  grip?: Grip
}

export type Ring = readonly [radius: number, height: number, edge: number]

interface Turned {
  part: number
  around: number
  from?: number
  sweep?: number
}

interface Block {
  size: Vector3
  bevel: number
  part: number
}

const ONE = new Matrix4()
const p = new Vector3()
const n = new Vector3()

export const makeSolid = (): Solid => ({ at: [], up: [], tag: [], index: [] })

export function vertex(s: Solid, at: Vector3, up: Vector3, tag: readonly number[], place: Matrix4 = ONE): number {
  p.copy(at).applyMatrix4(place)
  n.copy(up).transformDirection(place)
  s.at.push(p.x, p.y, p.z)
  s.up.push(n.x, n.y, n.z)
  s.tag.push(tag[0], tag[1], s.seed ?? tag[2], tag[3])
  return s.at.length / 3 - 1
}

export function toGeometry(s: Solid): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(s.at), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(s.up), 3))
  g.setAttribute('aTag', new BufferAttribute(new Float32Array(s.tag), 4))
  g.setIndex(s.index)
  return g
}

export function weld(parts: readonly (readonly [Solid, number])[]): BufferGeometry {
  const points = parts.reduce((sum, [s]) => sum + s.at.length / 3, 0)
  const corners = parts.reduce((sum, [s]) => sum + s.index.length, 0)
  const at = new Float32Array(points * 3)
  const up = new Float32Array(points * 3)
  const tag = new Float32Array(points * 4)
  const joints = new Uint8Array(points * 4)
  const pulls = new Uint16Array(points * 4)
  const index = points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners)
  let first = 0
  let next = 0
  for (const [s, bone] of parts) {
    at.set(s.at, first * 3)
    up.set(s.up, first * 3)
    tag.set(s.tag, first * 4)
    for (const i of s.index) index[next++] = i + first
    const count = s.at.length / 3
    for (let i = 0; i < count * 4; i++) {
      joints[first * 4 + i] = s.grip ? s.grip.joints[i] : i % 4 ? 0 : bone
      pulls[first * 4 + i] = Math.round((s.grip ? s.grip.pulls[i] : i % 4 ? 0 : 1) * 65535)
    }
    first += count
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(at, 3))
  g.setAttribute('normal', new BufferAttribute(up, 3))
  g.setAttribute('aTag', new BufferAttribute(tag, 4))
  g.setIndex(new BufferAttribute(index, 1))
  g.setAttribute('skinIndex', new BufferAttribute(joints, 4))
  g.setAttribute('skinWeight', new BufferAttribute(pulls, 4, true))
  return g
}

const a = new Vector3()
const b = new Vector3()

function slopes(rings: readonly Ring[]): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i + 1 < rings.length; i++) {
    const dr = rings[i + 1][0] - rings[i][0]
    const dz = rings[i + 1][1] - rings[i][1]
    const l = Math.hypot(dr, dz) || 1
    out.push([dz / l, -dr / l])
  }
  return out
}

export function turn(s: Solid, rings: readonly Ring[], how: Turned, place: Matrix4 = ONE): void {
  const sides = slopes(rings)
  const from = how.from ?? 0
  const sweep = how.sweep ?? Math.PI * 2
  const blend = (i: number, j: number): [number, number] => {
    const me = sides[i]
    const other = sides[j] as [number, number] | undefined
    if (!other || me[0] * other[0] + me[1] * other[1] < 0.55) return me
    const x = me[0] + other[0]
    const y = me[1] + other[1]
    const l = Math.hypot(x, y)
    return [x / l, y / l]
  }
  for (let i = 0; i < sides.length; i++) {
    const ends = [blend(i, i - 1), blend(i, i + 1)]
    const first = s.at.length / 3
    for (let k = 0; k <= how.around; k++) {
      const t = from + (k / how.around) * sweep
      const c = Math.cos(t)
      const d = Math.sin(t)
      for (const e of [0, 1]) {
        const [r, z, edge] = rings[i + e]
        vertex(
          s,
          a.set(c * r, d * r, z),
          b.set(c * ends[e][0], d * ends[e][0], ends[e][1]),
          [how.part, edge, t, r],
          place,
        )
      }
    }
    for (let k = 0; k < how.around; k++) {
      const q = first + k * 2
      s.index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3)
    }
  }
}

export function block(s: Solid, { size, bevel, part }: Block, place: Matrix4): void {
  const h = [size.x / 2, size.y / 2, size.z / 2]
  const corner = (sx: number, sy: number, sz: number, axis: number, edge: number): number => {
    const sign = [sx, sy, sz]
    const at = sign.map((v, i) => v * (i === axis ? h[i] : h[i] - bevel))
    b.set(axis === 0 ? sx : 0, axis === 1 ? sy : 0, axis === 2 ? sz : 0)
    return vertex(s, a.set(at[0], at[1], at[2]), b, [part, edge, at[0], at[1]], place)
  }
  const quad = (v: number[], out: Vector3): void => {
    const pos = (i: number, to: Vector3): Vector3 => to.fromArray(s.at, v[i] * 3)
    const e1 = pos(1, new Vector3()).sub(pos(0, new Vector3()))
    const e2 = pos(2, new Vector3()).sub(pos(0, new Vector3()))
    const good = e1.cross(e2).dot(out.clone().transformDirection(place)) > 0
    for (let i = 1; i + 1 < v.length; i++) s.index.push(...(good ? [v[0], v[i], v[i + 1]] : [v[0], v[i + 1], v[i]]))
  }
  const signs = [-1, 1]
  for (let axis = 0; axis < 3; axis++)
    for (const side of signs) {
      const at = (u: number, v: number): [number, number, number] =>
        axis === 0 ? [side, u, v] : axis === 1 ? [u, side, v] : [u, v, side]
      const ring = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]
      quad(
        ring.map((c) => corner(...c, axis, 0)),
        new Vector3(...[0, 1, 2].map((i) => (i === axis ? side : 0))),
      )
    }
  for (let axis = 0; axis < 3; axis++) {
    const [i, j] = [(axis + 1) % 3, (axis + 2) % 3]
    for (const u of signs)
      for (const v of signs) {
        const at = (w: number): [number, number, number] => {
          const c: [number, number, number] = [0, 0, 0]
          c[axis] = w
          c[i] = u
          c[j] = v
          return c
        }
        const out = new Vector3(...at(0))
        quad([corner(...at(-1), i, 1), corner(...at(1), i, 1), corner(...at(1), j, 1), corner(...at(-1), j, 1)], out)
      }
  }
  for (const x of signs)
    for (const y of signs)
      for (const z of signs)
        quad([corner(x, y, z, 0, 1), corner(x, y, z, 1, 1), corner(x, y, z, 2, 1)], new Vector3(x, y, z))
}

interface Relief {
  x0: number
  y0: number
  step: number
  nx: number
  ny: number
  z: Float32Array
}

type Span = readonly [x0: number, x1: number, y0: number, y1: number]

export function relief(list: readonly BufferGeometry[], span: Span, step: number): Relief {
  const [x0, x1, y0, y1] = span
  const nx = Math.round((x1 - x0) / step) + 1
  const ny = Math.round((y1 - y0) / step) + 1
  const z = new Float32Array(nx * ny).fill(-1)
  const v = [new Vector3(), new Vector3(), new Vector3()]
  for (const g of list) {
    const pos = g.getAttribute('position')
    const index = g.getIndex()
    const count = index ? index.count : pos.count
    for (let i = 0; i < count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, index ? index.getX(i + k) : i + k)
      const [A, B, C] = v
      if (Math.max(A.z, B.z, C.z) < 0) continue
      const i0 = Math.max(0, Math.ceil((Math.min(A.x, B.x, C.x) - x0) / step))
      const i1 = Math.min(nx - 1, Math.floor((Math.max(A.x, B.x, C.x) - x0) / step))
      const j0 = Math.max(0, Math.ceil((Math.min(A.y, B.y, C.y) - y0) / step))
      const j1 = Math.min(ny - 1, Math.floor((Math.max(A.y, B.y, C.y) - y0) / step))
      const det = (B.y - C.y) * (A.x - C.x) + (C.x - B.x) * (A.y - C.y)
      if (i1 < i0 || j1 < j0 || Math.abs(det) < 1e-12) continue
      for (let j = j0; j <= j1; j++)
        for (let m = i0; m <= i1; m++) {
          const x = x0 + m * step
          const y = y0 + j * step
          const u = ((B.y - C.y) * (x - C.x) + (C.x - B.x) * (y - C.y)) / det
          const w = ((C.y - A.y) * (x - C.x) + (A.x - C.x) * (y - C.y)) / det
          if (u < 0 || w < 0 || u + w > 1) continue
          const d = u * A.z + w * B.z + (1 - u - w) * C.z
          if (d > z[j * nx + m]) z[j * nx + m] = d
        }
    }
  }
  return { x0, y0, step, nx, ny, z }
}

function heightAt(r: Relief, x: number, y: number): number {
  const u = Math.min(r.nx - 1.001, Math.max(0, (x - r.x0) / r.step))
  const v = Math.min(r.ny - 1.001, Math.max(0, (y - r.y0) / r.step))
  const i = Math.floor(u)
  const j = Math.floor(v)
  const f = u - i
  const g = v - j
  const q = j * r.nx + i
  const low = r.z[q] * (1 - f) + r.z[q + 1] * f
  const high = r.z[q + r.nx] * (1 - f) + r.z[q + r.nx + 1] * f
  return low * (1 - g) + high * g
}

interface Strap {
  path: readonly (readonly [number, number])[]
  width: number
  lift: number
  part: number
}

const side = new Vector3()
const along = new Vector3()

export function strap(s: Solid, r: Relief, { path, width, lift, part }: Strap, back: Matrix4): void {
  const spots: Vector3[] = []
  const steps = 14
  const total = path.length - 1
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * total
    const k = Math.min(total - 1, Math.floor(t))
    const f = t - k
    const x = path[k][0] + (path[k + 1][0] - path[k][0]) * f
    const y = path[k][1] + (path[k + 1][1] - path[k][1]) * f
    let z = -1
    for (const o of [-0.45, 0, 0.45]) z = Math.max(z, heightAt(r, x + o * width, y), heightAt(r, x, y + o * width))
    spots.push(new Vector3(x, y, z + lift))
  }
  for (let pass = 0; pass < 2; pass++)
    for (let i = 1; i < steps; i++) spots[i].z = Math.max(spots[i].z, (spots[i - 1].z + spots[i + 1].z) / 2)
  const rows: number[][] = []
  const face = new Vector3()
  let run = 0
  spots.forEach((at, i) => {
    along.subVectors(spots[Math.min(steps, i + 1)], spots[Math.max(0, i - 1)]).normalize()
    if (i) run += at.distanceTo(spots[i - 1])
    side.set(along.y, -along.x, 0).normalize()
    face.crossVectors(side, along).normalize()
    const row: number[] = []
    const cut: [number, number, number, number][] = [
      [-1, -3, -1, 0],
      [-1, 0.4, -1, 0.25],
      [-0.9, 1, -0.35, 1],
      [0, 1.35, 0, 1],
      [0.9, 1, 0.35, 1],
      [1, 0.4, 1, 0.25],
      [1, -3, 1, 0],
    ]
    for (const [u, h, nu, nf] of cut) {
      a.copy(at)
        .addScaledVector(side, (u * width) / 2)
        .addScaledVector(face, h * 0.0016)
      b.copy(side).multiplyScalar(nu).addScaledVector(face, nf).normalize()
      row.push(vertex(s, a, b, [part, Math.abs(u) > 0.95 ? 1 : 0, u, run], back))
    }
    rows.push(row)
  })
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < 6; k++)
      s.index.push(rows[i][k], rows[i][k + 1], rows[i + 1][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k])
}

export type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number]

export function without(g: BufferGeometry, boxes: readonly Box[]): BufferGeometry {
  const index = g.getIndex()
  if (!boxes.length || !index) return g
  const pos = g.getAttribute('position')
  const up = new Int32Array(pos.count).map((_, i) => i)
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]]
    return i
  }
  for (let i = 0; i < index.count; i += 3) for (const k of [1, 2]) up[root(index.getX(i + k))] = root(index.getX(i))
  const inside = (i: number, [x0, y0, z0, x1, y1, z1]: Box): boolean => {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    return x > x0 && x < x1 && y > y0 && y < y1 && z > z0 && z < z1
  }
  const mask = new Int32Array(pos.count).fill(-1)
  for (let i = 0; i < pos.count; i++) {
    let hit = 0
    boxes.forEach((box, k) => (hit |= inside(i, box) ? 1 << k : 0))
    mask[root(i)] &= hit
  }
  const keep: number[] = []
  for (let i = 0; i < index.count; i += 3)
    if (!mask[root(index.getX(i))]) for (const k of [0, 1, 2]) keep.push(index.getX(i + k))
  const out = g.clone()
  out.setIndex(keep)
  return out
}
