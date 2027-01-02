import { BufferAttribute, BufferGeometry } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import { add, norm, sub } from '../../sim/vec.ts'

export type V = Vec3

export interface Paint {
  c: V
  glow?: number
  kind?: number
}

export const KIND = { built: 0, rock: 1, leaf: 2, road: 3, shell: 4 }

export class Kit {
  pos: number[] = []
  nor: number[] = []
  col: number[] = []
  aux: number[] = []
  idx: number[] = []
  ox = 0
  oy = 0
  oz = 0
  cs = 1
  sn = 0
  k = 1
  vis = 1
  floor = 0
  tall = 12

  get count(): number {
    return this.pos.length / 3
  }

  place(x: number, y: number, z: number, yaw = 0, k = 1, vis = 1, tall = 12): this {
    this.ox = x
    this.oy = y
    this.oz = z
    this.cs = Math.cos(yaw)
    this.sn = Math.sin(yaw)
    this.k = k
    this.vis = vis
    this.floor = y
    this.tall = tall * k
    return this
  }

  world(p: V): V {
    const x = p[0] * this.k
    const z = p[2] * this.k
    return [this.ox + x * this.cs + z * this.sn, this.oy + p[1] * this.k, this.oz - x * this.sn + z * this.cs]
  }

  vert(p: V, n: V, m: Paint, ao = -1): number {
    const w = this.world(p)
    this.pos.push(w[0], w[1], w[2])
    this.nor.push(n[0] * this.cs + n[2] * this.sn, n[1], -n[0] * this.sn + n[2] * this.cs)
    this.col.push(m.c[0], m.c[1], m.c[2], m.glow ?? 0)
    const occ = ao >= 0 ? ao : 0.55 + 0.45 * Math.min(1, Math.max(0, (w[1] - this.floor) / this.tall))
    this.aux.push(this.vis, occ, m.kind ?? 0)
    return this.count - 1
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c)
  }

  quad(m: Paint, a: V, b: V, c: V, d: V): void {
    const n = faceNormal(a, b, d)
    const i = this.vert(a, n, m)
    this.vert(b, n, m)
    this.vert(c, n, m)
    this.vert(d, n, m)
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  face(m: Paint, a: V, b: V, c: V): void {
    const n = faceNormal(a, b, c)
    const i = this.vert(a, n, m)
    this.vert(b, n, m)
    this.vert(c, n, m)
    this.idx.push(i, i + 1, i + 2)
  }

  box(m: Paint, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, top: Paint = m): void {
    this.quad(m, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1])
    this.quad(m, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0])
    this.quad(m, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1])
    this.quad(m, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0])
    this.quad(top, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0])
  }

  gable(m: Paint, wall: Paint, x0: number, z0: number, x1: number, z1: number, y: number, rise: number): void {
    const zm = (z0 + z1) / 2
    const e = 0.6
    this.quad(m, [x0 - e, y, z1 + e], [x1 + e, y, z1 + e], [x1 + e, y + rise, zm], [x0 - e, y + rise, zm])
    this.quad(m, [x1 + e, y, z0 - e], [x0 - e, y, z0 - e], [x0 - e, y + rise, zm], [x1 + e, y + rise, zm])
    this.face(wall, [x1, y, z1], [x1, y, z0], [x1, y + rise, zm])
    this.face(wall, [x0, y, z0], [x0, y, z1], [x0, y + rise, zm])
  }

  tube(m: Paint, a: V, b: V, r0: number, r1: number, n = 8, cap = false): void {
    const d = norm(sub(b, a))
    const u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]))
    const v = cross(d, u)
    const i0 = this.count
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1
    const tilt = (r0 - r1) / len
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2
      const c = Math.cos(t)
      const s = Math.sin(t)
      const o: V = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]
      const nn = norm([o[0] + d[0] * tilt, o[1] + d[1] * tilt, o[2] + d[2] * tilt])
      this.vert(add(a, o, r0), nn, m)
      this.vert(add(b, o, r1), nn, m)
      if (i < n) {
        const j = i0 + i * 2
        this.idx.push(j, j + 2, j + 1, j + 1, j + 2, j + 3)
      }
    }
    if (cap && r1 > 0) {
      const c0 = this.vert(b, d, m)
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI * 2
        const o: V = [0, 1, 2].map((q) => u[q] * Math.cos(t) + v[q] * Math.sin(t)) as V
        this.vert(add(b, o, r1), d, m)
        if (i < n) this.idx.push(c0, c0 + 1 + i, c0 + 2 + i)
      }
    }
  }

  post(m: Paint, x: number, y: number, z: number, h: number, r0: number, r1 = r0, n = 8, cap = true): void {
    this.tube(m, [x, y, z], [x, y + h, z], r0, r1, n, cap)
  }

  beam(m: Paint, a: V, b: V, w: number): void {
    this.tube(m, a, b, w, w, 4)
  }

  lathe(m: Paint, at: V, prof: [number, number][], n = 16, axis: V = [0, 1, 0], from = 0, to = Math.PI * 2): void {
    const d = norm(axis)
    const u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]))
    const v = cross(d, u)
    const i0 = this.count
    const rows = prof.length
    for (let j = 0; j < rows; j++) {
      const p0 = prof[Math.max(0, j - 1)]
      const p1 = prof[Math.min(rows - 1, j + 1)]
      const dr = p1[0] - p0[0]
      const dh = p1[1] - p0[1]
      const l = Math.hypot(dr, dh) || 1
      const nr = dh / l
      const nh = -dr / l
      for (let i = 0; i <= n; i++) {
        const t = from + ((to - from) * i) / n
        const c = Math.cos(t)
        const s = Math.sin(t)
        const o: V = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]
        const p = add(add(at, d, prof[j][1]), o, prof[j][0])
        this.vert(p, [o[0] * nr + d[0] * nh, o[1] * nr + d[1] * nh, o[2] * nr + d[2] * nh], m)
        if (i < n && j < rows - 1) {
          const a = i0 + j * (n + 1) + i
          const b = a + n + 1
          this.idx.push(a, a + 1, b, b, a + 1, b + 1)
        }
      }
    }
  }

  dome(m: Paint, at: V, r: number, n = 16, squash = 1, low = 0): void {
    const prof: [number, number][] = []
    for (let j = 0; j <= 7; j++) {
      const a = low + ((Math.PI / 2 - low) * j) / 7
      prof.push([Math.max(0.01, Math.cos(a) * r), Math.sin(a) * r * squash])
    }
    this.lathe(m, at, prof, n)
  }

  blob(m: Paint, at: V, size: V, n: number, rows: number, warp: (d: V) => number, flat = false, cut = -1): void {
    const pts: V[] = []
    const dirs: V[] = []
    for (let j = 0; j <= rows; j++) {
      const lat = cut + ((1 - cut) * j) / rows
      const a = Math.asin(Math.max(-1, Math.min(1, lat)))
      for (let i = 0; i < n; i++) {
        const t = ((i + (j % 2) * 0.5) / n) * Math.PI * 2
        const d: V = [Math.cos(a) * Math.cos(t), Math.sin(a), Math.cos(a) * Math.sin(t)]
        const w = warp(d)
        dirs.push(d)
        pts.push([at[0] + d[0] * size[0] * w, at[1] + d[1] * size[1] * w, at[2] + d[2] * size[2] * w])
      }
    }
    const id = (j: number, i: number): number => j * n + (i % n)
    const i0 = this.count
    if (!flat)
      pts.forEach((p, i) => {
        const d = dirs[i]
        const up = m.kind === KIND.rock ? 0 : 0.35
        this.vert(p, norm([d[0], d[1] + up, d[2]]), m, 0.45 + 0.55 * Math.min(1, Math.max(0, d[1] * 0.6 + 0.5)))
      })
    const emit = (a: number, b: number, c: number): void => {
      if (flat) this.face(m, pts[a], pts[b], pts[c])
      else this.tri(i0 + a, i0 + b, i0 + c)
    }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        emit(id(j, i), id(j + 1, i), id(j, i + 1))
        if (j < rows - 1) emit(id(j, i + 1), id(j + 1, i), id(j + 1, i + 1))
      }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('aCol', new BufferAttribute(new Float32Array(this.col), 4))
    g.setAttribute('aAux', new BufferAttribute(new Float32Array(this.aux), 3))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return g
  }
}

const cross = ([ax, ay, az]: V, [bx, by, bz]: V): V => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]

function faceNormal(a: V, b: V, c: V): V {
  return norm(cross(sub(b, a), sub(c, a)))
}
