import { BufferAttribute, BufferGeometry, Euler, Matrix4, Vector3 } from 'three'
import type { Vec3 } from '../../sim/level.ts'

export interface Finish {
  layer: number
  metres: number
  tint: Vec3
  grime: number
}

export type Point = [across: number, along: number]

const SHARP = Math.cos(0.6)

export class Forge {
  zone = -1
  private readonly at = new Matrix4()
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uv: number[] = []
  private readonly tint: number[] = []
  private readonly info: number[] = []
  private readonly idx: number[] = []
  private readonly p = new Vector3()
  private readonly n = new Vector3()

  get size(): number {
    return this.idx.length
  }

  within(offset: Vec3, yaw: number, work: () => void, tilt: Point = [0, 0]): void {
    const old = this.at.clone()
    this.at.multiply(
      new Matrix4().makeRotationFromEuler(new Euler(tilt[0], yaw, tilt[1], 'YXZ')).setPosition(...offset),
    )
    work()
    this.at.copy(old)
  }

  private vertex(f: Finish, p: Vec3, n: Vec3, u: number, v: number): number {
    const i = this.pos.length / 3
    this.p.set(p[0], p[1], p[2]).applyMatrix4(this.at)
    this.n.set(n[0], n[1], n[2]).transformDirection(this.at)
    this.pos.push(this.p.x, this.p.y, this.p.z)
    this.nor.push(this.n.x * 127, this.n.y * 127, this.n.z * 127, 0)
    this.uv.push(u / f.metres, v / f.metres)
    const [r, g, b] = f.tint
    this.tint.push(Math.min(255, r * 127.5), Math.min(255, g * 127.5), Math.min(255, b * 127.5), f.grime * 255)
    this.info.push(f.layer, this.zone + 1, 0, 0)
    return i
  }

  quad(f: Finish, corners: readonly Vec3[], normals: readonly Vec3[], uv: readonly Point[]): void {
    const [a, b, c] = corners
    const [m, n, o] = normals
    const [ex, ey, ez] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const [gx, gy, gz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const turned =
      (ey * gz - ez * gy) * (m[0] + n[0] + o[0]) +
        (ez * gx - ex * gz) * (m[1] + n[1] + o[1]) +
        (ex * gy - ey * gx) * (m[2] + n[2] + o[2]) <
      0
    const first = this.pos.length / 3
    for (let k = 0; k < corners.length; k++) this.vertex(f, corners[k], normals[k], uv[k][0], uv[k][1])
    for (let k = 1; k < corners.length - 1; k++)
      this.idx.push(first, first + (turned ? k + 1 : k), first + (turned ? k : k + 1))
  }

  grid(
    f: Finish,
    [nu, nv]: Point,
    at: (u: number, v: number) => Vec3,
    map: (p: Vec3, u: number, v: number) => Point,
  ): void {
    const row = nu + 1
    const pts: Vec3[] = []
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(at(i / nu, j / nv))
    const along = new Vector3()
    const across = new Vector3()
    const span = (to: Vector3, a: Vec3, b: Vec3): Vector3 => to.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const first = this.pos.length / 3
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const o = j * row
        span(along, pts[o + Math.max(0, i - 1)], pts[o + Math.min(nu, i + 1)])
        span(across, pts[Math.max(0, j - 1) * row + i], pts[Math.min(nv, j + 1) * row + i])
        along.cross(across).normalize()
        const p = pts[o + i]
        this.vertex(f, p, [along.x, along.y, along.z], ...map(p, i / nu, j / nv))
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const o = first + j * row + i
        this.idx.push(o, o + 1, o + row + 1, o, o + row + 1, o + row)
      }
  }

  lathe(f: Finish, axis: 'y' | 'z', profile: readonly Point[], sides = 48, turn = 0): void {
    const steps = profile.slice(1).map(([r, h], i): Vec3 => {
      const [r0, h0] = profile[i]
      const l = Math.hypot(r - r0, h - h0) || 1
      return [(h - h0) / l, -(r - r0) / l, l]
    })
    const blend = (a: Vec3, b: Vec3 | undefined): Point => {
      if (!b || a[0] * b[0] + a[1] * b[1] < SHARP) return [a[0], a[1]]
      const l = Math.hypot(a[0] + b[0], a[1] + b[1])
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]
    }
    const place = (r: number, h: number, a: number): Vec3 =>
      axis === 'y' ? [Math.sin(a) * r, h, Math.cos(a) * r] : [Math.sin(a) * r, Math.cos(a) * r, h]
    let run = 0
    steps.forEach((s, i) => {
      const [r0, h0] = profile[i]
      const [r1, h1] = profile[i + 1]
      const n0 = blend(s, steps[i - 1])
      const n1 = blend(s, steps[i + 1])
      const wide = Math.max(r0, r1)
      for (let k = 0; k < sides; k++) {
        const a = turn + (k / sides) * Math.PI * 2
        const b = turn + ((k + 1) / sides) * Math.PI * 2
        this.quad(
          f,
          [place(r0, h0, a), place(r0, h0, b), place(r1, h1, b), place(r1, h1, a)],
          [place(n0[0], n0[1], a), place(n0[0], n0[1], b), place(n1[0], n1[1], b), place(n1[0], n1[1], a)],
          [
            [a * wide, run],
            [b * wide, run],
            [b * wide, run + s[2]],
            [a * wide, run + s[2]],
          ],
        )
      }
      run += s[2]
    })
  }

  box(f: Finish, lo: Vec3, hi: Vec3, bevel = 0.01): void {
    const mid = lo.map((v, k) => (v + hi[k]) / 2)
    const half = lo.map((v, k) => (hi[k] - v) / 2)
    const e = Math.min(bevel, ...half.map((h) => h * 0.9))
    const at = (s: readonly number[], flat: number): Vec3 => [
      mid[0] + s[0] * (half[0] - (flat === 0 ? 0 : e)),
      mid[1] + s[1] * (half[1] - (flat === 1 ? 0 : e)),
      mid[2] + s[2] * (half[2] - (flat === 2 ? 0 : e)),
    ]
    const axis = (k: number, s: number): Vec3 => [k === 0 ? s : 0, k === 1 ? s : 0, k === 2 ? s : 0]
    const both = [-1, 1]
    for (let k = 0; k < 3; k++) {
      const u = (k + 1) % 3
      const v = (k + 2) % 3
      for (const s of both) {
        const ring = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([p, q]): Vec3 => {
          const c: Vec3 = [0, 0, 0]
          c[k] = s
          c[u] = p
          c[v] = q
          return at(c, k)
        })
        const map = ring.map((p): Point => (k === 1 ? [p[0], p[2]] : [k === 0 ? p[2] : p[0], p[1]]))
        this.quad(
          f,
          ring,
          ring.map(() => axis(k, s)),
          map,
        )
      }
      for (const s of both)
        for (const t of both) {
          const edge = (w: number, flat: number): Vec3 => {
            const c: Vec3 = [0, 0, 0]
            c[k] = w
            c[u] = s
            c[v] = t
            return at(c, flat)
          }
          const ring = [edge(-1, u), edge(1, u), edge(1, v), edge(-1, v)]
          const nu = axis(u, s)
          const nv = axis(v, t)
          const map = ring.map((p): Point => [p[0] + p[2], p[1]])
          this.quad(f, ring, [nu, nu, nv, nv], map)
        }
    }
    for (const x of both)
      for (const y of both)
        for (const z of both) {
          const c: Vec3 = [x, y, z]
          const ring = [at(c, 0), at(c, 1), at(c, 2)]
          this.quad(
            f,
            ring,
            [axis(0, x), axis(1, y), axis(2, z)],
            [
              [ring[0][0], ring[0][1]],
              [ring[1][0], ring[1][1]],
              [ring[2][0], ring[2][1]],
            ],
          )
        }
  }

  tube(f: Finish, path: readonly Vec3[], radius: number, sides = 10): void {
    const dir = new Vector3()
    const side = new Vector3()
    const up = new Vector3()
    let run = 0
    path.slice(1).forEach((b, i) => {
      const a = path[i]
      dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      const l = dir.length()
      dir.normalize()
      side.set(0, 1, 0)
      if (Math.abs(dir.y) > 0.9) side.set(1, 0, 0)
      side.cross(dir).normalize()
      up.crossVectors(dir, side)
      const around = (t: number): Vec3 => [
        side.x * Math.cos(t) + up.x * Math.sin(t),
        side.y * Math.cos(t) + up.y * Math.sin(t),
        side.z * Math.cos(t) + up.z * Math.sin(t),
      ]
      const on = (p: Vec3, n: Vec3): Vec3 => [p[0] + n[0] * radius, p[1] + n[1] * radius, p[2] + n[2] * radius]
      for (let k = 0; k < sides; k++) {
        const t0 = (k / sides) * Math.PI * 2
        const t1 = ((k + 1) / sides) * Math.PI * 2
        const n0 = around(t0)
        const n1 = around(t1)
        this.quad(
          f,
          [on(a, n0), on(a, n1), on(b, n1), on(b, n0)],
          [n0, n1, n1, n0],
          [
            [t0 * radius, run],
            [t1 * radius, run],
            [t1 * radius, run + l],
            [t0 * radius, run + l],
          ],
        )
      }
      run += l
    })
  }

  build(): BufferGeometry {
    const n = this.pos.length / 3
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Int8Array(this.nor), 4, true))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    g.setAttribute('aTint', new BufferAttribute(new Uint8Array(this.tint), 4, true))
    g.setAttribute('aInfo', new BufferAttribute(new Uint8Array(this.info), 4))
    g.setAttribute('aLm', new BufferAttribute(new Uint16Array(n * 2), 2, true))
    g.setIndex(new BufferAttribute(new Uint32Array(this.idx), 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
