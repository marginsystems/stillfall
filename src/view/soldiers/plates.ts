import { CatmullRomCurve3, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { lerp, smooth } from './ease.ts'
import { turn, vertex } from './solids.ts'
import type { Ring, Solid } from './solids.ts'

interface Frame {
  at: Vector3
  axis: Vector3
  front: Vector3
}

export interface Hull extends Frame {
  side: Vector3
  reach(angle: number, along: number): number
}

export interface Plate {
  arc: readonly [number, number]
  run: readonly [number, number]
  lift: number
  thick: number
  part: number
  seed: number
  bow?: number
  flare?: number
  scoop?: number
  round?: number
  rivets?: number
  stud?: number
  light?: boolean
}

const AROUND = 72
const STEP = 0.012

export const hullFrom = (f: Frame, reach: Hull['reach']): Hull => ({
  ...f,
  side: new Vector3().crossVectors(f.axis, f.front),
  reach,
})

export function wrapHull(g: BufferGeometry, bones: readonly number[], f: Frame, run: readonly [number, number]): Hull {
  const rows = Math.ceil((run[1] - run[0]) / STEP) + 1
  let r = new Float32Array(AROUND * rows)
  const side = new Vector3().crossVectors(f.axis, f.front)
  const pos = g.getAttribute('position')
  const joint = g.getAttribute('skinIndex')
  const weight = g.getAttribute('skinWeight')
  const index = g.getIndex()
  const count = index ? index.count : pos.count
  const main = (i: number): number => {
    const w = [weight.getX(i), weight.getY(i), weight.getZ(i), weight.getW(i)]
    const j = [joint.getX(i), joint.getY(i), joint.getZ(i), joint.getW(i)]
    return j[w.indexOf(Math.max(...w))]
  }
  const tri = [new Vector3(), new Vector3(), new Vector3()]
  const at = new Vector3()
  for (let i = 0; i < count; i += 3) {
    const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k))
    if (!ids.every((k) => bones.includes(main(k)))) continue
    ids.forEach((k, n) => tri[n].fromBufferAttribute(pos, k).sub(f.at))
    const n = Math.ceil(
      Math.max(tri[0].distanceTo(tri[1]), tri[1].distanceTo(tri[2]), tri[2].distanceTo(tri[0])) / 0.01,
    )
    for (let a = 0; a <= n; a++)
      for (let b = 0; a + b <= n; b++) {
        at.copy(tri[0])
          .multiplyScalar(a / n)
          .addScaledVector(tri[1], b / n)
          .addScaledVector(tri[2], (n - a - b) / n)
        const row = Math.round((at.dot(f.axis) - run[0]) / STEP)
        if (row < 0 || row >= rows) continue
        const x = at.dot(f.front)
        const y = at.dot(side)
        const turnAt = Math.round((Math.atan2(y, x) / (Math.PI * 2) + 1) * AROUND) % AROUND
        const k = row * AROUND + turnAt
        r[k] = Math.max(r[k], Math.hypot(x, y))
      }
  }
  const near = (k: number, dx: number, dy: number): number => {
    const row = Math.floor(k / AROUND) + dy
    if (row < 0 || row >= rows) return 0
    return r[row * AROUND + (((((k % AROUND) + dx) % AROUND) + AROUND) % AROUND)]
  }
  r = r.map((v, k) => Math.max(v, near(k, 1, 0), near(k, -1, 0), near(k, 0, 1), near(k, 0, -1)))
  for (let pass = 0; pass < 24; pass++)
    r = r.map((v, k) => {
      const own = [near(k, 1, 0), near(k, -1, 0), near(k, 0, 1), near(k, 0, -1)].filter((n) => n > 0)
      if (!own.length) return v
      const mean = own.reduce((a, b) => a + b, 0) / own.length
      return v > 0 ? (pass < 14 ? v : lerp(v, mean, 0.5)) : mean
    })
  const reach = (angle: number, along: number): number => {
    const u = ((((angle / (Math.PI * 2)) * AROUND) % AROUND) + AROUND) % AROUND
    const v = MathUtils.clamp((along - run[0]) / STEP, 0, rows - 1.001)
    const i = Math.floor(u)
    const j = Math.floor(v)
    const q = (a: number, b: number): number => r[b * AROUND + (a % AROUND)]
    return lerp(lerp(q(i, j), q(i + 1, j), u - i), lerp(q(i, j + 1), q(i + 1, j + 1), u - i), v - j)
  }
  return { ...f, side, reach }
}

const STUD: readonly Ring[] = [
  [1, -0.1, 0.3],
  [0.9, 0.4, 0.8],
  [0.5, 0.66, 1],
  [0, 0.74, 0.8],
]
const PLAIN: readonly Ring[] = [
  [1, 0, 0.5],
  [0.62, 0.6, 1],
  [0, 0.74, 0.8],
]
const UP = new Vector3(0, 0, 1)
const FACE = new Quaternion()

export function facing(at: Vector3, way: Vector3, size = 1): Matrix4 {
  return new Matrix4().compose(at, FACE.setFromUnitVectors(UP, way), new Vector3(size, size, size))
}

export function stud(s: Solid, at: Vector3, way: Vector3, size: number, part: number, light = false): void {
  turn(s, light ? PLAIN : STUD, { part, around: light ? 6 : 9 }, facing(at, way, size))
}

type Spot = (u: number, v: number, h: number) => Vector3

function steps(half: number, pitch: number, chamfer: number): number[] {
  const rim = Math.max(0.5, 1 - 0.01 / half)
  const lip = 1 - chamfer / half
  const n = Math.max(1, Math.round((half * 2 * rim) / pitch))
  return [-lip, ...Array.from({ length: n + 1 }, (_, i) => -rim + (2 * rim * i) / n), lip]
}

export function plate(s: Solid, hull: Hull, p: Plate): void {
  const from = MathUtils.degToRad(p.arc[0])
  const to = MathUtils.degToRad(p.arc[1])
  const [low, high] = p.run
  const mean = (from + to) / 2
  const wide = ((to - from) / 2) * (hull.reach(mean, (low + high) / 2) + p.lift)
  const tall = (high - low) / 2
  const closed = to - from > 6.2
  const chamfer = Math.min(0.0035, p.thick * 0.5)
  const spot: Spot = (u, v, h) => {
    const trim = closed ? 1 : 1 - (p.round ?? 0.1) * smooth(0.5, 1, Math.abs(v)) ** 2
    const angle = mean + ((to - from) / 2) * u * trim
    const along = lerp(low, high - (p.scoop ?? 0) * (1 - u * u) ** 2, (v + 1) / 2)
    const r =
      hull.reach(angle, along) +
      p.lift +
      (p.bow ?? 0) * (1 - v * v) * (closed ? 1 : 1 - u ** 4) +
      (p.flare ?? 0) * smooth(0, 1, -v) +
      h
    return hull.at
      .clone()
      .addScaledVector(hull.axis, along)
      .addScaledVector(hull.front, Math.cos(angle) * r)
      .addScaledVector(hull.side, Math.sin(angle) * r)
  }
  const normal = (u: number, v: number): Vector3 => {
    const e = 0.02
    const dx = spot(Math.min(1, u + e), v, 0).sub(spot(Math.max(-1, u - e), v, 0))
    const dy = spot(u, Math.min(1, v + e), 0).sub(spot(u, Math.max(-1, v - e), 0))
    return dx.cross(dy).normalize()
  }
  const us = steps(wide, p.light ? 0.046 : 0.026, closed ? 0 : chamfer)
  const vs = steps(tall, p.light ? 0.07 : 0.036, chamfer)
  const nu = us.length
  const first = s.at.length / 3
  vs.forEach((v, j) => {
    us.forEach((u, i) => {
      const rim = j === 0 || j === vs.length - 1 || (!closed && (i === 0 || i === nu - 1))
      vertex(s, spot(u, v, p.thick), normal(u, v), [p.part, rim ? 0.9 : 0, p.seed, v])
    })
  })
  for (let j = 0; j + 1 < vs.length; j++)
    for (let i = 0; i + 1 < nu; i++) {
      const k = first + j * nu + i
      s.index.push(k, k + 1, k + nu, k + 1, k + nu + 1, k + nu)
    }
  const loop: [number, number][] = []
  const ends = (list: number[]): number[] => list.map((x, i) => (i === 0 ? -1 : i === list.length - 1 ? 1 : x))
  const ue = ends(us)
  const ve = ends(vs)
  for (const u of ue) loop.push([u, -1])
  for (const v of ve.slice(1)) loop.push([1, v])
  for (const u of [...ue].reverse().slice(1)) loop.push([u, 1])
  for (const v of [...ve].reverse().slice(1)) loop.push([-1, v])
  const lipU = us[nu - 1]
  const lipV = vs[vs.length - 1]
  const rails = [
    { inset: 1, h: p.thick, edge: 0.9 },
    { inset: 0, h: p.thick - chamfer, edge: 1 },
    { inset: 0, h: -p.lift - 0.004, edge: 0.2 },
  ].map(({ inset, h, edge }) => ({
    edge,
    at: loop.map(([u, v]) => spot(inset ? u * lipU : u, inset ? v * lipV : v, h)),
  }))
  for (let k = 0; k < 2; k++) {
    const [a, b] = [rails[k], rails[k + 1]]
    const start = s.at.length / 3
    loop.forEach(([u, v], i) => {
      const n = loop.length - 1
      const tangent = rails[1].at[(i + 1) % n].clone().sub(rails[1].at[(i + n - 1) % n])
      const up = normal(u, v)
      const out = tangent.cross(up).normalize()
      const dir = k ? out : out.add(up).normalize()
      vertex(s, a.at[i], dir, [p.part, a.edge, p.seed, v])
      vertex(s, b.at[i], dir, [p.part, b.edge, p.seed, v])
    })
    for (let i = 0; i + 1 < loop.length; i++) {
      const q = start + i * 2
      s.index.push(q, q + 1, q + 2, q + 2, q + 1, q + 3)
    }
  }
  if (!p.rivets) return
  const size = p.stud ?? 0.0058
  const du = 1 - 0.013 / wide
  const dv = 1 - 0.013 / tall
  const row = (half: number): number => Math.max(1, Math.round((2 * (half - 0.013)) / (p.rivets ?? 1)))
  const put = (u: number, v: number): void =>
    stud(s, spot(u, v, p.thick), normal(u, v), size, p.part === 1 ? 1 : 4, p.light)
  const across = row(wide)
  const upward = row(tall)
  for (let i = 0; i <= across; i++) {
    if (closed && i === across) break
    const u = closed ? -1 + (2 * i) / across : -du + (2 * du * i) / across
    put(u, -dv)
    if (tall > 0.018) put(u, dv)
  }
  if (!closed) for (let j = 1; j < upward; j++) for (const u of [-du, du]) put(u, -dv + (2 * dv * j) / upward)
}

interface Pipe {
  radius: number
  part: number
  ribs?: number
  sides?: number
}

export function pipe(s: Solid, path: readonly Vector3[], { radius, part, ribs = 0, sides = 12 }: Pipe): void {
  const curve = new CatmullRomCurve3([...path])
  const n = ribs ? ribs * 4 : 24
  const frames = curve.computeFrenetFrames(n)
  const first = s.at.length / 3
  for (let i = 0; i <= n; i++) {
    const at = curve.getPointAt(i / n)
    const wave = ribs ? Math.cos((i / n) * ribs * Math.PI * 2) : 0
    const slope = ribs ? Math.sin((i / n) * ribs * Math.PI * 2) * 0.8 : 0
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2
      const out = frames.normals[i]
        .clone()
        .multiplyScalar(Math.cos(a))
        .addScaledVector(frames.binormals[i], Math.sin(a))
      const way = out.clone().addScaledVector(frames.tangents[i], slope).normalize()
      vertex(s, at.clone().addScaledVector(out, radius * (1 + 0.13 * wave)), way, [part, 0.5 + 0.5 * wave, 0, i / n])
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < sides; k++) {
      const q = first + i * (sides + 1) + k
      s.index.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1)
    }
}
