import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three'

const BRASS = 0
const STEEL = 1
const BLUED = 2
const RUBY = 3
const SLOTTED = 4

type Spot = readonly [x: number, y: number]
type Point = readonly [x: number, y: number, z: number]
type Profile = readonly (readonly [radius: number, along: number])[]

interface Sheet {
  z: number
  half: number
  bevel: number
  part: number
}

const TURN = Math.PI * 2

class Former {
  private readonly at: number[] = []
  private readonly normal: number[] = []
  private readonly part: number[] = []
  private readonly place = new Matrix4()
  private readonly v = new Vector3()

  put(x = 0, y = 0, z = 0, turnX = 0, turnZ = 0): this {
    this.place.makeRotationZ(turnZ).multiply(new Matrix4().makeRotationX(turnX))
    this.place.setPosition(x, y, z)
    return this
  }

  private vertex(p: Point, n: Point, part: number): void {
    this.v.set(p[0], p[1], p[2]).applyMatrix4(this.place).toArray(this.at, this.at.length)
    this.v.set(n[0], n[1], n[2]).transformDirection(this.place).toArray(this.normal, this.normal.length)
    this.part.push(part)
  }

  face(a: Point, b: Point, c: Point, d: Point, na: Point, nb: Point, part: number): void {
    this.vertex(a, na, part)
    this.vertex(b, nb, part)
    this.vertex(c, nb, part)
    this.vertex(a, na, part)
    this.vertex(c, nb, part)
    this.vertex(d, na, part)
  }

  private rim(loop: readonly Spot[], outward: number, round: boolean, s: Sheet): Spot[] {
    const n = loop.length
    const side = (i: number): Spot => {
      const a = loop[i % n]
      const b = loop[(i + 1) % n]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [((b[1] - a[1]) / l) * outward, (-(b[0] - a[0]) / l) * outward]
    }
    const corner = (i: number): Spot => {
      const a = side(i + n - 1)
      const b = side(i)
      const k = 1 + Math.max(-0.5, a[0] * b[0] + a[1] * b[1])
      return [(a[0] + b[0]) / k, (a[1] + b[1]) / k]
    }
    const inset = loop.map((p, i): Spot => {
      const c = corner(i)
      return [p[0] - c[0] * s.bevel, p[1] - c[1] * s.bevel]
    })
    const wall = s.half - s.bevel
    const tilt = Math.SQRT1_2
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const [p, q, pi, qi] = [loop[i], loop[j], inset[i], inset[j]]
      const na = round ? corner(i) : side(i)
      const nb = round ? corner(j) : side(i)
      this.face(
        [p[0], p[1], s.z - wall],
        [q[0], q[1], s.z - wall],
        [q[0], q[1], s.z + wall],
        [p[0], p[1], s.z + wall],
        [na[0], na[1], 0],
        [nb[0], nb[1], 0],
        s.part,
      )
      for (const up of [-1, 1])
        this.face(
          [p[0], p[1], s.z + wall * up],
          [q[0], q[1], s.z + wall * up],
          [qi[0], qi[1], s.z + s.half * up],
          [pi[0], pi[1], s.z + s.half * up],
          [na[0] * tilt, na[1] * tilt, up * tilt],
          [nb[0] * tilt, nb[1] * tilt, up * tilt],
          s.part,
        )
    }
    return inset
  }

  band(outer: readonly Spot[], inner: readonly Spot[], round: boolean, s: Sheet): void {
    const o = this.rim(outer, 1, round, s)
    const q = this.rim(inner, -1, true, s)
    for (let i = 0; i < o.length; i++) {
      const j = (i + 1) % o.length
      for (const up of [-1, 1]) {
        const z = s.z + s.half * up
        const n: Point = [0, 0, up]
        this.face(
          [o[i][0], o[i][1], z],
          [o[j][0], o[j][1], z],
          [q[j][0], q[j][1], z],
          [q[i][0], q[i][1], z],
          n,
          n,
          s.part,
        )
      }
    }
  }

  slab(loop: readonly Spot[], s: Sheet): void {
    const o = this.rim(loop, 1, false, s)
    const mid: Spot = [o.reduce((a, p) => a + p[0], 0) / o.length, o.reduce((a, p) => a + p[1], 0) / o.length]
    for (let i = 0; i < o.length; i++) {
      const j = (i + 1) % o.length
      for (const up of [-1, 1]) {
        const z = s.z + s.half * up
        const n: Point = [0, 0, up]
        const c: Point = [mid[0], mid[1], z]
        this.face([o[i][0], o[i][1], z], [o[j][0], o[j][1], z], c, c, n, n, s.part)
      }
    }
  }

  turned(profile: Profile, sides: number, part: number): void {
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, z0] = profile[i]
      const [r1, z1] = profile[i + 1]
      const l = Math.hypot(r1 - r0, z1 - z0) || 1
      const nr = (z1 - z0) / l
      const nz = (r0 - r1) / l
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TURN
        const b = ((s + 1) / sides) * TURN
        const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
        this.face(
          [ca * r0, sa * r0, z0],
          [cb * r0, sb * r0, z0],
          [cb * r1, sb * r1, z1],
          [ca * r1, sa * r1, z1],
          [ca * nr, sa * nr, nz],
          [cb * nr, sb * nr, nz],
          part,
        )
      }
    }
  }

  coil(r0: number, r1: number, turns: number, thick: number, half: number, z: number, part: number): void {
    const n = Math.round(turns * 20)
    const at = (i: number): [number, number, number] => {
      const a = (i / n) * turns * TURN
      return [Math.cos(a), Math.sin(a), r0 + ((r1 - r0) * i) / n]
    }
    for (let i = 0; i < n; i++) {
      const [ca, sa, ra] = at(i)
      const [cb, sb, rb] = at(i + 1)
      for (const k of [-1, 1]) {
        const [a, b] = [ra + thick * k, rb + thick * k]
        this.face(
          [ca * a, sa * a, z - half],
          [cb * b, sb * b, z - half],
          [cb * b, sb * b, z + half],
          [ca * a, sa * a, z + half],
          [ca * k, sa * k, 0],
          [cb * k, sb * k, 0],
          part,
        )
        const e = z + half * k
        this.face(
          [ca * (ra - thick), sa * (ra - thick), e],
          [cb * (rb - thick), sb * (rb - thick), e],
          [cb * (rb + thick), sb * (rb + thick), e],
          [ca * (ra + thick), sa * (ra + thick), e],
          [0, 0, k],
          [0, 0, k],
          part,
        )
      }
    }
  }

  done(): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.at, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.normal, 3))
    g.setAttribute('part', new Float32BufferAttribute(this.part, 1))
    return g
  }
}

type Flank = readonly (readonly [turn: number, height: number])[]

const TOOTH: Flank = [
  [-0.31, 0],
  [-0.2, 0.66],
  [0, 1],
  [0.2, 0.66],
  [0.31, 0],
]

const LEAF: Flank = [
  [-0.3, 0],
  [-0.17, 1],
  [0.17, 1],
  [0.3, 0],
]

function teeth(radius: number, count: number, depth: number, flank: Flank): Spot[] {
  const out: Spot[] = []
  for (let i = 0; i < count; i++)
    for (const [turn, height] of flank) {
      const a = ((i + turn) / count) * TURN
      const r = radius - depth * (1 - height)
      out.push([Math.cos(a) * r, Math.sin(a) * r])
    }
  return out
}

function follow(loop: readonly Spot[], radius: number): Spot[] {
  return loop.map(([x, y]): Spot => {
    const l = Math.hypot(x, y)
    return [(x / l) * radius, (y / l) * radius]
  })
}

function spokes(f: Former, count: number, hub: number, rim: number, wide: number, s: Sheet): void {
  for (let i = 0; i < count; i++) {
    f.put(0, 0, 0, 0, (i / count) * TURN)
    const m = (hub + rim) / 2
    f.slab(
      [
        [hub, -wide],
        [m, -wide * 0.62],
        [rim, -wide * 0.95],
        [rim, wide * 0.95],
        [m, wide * 0.62],
        [hub, wide],
      ],
      s,
    )
  }
  f.put()
}

const collet = (r: number, z: number): Profile => [
  [r * 0.34, -z],
  [r * 0.86, -z],
  [r, -z * 0.72],
  [r, z * 0.72],
  [r * 0.86, z],
  [r * 0.34, z],
]

const arbor = (r: number, z: number): Profile => [
  [0, -z],
  [r * 0.3, -z],
  [r * 0.34, -z * 0.8],
  [r, -z * 0.74],
  [r, z * 0.74],
  [r * 0.34, z * 0.8],
  [r * 0.3, z],
  [0, z],
]

interface Wheel {
  teeth: number
  depth: number
  spokes: number
  rim: number
}

export function wheel(w: Wheel): BufferGeometry {
  const f = new Former().put()
  const outer = teeth(1, w.teeth, w.depth, TOOTH)
  const inner = 1 - w.depth - w.rim
  f.band(outer, follow(outer, inner), false, { z: 0, half: 0.062, bevel: 0.018, part: BRASS })
  spokes(f, w.spokes, 0.14, inner + 0.03, 0.062, { z: 0, half: 0.05, bevel: 0.016, part: BRASS })
  f.turned(collet(0.24, 0.1), 20, BRASS)
  f.turned(arbor(0.1, 0.42), 12, STEEL)
  const leaves = teeth(0.2, 8, 0.07, LEAF)
  f.band(leaves, follow(leaves, 0.05), false, { z: 0.24, half: 0.12, bevel: 0.012, part: STEEL })
  return f.done()
}

export function pinion(): BufferGeometry {
  const f = new Former().put()
  const leaves = teeth(1, 10, 0.34, LEAF)
  f.band(leaves, follow(leaves, 0.2), false, { z: 0, half: 0.62, bevel: 0.06, part: STEEL })
  f.turned(arbor(0.3, 1.9), 12, STEEL)
  f.turned(
    [
      [0.3, -1.1],
      [1.25, -1.1],
      [1.35, -1.02],
      [1.35, -0.86],
      [1.25, -0.78],
      [0.3, -0.78],
    ],
    20,
    BRASS,
  )
  return f.done()
}

export function balance(): BufferGeometry {
  const f = new Former().put()
  f.turned(
    [
      [0.84, -0.07],
      [0.97, -0.07],
      [1, -0.04],
      [1, 0.04],
      [0.97, 0.07],
      [0.84, 0.07],
      [0.82, 0.05],
      [0.82, -0.05],
      [0.84, -0.07],
    ],
    56,
    BRASS,
  )
  spokes(f, 3, 0.1, 0.85, 0.06, { z: 0, half: 0.042, bevel: 0.012, part: BRASS })
  f.turned(collet(0.17, 0.08), 16, BRASS)
  f.turned(arbor(0.06, 0.34), 10, STEEL)
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * TURN
    f.put(Math.cos(a), Math.sin(a), 0, -Math.PI / 2, a + Math.PI / 2)
    f.turned(
      [
        [0.045, 0],
        [0.045, -0.03],
        [0.07, -0.035],
        [0.07, -0.1],
        [0.055, -0.115],
        [0, -0.115],
      ],
      8,
      STEEL,
    )
  }
  f.put()
  f.coil(0.12, 0.62, 4.2, 0.008, 0.035, 0.16, BLUED)
  f.turned(
    [
      [0, 0.3],
      [0.05, 0.3],
      [0.075, 0.28],
      [0.075, 0.24],
      [0.03, 0.23],
    ],
    12,
    RUBY,
  )
  return f.done()
}

export function screw(): BufferGeometry {
  const f = new Former().put()
  f.turned(
    [
      [0, 0.72],
      [0.82, 0.68],
      [1, 0.52],
      [1, 0.04],
      [0.92, 0],
      [0.44, 0],
    ],
    18,
    SLOTTED,
  )
  const thread: [number, number][] = [[0.44, 0]]
  for (let i = 0; i < 7; i++) {
    const z = -0.3 - i * 0.24
    thread.push([0.36, z + 0.08], [0.46, z], [0.36, z - 0.08])
  }
  thread.push([0.3, -2], [0, -2.06])
  f.turned(thread, 12, STEEL)
  return f.done()
}

export function jewel(): BufferGeometry {
  const f = new Former().put()
  f.turned(
    [
      [0.16, -0.26],
      [0.8, -0.3],
      [0.95, -0.24],
      [1, -0.12],
      [1, 0.12],
      [0.95, 0.24],
      [0.8, 0.3],
      [0.5, 0.26],
      [0.3, 0.12],
      [0.16, 0.05],
      [0.16, -0.26],
    ],
    24,
    RUBY,
  )
  f.turned(
    [
      [1, -0.2],
      [1.28, -0.2],
      [1.34, -0.14],
      [1.34, 0.14],
      [1.28, 0.2],
      [1, 0.2],
    ],
    24,
    BRASS,
  )
  return f.done()
}

export function bezel(): BufferGeometry {
  const f = new Former().put()
  const coin = teeth(1, 48, 0.026, LEAF)
  f.band(coin, follow(coin, 0.93), false, { z: -0.03, half: 0.052, bevel: 0.008, part: BRASS })
  f.turned(
    [
      [0.94, 0.02],
      [0.955, 0.05],
      [0.95, 0.085],
      [0.925, 0.11],
      [0.885, 0.118],
      [0.845, 0.1],
      [0.815, 0.06],
      [0.805, 0.05],
      [0.805, -0.02],
      [0.84, -0.026],
      [0.84, -0.082],
      [0.94, -0.082],
    ],
    60,
    BRASS,
  )
  return f.done()
}

export function hand(): BufferGeometry {
  const f = new Former().put()
  const half: Spot[] = [
    [-0.24, 0.03],
    [-0.1, 0.045],
    [0.1, 0.03],
    [0.56, 0.02],
    [0.66, 0.075],
    [0.74, 0.085],
    [0.82, 0.04],
  ]
  const under = half.map(([x, y]): Spot => [x, -y])
  f.slab([...under, [1, 0], ...half.reverse()], { z: 0, half: 0.014, bevel: 0.006, part: BLUED })
  f.turned(collet(0.09, 0.03), 18, BLUED)
  return f.done()
}

export function bridge(): BufferGeometry {
  const f = new Former().put()
  const loop: Spot[] = []
  const lobe = (x: number, y: number, r: number, from: number, to: number): void => {
    for (let i = 0; i <= 10; i++) {
      const a = from + ((to - from) * i) / 10
      loop.push([x + Math.cos(a) * r, y + Math.sin(a) * r])
    }
  }
  lobe(0.72, 0, 0.3, -Math.PI * 0.58, Math.PI * 0.58)
  lobe(-0.62, 0, 0.4, Math.PI * 0.4, Math.PI * 1.6)
  f.slab(loop, { z: 0, half: 0.075, bevel: 0.03, part: BRASS })
  const head: Profile = [
    [0, 0.05],
    [0.1, 0.045],
    [0.125, 0.02],
    [0.125, -0.02],
  ]
  f.put(0.72, 0, 0.08)
  f.turned(
    [
      [0.05, 0.03],
      [0.11, 0.035],
      [0.14, 0.01],
      [0.14, -0.02],
    ],
    18,
    RUBY,
  )
  f.put(-0.74, 0.17, 0.08)
  f.turned(head, 14, SLOTTED)
  f.put(-0.74, -0.17, 0.08)
  f.turned(head, 14, SLOTTED)
  return f.done()
}

export function mainspring(steps: number): BufferGeometry {
  const at: number[] = []
  const face: number[] = []
  const index: number[] = []
  const sides: readonly (readonly [number, number, number, number, number, number])[] = [
    [1, -1, 1, 1, 1, 0],
    [-1, -1, -1, 1, -1, 0],
    [-1, 1, 1, 1, 0, 1],
    [-1, -1, 1, -1, 0, -1],
  ]
  for (const [t0, w0, t1, w1, nt, nw] of sides) {
    const base = at.length / 3
    for (let i = 0; i <= steps; i++) {
      at.push(i / steps, t0, w0, i / steps, t1, w1)
      face.push(nt, nw, 0, nt, nw, 0)
      if (i < steps) {
        const k = base + i * 2
        index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(at, 3))
  g.setAttribute('normal', new Float32BufferAttribute(face, 3))
  g.setIndex(index)
  return g
}
