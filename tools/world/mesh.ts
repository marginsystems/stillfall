import { LAYER_NAMES, LAYERS } from './looks.ts'
import type { Look } from './looks.ts'
import { add, cross, dot, len, mad, mul, norm, sub } from './math.ts'
import type { V } from './math.ts'

export type Mode = 'map' | 'probe' | 'far'

export interface Chart {
  w: number
  h: number
  density: number
  room: number
}

export interface Plane {
  chart: number
  origin: V
  u: V
  v: V
}

export interface Batch {
  pos: number[]
  nor: number[]
  uv: number[]
  tint: number[]
  info: number[]
  chart: number[]
  spot: number[]
  index: number[]
}

export interface Xf {
  o: V
  x: V
  y: V
  z: V
}

export const IDENT: Xf = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }

export function xf(o: V, yaw = 0, pitch = 0, roll = 0): Xf {
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const cr = Math.cos(roll)
  const sr = Math.sin(roll)
  const r = (p: V): V => {
    const x1 = p[0] * cr - p[1] * sr
    const y1 = p[0] * sr + p[1] * cr
    const y2 = y1 * cp - p[2] * sp
    const z2 = y1 * sp + p[2] * cp
    return [x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy]
  }
  return { o, x: r([1, 0, 0]), y: r([0, 1, 0]), z: r([0, 0, 1]) }
}

export const dirOf = (f: Xf, p: V): V => [
  f.x[0] * p[0] + f.y[0] * p[1] + f.z[0] * p[2],
  f.x[1] * p[0] + f.y[1] * p[1] + f.z[1] * p[2],
  f.x[2] * p[0] + f.y[2] * p[1] + f.z[2] * p[2],
]
export const atOf = (f: Xf, p: V): V => add(f.o, dirOf(f, p))
export const join = (a: Xf, b: Xf): Xf => ({ o: atOf(a, b.o), x: dirOf(a, b.x), y: dirOf(a, b.y), z: dirOf(a, b.z) })

export function axes(n: V): [V, V] {
  if (Math.abs(n[1]) > 0.95)
    return [
      [1, 0, 0],
      [0, 0, n[1] > 0 ? -1 : 1],
    ]
  const u = norm(cross([0, 1, 0], n))
  return [u, cross(n, u)]
}

const batch = (): Batch => ({ pos: [], nor: [], uv: [], tint: [], info: [], chart: [], spot: [], index: [] })

export interface State {
  mode: Mode
  density: number
  room: number
  base: number
  grime: number
  plane: Plane | null
  frame: Xf
  shade: number
  swap: boolean
  cast: boolean
}

export type Side = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz'

export class Geo {
  batches: Record<Mode | 'glow', Batch> = { map: batch(), probe: batch(), far: batch(), glow: batch() }
  charts: Chart[] = []
  s: State = {
    mode: 'probe',
    density: 1,
    room: -1,
    base: 0,
    grime: 0.5,
    plane: null,
    frame: IDENT,
    shade: 1,
    swap: false,
    cast: true,
  }

  with(change: Partial<State>, build: () => void): void {
    const before = this.s
    this.s = { ...before, ...change }
    build()
    this.s = before
  }

  at(o: V, yaw: number, build: () => void, pitch = 0, roll = 0): void {
    this.with({ frame: join(this.s.frame, xf(o, yaw, pitch, roll)) }, build)
  }

  world(p: V): V {
    return atOf(this.s.frame, p)
  }

  chart(w: number, h: number, k = 1): number {
    return (
      this.charts.push({ w: Math.max(w, 0.04), h: Math.max(h, 0.04), density: this.s.density * k, room: this.s.room }) -
      1
    )
  }

  plane(origin: V, u: V, v: V, w: number, h: number, k = 1): Plane {
    return { chart: this.chart(w, h, k), origin, u, v }
  }

  target(look: Look): Batch {
    return look.glow ? this.batches.glow : this.batches[this.s.mode]
  }

  vert(b: Batch, look: Look, p: V, n: V, u: number, v: number, chart: number, cu: number, cv: number): number {
    const s = this.s
    const w = atOf(s.frame, p)
    const m = dirOf(s.frame, n)
    const i = b.pos.length / 3
    b.pos.push(w[0], w[1], w[2])
    b.nor.push(m[0], m[1], m[2])
    const tile = LAYERS[look.layer]
    if (s.swap) b.uv.push(v / tile, u / tile)
    else b.uv.push(u / tile, v / tile)
    const k = look.glow ? 1 : s.shade
    b.tint.push(look.tint[0] * k, look.tint[1] * k, look.tint[2] * k, look.glow ?? s.grime)
    b.info.push(LAYER_NAMES.indexOf(look.layer), s.room + 1, s.base, s.cast ? 1 : 0)
    b.chart.push(chart)
    b.spot.push(cu, cv)
    return i
  }

  poly(look: Look, pts: V[], normals?: V[], plane?: Plane | null): void {
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])))
    if (len(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))) < 1e-10) {
      if (pts.length < 4) return
      const c = cross(sub(pts[2], pts[0]), sub(pts[3], pts[0]))
      if (len(c) < 1e-10) return
      n = norm(c)
    }
    const [u, v] = axes(n)
    const b = this.target(look)
    let pl = plane === undefined ? this.s.plane : plane
    if (this.s.mode === 'map' && !look.glow && !pl) {
      let u0 = Infinity
      let u1 = -Infinity
      let v0 = Infinity
      let v1 = -Infinity
      for (const p of pts) {
        const a = dot(p, u)
        const c = dot(p, v)
        u0 = Math.min(u0, a)
        u1 = Math.max(u1, a)
        v0 = Math.min(v0, c)
        v1 = Math.max(v1, c)
      }
      pl = this.plane(add(mul(u, u0), mul(v, v0)), u, v, u1 - u0, v1 - v0)
    }
    const first = b.pos.length / 3
    pts.forEach((p, i) => {
      let cu = 0
      let cv = 0
      if (pl) {
        const d = sub(p, pl.origin)
        const c = this.charts[pl.chart]
        cu = Math.min(c.w, Math.max(0, dot(d, pl.u)))
        cv = Math.min(c.h, Math.max(0, dot(d, pl.v)))
      }
      this.vert(b, look, p, normals?.[i] ?? n, dot(p, u), dot(p, v), pl ? pl.chart : -1, cu, cv)
    })
    for (let i = 1; i < pts.length - 1; i++) b.index.push(first, first + i, first + i + 1)
  }

  face(look: Look, o: V, du: V, dv: V, plane?: Plane | null): void {
    this.poly(look, [o, add(o, du), add(add(o, du), dv), add(o, dv)], undefined, plane)
  }

  grid(
    look: Look,
    cols: number,
    rows: number,
    at: (i: number, j: number) => V,
    size: [number, number],
    flat = false,
  ): void {
    const pts: V[] = []
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) pts.push(at(i / cols, j / rows))
    const get = (i: number, j: number): V =>
      pts[Math.min(rows, Math.max(0, j)) * (cols + 1) + Math.min(cols, Math.max(0, i))]
    if (flat) {
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) this.poly(look, [get(i, j), get(i + 1, j), get(i + 1, j + 1), get(i, j + 1)])
      return
    }
    const b = this.target(look)
    const chart = this.s.mode === 'map' && !look.glow ? this.chart(size[0], size[1]) : -1
    const first = b.pos.length / 3
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        let du = sub(get(i + 1, j), get(i - 1, j))
        if (len(du) < 1e-7) {
          const k = j < rows ? j + 1 : j - 1
          du = sub(get(i + 1, k), get(i - 1, k))
        }
        const n = norm(cross(du, sub(get(i, j + 1), get(i, j - 1))))
        const cu = (i / cols) * size[0]
        const cv = (j / rows) * size[1]
        this.vert(b, look, get(i, j), n, cu, cv, chart, cu, cv)
      }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const a = first + j * (cols + 1) + i
        const c = a + cols + 1
        b.index.push(a, a + 1, c + 1, a, c + 1, c)
      }
  }

  box(look: Look, lo: V, hi: V, skip: Side[] = [], top?: Look): void {
    const [x0, y0, z0] = lo
    const [x1, y1, z1] = hi
    const w = x1 - x0
    const h = y1 - y0
    const d = z1 - z0
    if (w <= 1e-5 || h <= 1e-5 || d <= 1e-5) return
    const has = (s: Side): boolean => !skip.includes(s)
    if (has('px')) this.face(look, [x1, y0, z1], [0, 0, -d], [0, h, 0])
    if (has('nx')) this.face(look, [x0, y0, z0], [0, 0, d], [0, h, 0])
    if (has('pz')) this.face(look, [x0, y0, z1], [w, 0, 0], [0, h, 0])
    if (has('nz')) this.face(look, [x1, y0, z0], [-w, 0, 0], [0, h, 0])
    if (has('py')) this.face(top ?? look, [x0, y1, z1], [w, 0, 0], [0, 0, -d])
    if (has('ny')) this.face(look, [x0, y0, z0], [w, 0, 0], [0, 0, d])
  }

  block(look: Look, c: V, size: V, bevel = 0, skip: Side[] = []): void {
    const lo: V = [c[0] - size[0] / 2, c[1] - size[1] / 2, c[2] - size[2] / 2]
    const hi: V = [c[0] + size[0] / 2, c[1] + size[1] / 2, c[2] + size[2] / 2]
    if (bevel > 0) this.soft(look, lo, hi, bevel, skip)
    else this.box(look, lo, hi, skip)
  }

  soft(look: Look, lo: V, hi: V, bevel: number, skip: Side[] = []): void {
    const size = sub(hi, lo)
    const r = Math.min(bevel, size[0] / 2.2, size[1] / 2.2, size[2] / 2.2)
    if (r < 0.002) return this.box(look, lo, hi, skip)
    const names: Side[][] = [
      ['nx', 'px'],
      ['ny', 'py'],
      ['nz', 'pz'],
    ]
    const pt = (a: number[]): V => [a[0], a[1], a[2]]
    const corner = (sx: number, sy: number, sz: number, axis: number): V => {
      const sg = [sx, sy, sz]
      return pt(sg.map((g, k) => (g > 0 ? hi[k] : lo[k]) - (k === axis ? 0 : g * r)))
    }
    const emit = (pts: V[]): void => {
      const c = mul(add(lo, hi), 0.5)
      const mid = mul(pts.reduce(add), 1 / pts.length)
      const n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))
      this.poly(look, dot(n, sub(mid, c)) < 0 ? [...pts].reverse() : pts)
    }
    const ring = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
    for (let a = 0; a < 3; a++)
      for (const g of [-1, 1]) {
        if (skip.includes(names[a][g > 0 ? 1 : 0])) continue
        emit(
          ring.map(([p, q]) => {
            const sg = [0, 0, 0]
            sg[a] = g
            sg[(a + 1) % 3] = p
            sg[(a + 2) % 3] = q
            return corner(sg[0], sg[1], sg[2], a)
          }),
        )
      }
    const mode = this.s.mode
    if (mode === 'map') this.s.mode = 'probe'
    const keep = this.s.plane
    this.s.plane = null
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3
      const c = (a + 2) % 3
      for (const [p, q] of ring) {
        const mk = (e: number, axis: number): V => {
          const sg = [0, 0, 0]
          sg[a] = e
          sg[b] = p
          sg[c] = q
          return corner(sg[0], sg[1], sg[2], axis)
        }
        emit([mk(-1, b), mk(1, b), mk(1, c), mk(-1, c)])
      }
    }
    for (const [p, q] of ring)
      for (const e of [-1, 1]) emit([corner(p, q, e, 0), corner(p, q, e, 1), corner(p, q, e, 2)])
    this.s.mode = mode
    this.s.plane = keep
  }

  cyl(look: Look, a: V, b: V, r0: number, r1 = r0, sides = 10, caps = true): void {
    const axis = sub(b, a)
    const l = len(axis)
    if (l < 1e-5) return
    const w = mul(axis, 1 / l)
    const ref: V = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    const u = norm(cross(ref, w))
    const v = cross(w, u)
    const dir = (t: number): V => add(mul(u, Math.cos(t * Math.PI * 2)), mul(v, Math.sin(t * Math.PI * 2)))
    this.grid(look, sides, 1, (i, j) => mad(j ? b : a, dir(i), j ? r1 : r0), [Math.PI * (r0 + r1), l])
    if (!caps) return
    const ringAt = (c: V, r: number): V[] => Array.from({ length: sides }, (_, i) => mad(c, dir(i / sides), r))
    if (r1 > 1e-4) this.poly(look, ringAt(b, r1))
    if (r0 > 1e-4) this.poly(look, ringAt(a, r0).reverse())
  }

  tube(look: Look, path: V[], r: number | ((t: number) => number), sides = 6): void {
    const n = path.length - 1
    if (n < 1) return
    const frames: [V, V][] = []
    let total = 0
    let u: V = [1, 0, 0]
    for (let i = 0; i <= n; i++) {
      const w = norm(sub(path[Math.min(n, i + 1)], path[Math.max(0, i - 1)]))
      if (i === 0) u = norm(cross(Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], w))
      else {
        u = norm(mad(u, w, -dot(u, w)))
        total += len(sub(path[i], path[i - 1]))
      }
      frames.push([u, cross(w, u)])
    }
    const rad = typeof r === 'number' ? () => r : r
    this.grid(
      look,
      sides,
      n,
      (i, j) => {
        const k = Math.round(j * n)
        const [fu, fv] = frames[k]
        const t = i * Math.PI * 2
        return mad(mad(path[k], fu, Math.cos(t) * rad(j)), fv, Math.sin(t) * rad(j))
      },
      [Math.PI * 2 * rad(0.5), total],
    )
  }

  lathe(look: Look, c: V, profile: [number, number][], sides = 16): void {
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0] = profile[k]
      const [r1, y1] = profile[k + 1]
      this.grid(
        look,
        sides,
        1,
        (i, j) => {
          const t = -i * Math.PI * 2
          const r = j ? r1 : r0
          return [c[0] + Math.cos(t) * r, c[1] + (j ? y1 : y0), c[2] + Math.sin(t) * r]
        },
        [Math.PI * (r0 + r1), Math.hypot(r1 - r0, y1 - y0)],
      )
    }
  }

  beam(look: Look, a: V, b: V, w: number, h = w): void {
    const axis = sub(b, a)
    const l = len(axis)
    if (l < 1e-5) return
    const z = mul(axis, 1 / l)
    const ref: V = Math.abs(z[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0]
    const x = norm(cross(ref, z))
    const y = cross(z, x)
    this.with({ frame: join(this.s.frame, { o: a, x, y, z }), plane: null }, () =>
      this.box(look, [-w / 2, -h / 2, 0], [w / 2, h / 2, l]),
    )
  }

  prism(look: Look, outline: [number, number][], depth: number): void {
    let area = 0
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length]
      area += p[0] * q[1] - q[0] * p[1]
    })
    const o = area < 0 ? [...outline].reverse() : outline
    const f = o.map(([x, y]): V => [x, y, depth])
    const k = o.map(([x, y]): V => [x, y, 0])
    this.poly(look, f)
    this.poly(look, [...k].reverse())
    o.forEach((_, i) => {
      const j = (i + 1) % o.length
      this.poly(look, [k[i], k[j], f[j], f[i]])
    })
  }
}
