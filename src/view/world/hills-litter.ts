import { BufferAttribute, BufferGeometry, Mesh } from 'three'
import type { Material } from 'three'
import type { Field, Ground } from './hills-field.ts'
import { dice, ease, noise } from './hills-land.ts'
import type { Spot } from './hills-land.ts'
import type { Root } from './hills-roots.ts'
import { SCOPE } from '../render/tune.ts'

const WHAT = { shade: 3, stone: 5, tuft: 7, bush: 9 }
const ZONE = { inner: 83, outer: 192, road: 6 }
const DISTANT = { left: -0.24, right: 0.1, near: 1380, far: 2000 }
const WATCHED = { west: -46, east: 58, south: -81, north: -190 }

const ROOM = 220000

function twice(a: Float32Array): Float32Array<ArrayBuffer> {
  const b = new Float32Array(a.length * 2)
  b.set(a)
  return b
}

class Heap {
  vertices = 0
  pos = new Float32Array(ROOM * 3)
  nor = new Float32Array(ROOM * 3)
  aux = new Float32Array(ROOM * 4)
  idx: number[] = []

  point(p: V3, n: V3, a: V4): number {
    const at = this.vertices++
    if (at * 3 >= this.pos.length) {
      this.pos = twice(this.pos)
      this.nor = twice(this.nor)
      this.aux = twice(this.aux)
    }
    for (let c = 0; c < 3; c++) {
      this.pos[at * 3 + c] = p[c]
      this.nor[at * 3 + c] = n[c]
    }
    for (let c = 0; c < 4; c++) this.aux[at * 4 + c] = a[c]
    return at
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(this.pos.subarray(0, this.vertices * 3), 3))
    g.setAttribute('normal', new BufferAttribute(this.nor.subarray(0, this.vertices * 3), 3))
    g.setAttribute('aShade', new BufferAttribute(this.aux.subarray(0, this.vertices * 4), 4))
    g.setIndex(new BufferAttribute(new Uint32Array(this.idx), 1))
    return g
  }
}

type V3 = [number, number, number]
type V4 = [number, number, number, number]

const unit = (v: V3): V3 => {
  const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
  return [v[0] / l, v[1] / l, v[2] / l]
}

interface Ply {
  heap: Heap
  field: Field
  rnd: () => number
  away: Spot
}

function cast(s: Ply, x: number, z: number, size: number, reach: number): void {
  const [ax, az] = s.away
  const spot = (u: number, v: number): number => {
    const px = x + (ax * u - az * v) * size
    const pz = z + (az * u + ax * v) * size
    const g = s.field.foot(px, pz)
    return s.heap.point([px, g.y + 0.025, pz], unit(g.n), [u, v, reach, WHAT.shade])
  }
  const a = spot(-2.4, -2.4)
  const b = spot(-2.4, 2.4)
  const c = spot(reach, 2.4)
  const d = spot(reach, -2.4)
  s.heap.idx.push(a, b, c, a, c, d)
}

const SMALL: Spot[] = [
  [1, -0.3],
  [0.8, 0.6],
]
const LARGE: Spot[] = [
  [1, -0.3],
  [0.97, 0.3],
  [0.64, 0.8],
]

function lump(s: Ply, x: number, z: number, size: number, tall: number, tone: number, what: number): void {
  const { heap, rnd, field } = s
  const g: Ground = what === WHAT.stone ? field.foot(x, z) : { y: field.at(x, z), n: [0, 1, 0] }
  const floor = (px: number, pz: number): number => g.y - (g.n[0] * (px - x) + g.n[2] * (pz - z)) / g.n[1]
  const yaw = rnd() * 6.28
  const long = 0.82 + rnd() * 0.45
  const profile = size > 0.16 ? LARGE : SMALL
  const sides = size > 0.16 ? 9 : 6
  const bulge = Array.from({ length: sides }, () => 0.82 + rnd() * 0.36)
  const rows = profile.map(([r, h], k) =>
    bulge.map((b, i) => {
      const a = ((i + k * 0.5) / sides) * 6.283
      const rough = b * (0.92 + rnd() * 0.16)
      const u = Math.cos(a) * r * long * rough * size
      const v = ((Math.sin(a) * r * rough) / long) * size
      const px = x + u * Math.cos(yaw) - v * Math.sin(yaw)
      const pz = z + u * Math.sin(yaw) + v * Math.cos(yaw)
      const n = unit([px - x, h * size * 1.1 + 0.02, pz - z])
      return heap.point([px, floor(px, pz) + h * tall, pz], n, [tone, 0, Math.max(0, h), what])
    }),
  )
  const off = (): number => (rnd() - 0.5) * size * 0.4
  const top = heap.point([x + off(), floor(x, z) + tall, z + off()], [0, 1, 0], [tone, 0, 1, what])
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    for (let k = 0; k + 1 < rows.length; k++)
      heap.idx.push(rows[k][i], rows[k + 1][i], rows[k][j], rows[k][j], rows[k + 1][i], rows[k + 1][j])
    heap.idx.push(rows[rows.length - 1][i], top, rows[rows.length - 1][j])
  }
}

function stone(s: Ply, x: number, z: number, size: number): void {
  lump(s, x, z, size, size * (0.5 + s.rnd() * 0.45), 0.72 + s.rnd() * 0.5, WHAT.stone)
  cast(s, x, z, size, 5.5)
}

function tuft(s: Ply, x: number, z: number, size: number): void {
  const { heap, rnd, field } = s
  const y = field.foot(x, z).y - 0.02
  const tone = 0.65 + rnd() * 0.6
  const hue = rnd()
  const blades = 15 + Math.floor(rnd() * 8)
  for (let i = 0; i < blades; i++) {
    const a = ((i + rnd()) / blades) * 6.283
    const lean = 0.1 + rnd() ** 1.4 * 1.5
    const h = size * (0.3 + rnd() * 0.75)
    const w = size * (0.026 + rnd() * 0.03)
    const c = Math.cos(a)
    const n = Math.sin(a)
    const base = size * (0.04 + rnd() * 0.2)
    const px = x + c * base
    const pz = z + n * base
    const up = unit([c * 0.5, 1, n * 0.5])
    const l = heap.point([px - n * w, y, pz + c * w], up, [tone, hue, 0, WHAT.tuft])
    const r = heap.point([px + n * w, y, pz - c * w], up, [tone, hue, 0, WHAT.tuft])
    const t = heap.point([px + c * h * lean, y + h, pz + n * h * lean], up, [tone, hue, 1, WHAT.tuft])
    heap.idx.push(l, r, t, r, l, t)
  }
  cast(s, x, z, size * 0.45, 4)
}

function mound(s: Ply, root: Root): void {
  const { heap, field, rnd } = s
  const [ax, az] = s.away
  const radii = [0, 0.3, 0.55, 0.85, 1.2, 1.7, 2.4, 3.4, 4.6]
  const sides = 24
  const seed = rnd() * 50
  const lift = (x: number, z: number): number => {
    const d = Math.hypot(x - root.x, z - root.z)
    const lump = 0.55 + 0.9 * noise(x * 1.7 + seed, z * 1.7)
    return 0.24 * Math.exp(-((d / 0.85) ** 2)) * lump + 0.04 - 0.1 * ease(3.2, 4.6, d)
  }
  const rows = radii.map((d) => {
    const row: number[] = []
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * 6.283185
      const x = root.x + Math.cos(a) * d
      const z = root.z + Math.sin(a) * d
      const g = field.foot(x, z)
      const e = 0.12
      const gx = (lift(x + e, z) - lift(x - e, z)) / (2 * e)
      const gz = (lift(x, z + e) - lift(x, z - e)) / (2 * e)
      const u = ((x - root.x) * ax + (z - root.z) * az) / (root.r * 1.5)
      const v = ((z - root.z) * ax - (x - root.x) * az) / (root.r * 1.5)
      const n = unit([g.n[0] - gx, g.n[1], g.n[2] - gz])
      row.push(heap.point([x, g.y + lift(x, z), z], n, [u, v, 11, WHAT.shade]))
    }
    return row
  })
  for (let k = 0; k + 1 < rows.length; k++)
    for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [rows[k][i], rows[k][i + 1], rows[k + 1][i], rows[k + 1][i + 1]]
      heap.idx.push(a, b, c, b, d, c)
    }
  for (let i = 0; i < 7; i++) {
    const a = rnd() * 6.283
    const d = root.r * 2.2 + rnd() * 1.1
    stone(s, root.x + Math.cos(a) * d, root.z + Math.sin(a) * d, 0.06 + rnd() ** 2 * 0.16)
  }
  for (let i = 0; i < 4; i++) {
    const a = rnd() * 6.283
    const d = root.r * 2 + rnd() * 1.4
    tuft(s, root.x + Math.cos(a) * d, root.z + Math.sin(a) * d, 0.2 + rnd() * 0.22)
  }
}

function strew(s: Ply, pick: () => Spot, clusters: number, singles: number): void {
  const { rnd, field } = s
  const free = (x: number, z: number): boolean => {
    const d = Math.hypot(x, z)
    return Math.max(Math.abs(x), Math.abs(z)) > ZONE.inner && d < ZONE.outer && Math.abs(x) > ZONE.road
  }
  const wanted = (x: number, z: number): boolean => free(x, z) && rnd() > 0.65 * ease(3, 20, field.foot(x, z).y)
  const one = (x: number, z: number, big: number): void => {
    if (!free(x, z)) return
    if (rnd() < 0.45) stone(s, x, z, 0.07 + rnd() ** 3 * big)
    else tuft(s, x, z, 0.22 + rnd() ** 1.5 * 0.4)
  }
  for (let i = 0; i < clusters; i++) {
    const [x, z] = pick()
    if (!wanted(x, z)) continue
    stone(s, x, z, 0.18 + rnd() ** 2.4 * 0.3)
    const n = 5 + Math.floor(rnd() * 8)
    for (let k = 0; k < n; k++) {
      const a = rnd() * 6.283
      const d = 0.4 + rnd() ** 1.6 * 4.5
      one(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.22)
    }
  }
  for (let i = 0; i < singles; i++) {
    const [x, z] = pick()
    if (wanted(x, z)) one(x, z, 0.3)
  }
}

function brush(s: Ply, clumps: number): void {
  const { rnd, field } = s
  for (let i = 0; i < clumps; i++) {
    const a = DISTANT.left + rnd() * (DISTANT.right - DISTANT.left)
    const d = DISTANT.near + rnd() ** 1.3 * (DISTANT.far - DISTANT.near)
    const x = Math.sin(a) * d
    const z = -Math.cos(a) * d
    if (field.slope(x, z) > 0.75) continue
    const n = 2 + Math.floor(rnd() * 7)
    for (let k = 0; k < n; k++) {
      const q = rnd() * 6.283
      const r = rnd() ** 0.7 * 22
      const size = 1 + rnd() ** 2 * 2
      lump(s, x + Math.cos(q) * r, z + Math.sin(q) * r * 0.5, size, size * (0.7 + rnd() * 0.5), 0.5 + rnd(), WHAT.bush)
    }
  }
}

export function litterMesh(field: Field, roots: Root[], skin: Material, away: Spot): Mesh {
  const rnd = dice(742)
  const s: Ply = { heap: new Heap(), field, rnd, away }
  for (const r of roots) mound(s, r)
  const { west, east, south, north } = WATCHED
  strew(s, () => [west + rnd() * (east - west), south + rnd() ** 1.8 * (north - south)], 190, 1700)
  strew(
    s,
    () => {
      const a = rnd() * 6.283
      const d = ZONE.inner + rnd() ** 1.4 * (ZONE.outer - ZONE.inner)
      return [Math.cos(a) * d, Math.sin(a) * d]
    },
    110,
    500,
  )
  brush(s, 150)
  const g = s.heap.geometry()
  const mesh = new Mesh(g, skin)
  mesh.name = 'hills-litter'
  mesh.frustumCulled = false
  mesh.onBeforeRender = (_renderer, _scene, camera): void => {
    g.setDrawRange(0, camera.projectionMatrix.elements[5] > SCOPE.from ? Infinity : 0)
  }
  return mesh
}
