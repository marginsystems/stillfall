import { add, clamp, Dice, mix, mul, smooth, sub } from './math.ts'
import type { V } from './math.ts'
import type { Look } from './looks.ts'
import type { Geo } from './mesh.ts'
import { bed } from './vehicle-bed.ts'
import { chassis } from './vehicle-gear.ts'
import {
  AXLES,
  CAB,
  close,
  curve,
  cushion,
  disc,
  dyed,
  fillet,
  flat,
  lerp,
  look,
  NOSE,
  pipe,
  rig,
  rod,
  sheet,
  SIDES,
  skin,
  slab,
  spin,
  steps,
  sweep,
  turned,
  TYRE,
} from './vehicle-kit.ts'
import type { P, Rig, Tone } from './vehicle-kit.ts'

type Map3 = (a: number, b: number, d: number) => V

const sheen: Tone = (p) => {
  const k = smooth(CAB.belt, CAB.roof, p[1])
  return mix([0.8, 0.8, 0.8], [2.2, 2.4, 2.7], k * k)
}

function pane(r: Rig, map: Map3, outer: P[], inner: P[], out: V, depth = 0.045): void {
  const { g } = r
  const o = close(fillet(outer, 0.004, 3))
  const i = close(fillet(inner, 0.08, 3))
  const c: P = [inner.reduce((s, p) => s + p[0], 0) / 4, inner.reduce((s, p) => s + p[1], 0) / 4]
  const grow = (list: P[], d: number): P[] =>
    list.map(([a, b]) => {
      const l = Math.hypot(a - c[0], b - c[1])
      return [a + ((a - c[0]) / l) * d, b + ((b - c[1]) / l) * d]
    })
  const ring = (list: P[], d: number): V[] => list.map(([a, b]) => map(a, b, d))
  const mid = (t: number): P[] => o.map((p, k) => [lerp(p[0], i[k][0], t), lerp(p[1], i[k][1], t)])
  skin(g, r.paint, [ring(o, 0), ring(mid(0.6), 0.008), ring(i, -0.004)], {
    out,
    loop: true,
    tone: r.wear,
  })
  const centre = map(c[0], c[1], -depth)
  const inward = (p: V): V => add(sub(centre, p), mul(out, 0.15))
  skin(g, r.rubber, [ring(grow(i, 0.012), 0.004), ring(grow(i, -0.012), -0.004), ring(grow(i, -0.02), -depth)], {
    out: inward,
    loop: true,
  })
  const gl = grow(i, -0.015)
  g.with({ grime: 0 }, () =>
    skin(
      g,
      r.glass,
      [
        ring(gl, -depth),
        ring(
          gl.map((): P => c),
          -depth,
        ),
      ],
      {
        out,
        loop: true,
        tone: sheen,
        grain: 0.05,
      },
    ),
  )
}

const hoodLen = CAB.front + 0.04 - NOSE
const hoodW = (t: number): number => lerp(0.55, 0.7, Math.pow(t, 0.8))
const hoodTop = (t: number): number => lerp(1.66, 1.86, 1 - (1 - t) * (1 - t))
const HOOD_LOW = 1.0

function hoodHalf(t: number): P[] {
  const w = hoodW(t)
  const top = hoodTop(t)
  const rad = 0.2
  const crown = 0.05
  const pts: P[] = [
    [w * 0.94, HOOD_LOW],
    [w * 0.985, lerp(HOOD_LOW, top, 0.3)],
    [w, lerp(HOOD_LOW, top, 0.55)],
  ]
  for (const k of steps(5)) {
    const a = (k * Math.PI) / 2
    pts.push([w - rad + Math.cos(a) * rad, top - crown - rad + Math.sin(a) * rad])
  }
  for (const k of [0.66, 0.33, 0]) pts.push([(w - rad) * k, top - crown * k * k])
  return pts
}

const hoodZ = (t: number): number => NOSE + t * hoodLen

function hood(r: Rig): void {
  const { g } = r
  const full = (t: number): P[] => {
    const h = hoodHalf(t)
    return [
      ...h,
      ...h
        .slice(0, -1)
        .reverse()
        .map(([x, y]): P => [-x, y]),
    ]
  }
  const cy = 1.36
  const shrink = (pts: P[], k: number, z: number, drop = 0): V[] =>
    pts.map(([x, y]) => [x * k, cy + (y - cy) * lerp(1, k, 0.8) - drop, z])
  const nose = full(0)
  const rows: V[][] = [
    shrink(nose, 0.86, NOSE - 0.07, 0.01),
    shrink(nose, 0.93, NOSE - 0.055, 0.006),
    shrink(nose, 0.975, NOSE - 0.03, 0.002),
    ...steps(6).map((t) => full(t).map(([x, y]): V => [x, y, hoodZ(t)])),
  ]
  const out = (p: V): V => [p[0], p[1] - 1.2, p[2] < NOSE ? -0.6 : 0]
  skin(g, r.paint, rows, { out, tone: r.wear })

  const face = rows[0]
  const gz = NOSE - 0.07
  const gw = 0.36
  const g0 = 1.1
  const g1 = 1.52
  const hole: P[] = fillet(
    [
      [gw, g0],
      [gw * 1.04, g1],
      [-gw * 1.04, g1],
      [-gw, g0],
    ],
    0.09,
    4,
  )
  const hc: P = [0, (g0 + g1) / 2]
  const loop = close(face)
  const outerRing = close(
    face.flatMap((p, k) =>
      steps(3)
        .slice(1)
        .map((t) => mix(p, loop[k + 1], t)),
    ),
  )
  const project = (p: V): V => {
    const dx = p[0] - hc[0]
    const dy = p[1] - hc[1]
    const ex = Math.abs(dx) / (gw * 1.04)
    const ey = Math.abs(dy) / (((g1 - g0) / 2) * 1.03)
    const m = Math.pow(Math.pow(ex, 6) + Math.pow(ey, 6), 1 / 6)
    return [hc[0] + dx / m, hc[1] + dy / m, gz - 0.012]
  }
  const innerRing = outerRing.map(project)
  skin(g, r.paint, [outerRing, innerRing], {
    out: [0, 0, -1],
    loop: true,
    tone: r.wear,
  })
  const hz = (list: P[], z: number, k = 1): V[] => close(list).map(([x, y]) => [x * k, hc[1] + (y - hc[1]) * k, z])
  skin(
    g,
    r.trim,
    [hz(hole, gz - 0.004, 1.1), hz(hole, gz - 0.03, 1.05), hz(hole, gz - 0.025, 0.98), hz(hole, gz + 0.08, 0.96)],
    {
      out: (p) => [(hc[0] - p[0]) * 0.5, (hc[1] - p[1]) * 0.5, -0.3],
      loop: true,
      tone: r.wear,
    },
  )
  flat(g, look('paint', [0.02, 0.02, 0.02]), hz(hole, gz + 0.07, 1.02).slice(1), [0, 0, -1])
  for (let k = -6; k <= 6; k++) {
    const x = k * 0.052
    const cut = Math.abs(k) === 6 ? 0.03 : 0
    g.box(dyed(r.paint, 0.85), [x - 0.011, g0 + cut, gz - 0.012], [x + 0.011, g1 - cut, gz + 0.04], ['pz', 'py', 'ny'])
  }
  for (const y of [g0 + 0.13, g1 - 0.13]) g.box(r.iron, [-gw, y - 0.012, gz + 0.01], [gw, y + 0.012, gz + 0.04], ['pz'])
  g.box(r.iron, [-0.48, HOOD_LOW - 0.06, NOSE + 0.04], [0.48, 1.5, CAB.front], ['py'])
  flat(
    g,
    r.iron,
    [
      [-0.5, HOOD_LOW, NOSE - 0.05],
      [0.5, HOOD_LOW, NOSE - 0.05],
      [0.66, HOOD_LOW, CAB.front],
      [-0.66, HOOD_LOW, CAB.front],
    ],
    [0, -1, 0],
  )

  pipe(
    g,
    r.trim,
    steps(8).map((t): V => [0, hoodTop(t) + 0.004, hoodZ(t)]),
    0.012,
    5,
    { tone: r.wear },
  )
  cushion(g, r.bright, [0, 1.585, gz - 0.005], [0.16, 0.035, 0.03], 0.012, 0)

  for (const s of SIDES) {
    const sideX = (t: number, y: number): number => {
      const h = hoodHalf(t)
      for (let k = 0; k < h.length - 1; k++)
        if (y <= h[k + 1][1]) return lerp(h[k][0], h[k + 1][0], clamp((y - h[k][1]) / (h[k + 1][1] - h[k][1])))
      return h[h.length - 1][0]
    }
    const on = (t: number, y: number, d: number): V => [s * (sideX(t, y) + d), y, hoodZ(t)]
    skin(
      g,
      r.iron,
      [steps(8).map((t) => on(t, hoodTop(t) - 0.25, 0.004)), steps(8).map((t) => on(t, hoodTop(t) - 0.238, 0.004))],
      {
        out: [s, 0, 0],
      },
    )
    for (let k = 0; k < 7; k++) {
      const t = 0.42 + k * 0.06
      const y0 = 1.44
      const y1 = hoodTop(t) - 0.27
      flat(
        g,
        r.iron,
        [on(t, y0, 0.006), on(t + 0.022, y0, 0.006), on(t + 0.022, y1, 0.006), on(t, y1, 0.006)],
        [s, 0, 0],
      )
      skin(
        g,
        r.trim,
        [
          [on(t + 0.022, y0, 0.018), on(t + 0.04, y0, 0.002)],
          [on(t + 0.022, y1, 0.018), on(t + 0.04, y1, 0.002)],
        ],
        {
          out: [s, 0, -0.5],
        },
      )
    }
    for (const t of [0.25, 0.9]) {
      const p = on(t, 1.47, 0.01)
      g.block(r.iron, p, [0.025, 0.1, 0.035])
    }
  }
}

function fender(r: Rig, s: number): void {
  const { g } = r
  const az = AXLES[0]
  const ay = TYRE - 0.025
  const ar = 0.68
  const z0 = -3.5
  const z1 = CAB.front + 0.36
  const low = (z: number): number => {
    const d = z - az
    const arc = Math.abs(d) < ar ? ay + Math.sqrt(ar * ar - d * d) : 0
    if (d < 0) return Math.max(arc, lerp(0.96, 0.8, smooth(-0.7, -0.55, d)))
    return Math.max(arc, 0.74)
  }
  const high = (z: number): number => {
    const t = (z - z0) / (z1 - z0)
    const base = 1.31 + 0.1 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62)
    return lerp(base, 1.12, smooth(0.74, 1, t))
  }
  const zs = [
    ...steps(5, z0, az - 0.55).slice(0, -1),
    ...steps(13, az - 0.55, az + 0.5).slice(0, -1),
    ...steps(6, az + 0.5, z1),
  ]
  const section = (z: number): V[] => {
    const t = (z - z0) / (z1 - z0)
    const nose = Math.sqrt(smooth(0, 0.16, t))
    const tail = smooth(0.8, 1, t)
    const xo = lerp(1.12, 1.25, nose) - tail * 0.05
    const xi = 0.5
    const lo = low(z)
    const hi = Math.max(high(z), lo + 0.12)
    const rr = Math.min(0.13, (hi - lo) * 0.6)
    const pts: P[] = [
      [xi, hi - 0.07],
      [0.72, hi - 0.02],
      [0.92, hi + 0.01],
    ]
    for (const k of steps(4)) {
      const a = (k * Math.PI) / 2
      pts.push([xo - rr + Math.sin(a) * rr, hi - rr + Math.cos(a) * rr])
    }
    pts.push([xo + 0.005, lerp(hi - rr, lo, 0.5)], [xo + 0.012, lo + 0.02], [xo, lo - 0.005])
    return pts.map(([x, y]) => [s * x, y, z])
  }
  const rows = zs.map(section)
  skin(g, r.paint, rows, { out: (p) => [p[0] - s * 0.85, p[1] - 0.9, 0], tone: r.wear })
  const under = zs.map((z, k): V[] => {
    const e = rows[k][rows[k].length - 1]
    return [e, [s * 1.2, e[1] + 0.03, z], [s * 0.72, e[1] + 0.05, z], [s * 0.62, Math.min(e[1], 0.95), z]]
  })
  skin(g, dyed(r.paint, 0.35), under, { out: (p) => [s * 0.3, p[1] - ay - 2 * (p[1] - ay), (az - p[2]) * 0.8] })
  const cap = (row: V[], dir: number, bulge: number): void => {
    const c: V = [s * 0.9, (row[2][1] + row[row.length - 1][1]) / 2, row[0][2]]
    const ring = close([...row, [s * 0.5, row[row.length - 1][1], c[2]] as V])
    skin(
      g,
      r.paint,
      [
        ring,
        ring.map((p) => add(mix(p, c, 0.1), [0, 0, dir * bulge * 0.7])),
        ring.map((p) => add(mix(p, c, 0.3), [0, 0, dir * bulge])),
        ring.map(() => add(c, [0, 0, dir * bulge * 1.2])),
      ],
      {
        out: [0, 0, dir],
        loop: true,
        tone: r.wear,
      },
    )
  }
  cap(rows[0], -1, 0.05)
  cap(rows[rows.length - 1], 1, 0.01)

  const lamp: V = [s * 0.88, 1.145, z0 - 0.03]
  const fwd: V = [0, 0, -1]
  turned(
    g,
    r.paint,
    lamp,
    fwd,
    [
      [
        [0.155, -0.06],
        [0.15, 0.01],
        [0.132, 0.05],
      ],
    ],
    16,
    { tone: r.wear },
  )
  turned(
    g,
    r.bright,
    lamp,
    fwd,
    [
      [
        [0.13, 0.05],
        [0.128, 0.07],
        [0.112, 0.078],
        [0.1, 0.062],
      ],
    ],
    16,
  )
  g.with({ grime: 0 }, () =>
    spin(
      g,
      look('paint', [0.95, 0.97, 1.0], 'glass'),
      lamp,
      fwd,
      [
        [0.1, 0.062],
        [0.07, 0.078],
        [0.035, 0.086],
        [0, 0.088],
      ],
      16,
      { grain: 0, tone: (p) => mul([1, 1, 1], 0.55 + 0.6 * smooth(-0.1, 0.1, p[1] - lamp[1])) },
    ),
  )
  spin(
    g,
    r.iron,
    lamp,
    fwd,
    [
      [0.104, 0.06],
      [0.1, 0.066],
    ],
    16,
  )
  const ind: V = [s * 1.02, high(-3.22) + 0.02, -3.22]
  spin(
    g,
    r.trim,
    ind,
    fwd,
    [
      [0, -0.1],
      [0.04, -0.06],
      [0.055, 0.02],
      [0.05, 0.04],
    ],
    10,
  )
  spin(
    g,
    look('paint', [1.5, 0.6, 0.08], 'glass'),
    ind,
    fwd,
    [
      [0.05, 0.04],
      [0.035, 0.06],
      [0, 0.066],
    ],
    10,
    { grain: 0 },
  )
  rod(g, r.iron, [s * 1.12, high(-3.3) - 0.02, -3.3], [s * 1.14, high(-3.3) + 0.32, -3.32], 0.007, 4)
  spin(
    g,
    r.bright,
    [s * 1.14, high(-3.3) + 0.32, -3.32],
    [0, 1, 0],
    [
      [0, -0.02],
      [0.02, 0],
      [0, 0.02],
    ],
    6,
  )

  const sz0 = z1 - 0.02
  const sz1 = CAB.back - 0.12
  slab(g, r.iron, [s * 0.92, 0.72, sz0], [s * 1.22, 0.76, sz1], 0.01)
  slab(g, r.iron, [s * 1.0, 0.46, sz0 + 0.12], [s * 1.24, 0.495, sz1 - 0.08], 0.01)
  for (let k = 0; k < 5; k++) {
    const z = lerp(sz0 + 0.18, sz1 - 0.14, k / 4)
    slab(g, dyed(r.bright, 0.4), [s * 1.03, 0.495, z - 0.012], [s * 1.21, 0.503, z + 0.012])
    slab(g, dyed(r.bright, 0.4), [s * 1.08, 0.76, z - 0.012], [s * 1.2, 0.768, z + 0.012])
  }
  for (const z of [sz0 + 0.16, sz1 - 0.12]) {
    g.beam(r.iron, [s * 1.02, 1.04, z], [s * 1.04, 0.47, z], 0.04, 0.05)
    g.beam(r.iron, [s * 1.04, 0.44, z], [s * 1.22, 0.45, z], 0.03)
    g.beam(r.iron, [s * 0.5, 0.9, z], [s * 1.1, 0.72, z], 0.04)
  }
}

function bumper(r: Rig): void {
  const { g } = r
  const y = 0.84
  const z = -3.6
  const path = curve(
    [
      [-1.22, y, z + 0.2],
      [-1.16, y, z + 0.06],
      [-0.95, y, z],
      [0, y, z - 0.01],
      [0.95, y, z],
      [1.16, y, z + 0.06],
      [1.22, y, z + 0.2],
    ],
    3,
  )
  const prof: P[] = [
    [-0.06, -0.11],
    [0.04, -0.11],
    [0.065, -0.085],
    [0.07, 0],
    [0.065, 0.085],
    [0.04, 0.11],
    [-0.06, 0.11],
  ]
  const paint = dyed(r.paint, [0.42, 0.4, 0.38])
  sweep(g, paint, path, prof, [0, 1, 0], { tone: (p, n) => mul(r.wear(p, n), 0.8) })
  for (const s of SIDES) {
    slab(g, r.iron, [s * 0.42, 0.8, z + 0.03], [s * 0.5, 0.95, -3.4])
    const x = s * 0.46
    slab(g, r.iron, [x - 0.05, y - 0.06, z - 0.1], [x + 0.05, y + 0.06, z - 0.05], 0.01)
    pipe(
      g,
      r.rust,
      curve(
        [
          [x, y + 0.03, z - 0.08],
          [x, y + 0.0, z - 0.15],
          [x, y - 0.07, z - 0.16],
          [x, y - 0.1, z - 0.1],
        ],
        3,
      ),
      (t) => 0.026 - t * 0.01,
      6,
    )
    pipe(
      g,
      r.rust,
      curve(
        [
          [x - 0.04, y + 0.02, z - 0.09],
          [x - 0.045, y - 0.06, z - 0.13],
          [x, y - 0.1, z - 0.14],
          [x + 0.045, y - 0.06, z - 0.13],
          [x + 0.04, y + 0.02, z - 0.09],
        ],
        2,
      ),
      0.016,
      5,
    )
    for (const o of [0.2, 0.75]) disc(g, r.iron, [s * o, y, z - 0.082], [0, 0, -1], 0.016, 6)
  }
  g.box(look('paint', [0.05, 0.05, 0.05]), [-0.2, y - 0.07, z - 0.09], [0.2, y + 0.07, z - 0.07])
  const ink = dyed(r.bright, 0.75)
  const bar = (x0: number, y0: number, x1: number, y1: number): void =>
    flat(
      g,
      ink,
      [
        [-x0, y + y0, z - 0.093],
        [-x1, y + y0, z - 0.093],
        [-x1, y + y1, z - 0.093],
        [-x0, y + y1, z - 0.093],
      ],
      [0, 0, -1],
    )
  const segs: [number, number, number, number][] = [
    [0, 0.032, 0.04, 0.042],
    [0.03, 0, 0.04, 0.042],
    [0.03, -0.042, 0.04, 0],
    [0, -0.042, 0.04, -0.032],
    [0, -0.042, 0.01, 0],
    [0, 0, 0.01, 0.042],
    [0, -0.005, 0.04, 0.005],
  ]
  const digits = ['abcdef', 'bc', 'abged', 'abcdg', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg']
  ;[-0.15, -0.09, 0.0, 0.06].forEach((x, k) => {
    for (const ch of digits[(Math.floor(r.seed * 7) + k * 3) % 10]) {
      const q = segs[ch.charCodeAt(0) - 97]
      bar(x + q[0], q[1], x + q[2], q[3])
    }
  })
  bar(0.12, -0.042, 0.13, 0.042)
  bar(0.12, 0.032, 0.16, 0.042)
}

const TOP = CAB.roof - 0.12
const lean = (y: number): number => clamp((y - CAB.belt) / (TOP - CAB.belt))
const cabX = (y: number): number => CAB.half - 0.02 - 0.08 * lean(y)
const cabF = (y: number): number => CAB.front + 0.03 + 0.13 * lean(y)
const cabB = (y: number): number => CAB.back - 0.01 - 0.03 * lean(y)
const CR = 0.1
const vee = (x: number): number => Math.abs(x) * 0.07

function cabPlan(inset: number, y: number, n = 4): V[] {
  const hx = cabX(y) - inset
  const f = cabF(y) + inset
  const b = cabB(y) - inset
  const out: V[] = []
  const corner = (cx: number, cz: number, a0: number): void => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2)
      const x = cx + Math.cos(a) * CR
      const z = cz + Math.sin(a) * CR
      out.push([x, y, z + vee(x) * (1 - clamp((z - f) / CR))])
    }
  }
  const edge = (a: V, b2: V, m: number): void => {
    for (let i = 1; i < m; i++) {
      const p = mix(a, b2, i / m)
      out.push([p[0], y, p[2]])
    }
  }
  const front = (x: number): V => [x, y, f + vee(x)]
  corner(hx - CR, b - CR, 0)
  edge(out[out.length - 1], [-hx + CR, y, b], 2)
  corner(-hx + CR, b - CR, Math.PI / 2)
  edge(out[out.length - 1], [-hx, y, f + CR], 6)
  corner(-hx + CR, f + CR, Math.PI)
  for (let i = 1; i < 6; i++) out.push(front(lerp(-hx + CR, hx - CR, i / 6)))
  corner(hx - CR, f + CR, Math.PI * 1.5)
  edge(out[out.length - 1], [hx, y, b - CR], 6)
  return close(out)
}

function cab(r: Rig): void {
  const { g } = r
  const cz = (CAB.front + CAB.back) / 2
  const out = (p: V): V => [p[0], 0, (p[2] - cz) * 1.4]
  const az = AXLES[0]
  const lift = (p: V, y: number): V => {
    const d = p[2] - az
    const clear = Math.abs(d) < 0.7 ? TYRE + Math.sqrt(0.49 - d * d) : 0
    const lo = Math.max(CAB.floor, clear)
    const k = clamp((y - CAB.floor) / (CAB.belt - CAB.floor))
    return [p[0], lerp(lo, CAB.belt, k), p[2]]
  }
  const bands: P[] = [
    [0.06, CAB.floor],
    [0.015, CAB.floor + 0.05],
    [-0.008, 1.5],
    [-0.012, 1.7],
    [-0.02, 1.73],
    [-0.008, 1.76],
    [0, CAB.belt],
  ]
  const body = bands.map(([ins, y]) => cabPlan(ins, CAB.belt).map((p) => lift(p, y)))
  skin(g, r.paint, body, { out, loop: true, tone: r.wear })
  const under = body[0]
  skin(g, r.iron, [under, under.map((p): V => [p[0] * 0.3, p[1] - 0.02, lerp(p[2], cz, 0.7)])], {
    out: [0, -1, 0],
    loop: true,
  })
  flat(
    g,
    r.iron,
    [
      [-0.4, CAB.floor, CAB.front + 0.3],
      [0.4, CAB.floor, CAB.front + 0.3],
      [0.4, CAB.floor, CAB.back - 0.1],
      [-0.4, CAB.floor, CAB.back - 0.1],
    ],
    [0, -1, 0],
  )

  const y0 = CAB.belt
  const y1 = TOP
  const fx = cabX(y0) - CR
  const frontMap: Map3 = (a, b, d) => {
    const x = (a / fx) * (cabX(b) - CR)
    return [x, b, cabF(b) + vee(x) - d]
  }
  for (const s of SIDES) {
    const q = (a0: number, a1: number, b0: number, b1: number): P[] => [
      [s * a0, b0],
      [s * a1, b0],
      [s * a1, b1],
      [s * a0, b1],
    ]
    pane(r, frontMap, q(0, fx, y0, y1), q(0.045, fx - 0.04, y0 + 0.07, y1 - 0.05), [s * 0.07, 0.2, -1])
    const w0 = frontMap(s * 0.5, y1 - 0.04, 0.01)
    const w1 = frontMap(s * 0.36, y0 + 0.3, -0.02)
    rod(g, r.iron, w0, w1, 0.008, 4)
    rod(g, r.iron, frontMap(s * 0.3, y0 + 0.14, -0.03), frontMap(s * 0.42, y0 + 0.44, -0.03), 0.011, 4)

    const sf = cabF(y0) + CR
    const sb = cabB(y0) - CR
    const sideMap: Map3 = (a, b, d) => {
      const f = cabF(b) + CR
      const e = cabB(b) - CR
      return [s * (cabX(b) + d), b, lerp(f, e, (a - sf) / (sb - sf))]
    }
    const split = sb - 0.2
    pane(
      r,
      sideMap,
      [
        [sf, y0],
        [split, y0],
        [split, y1],
        [sf, y1],
      ],
      [
        [sf + 0.06, y0 + 0.06],
        [split - 0.05, y0 + 0.06],
        [split - 0.05, y1 - 0.05],
        [sf + 0.1, y1 - 0.05],
      ],
      [s, 0.15, 0],
    )
    sheet(g, r.paint, 2, 2, (u, v) => sideMap(lerp(split, sb, u), lerp(y0, y1, v), 0.008 * Math.sin(u * Math.PI)), {
      out: [s, 0, 0],
      tone: r.wear,
    })
    rod(g, r.trim, sideMap(sf + 0.3, y0 + 0.05, -0.025), sideMap(sf + 0.3, y1 - 0.04, -0.025), 0.016, 5)

    const sx = (y: number): number => {
      for (let k = 0; k < bands.length - 1; k++)
        if (y <= bands[k + 1][1])
          return (
            cabX(y0) - lerp(bands[k][0], bands[k + 1][0], clamp((y - bands[k][1]) / (bands[k + 1][1] - bands[k][1])))
          )
      return cabX(y0)
    }
    const on = (z: number, y: number, d = 0.004): V => [s * (sx(y) + d), y, z]
    const d0 = sf + 0.02
    const d1 = split
    const seam = (pts: P[]): void => {
      const dense: P[] = []
      for (let k = 0; k < pts.length - 1; k++)
        for (const t of steps(6).slice(k ? 1 : 0))
          dense.push([lerp(pts[k][0], pts[k + 1][0], t), lerp(pts[k][1], pts[k + 1][1], t)])
      const rows = dense.map(([z, y], k): V[] => {
        const a = dense[Math.max(0, k - 1)]
        const b = dense[Math.min(dense.length - 1, k + 1)]
        const l = Math.hypot(b[0] - a[0], b[1] - a[1])
        const nz = (-(b[1] - a[1]) / l) * 0.008
        const ny = ((b[0] - a[0]) / l) * 0.008
        return [on(z - nz, y - ny, 0.006), on(z + nz, y + ny, 0.006)]
      })
      skin(g, look('paint', [0.03, 0.03, 0.03]), rows, { out: [s, 0, 0] })
    }
    seam([
      [d0, y0],
      [d0, 1.3],
      [d0 + 0.2, 1.1],
      [d1, 1.1],
      [d1, y0],
    ])
    skin(
      g,
      look('paint', [0.03, 0.03, 0.03]),
      [
        steps(4, y0, y1).map((y) => sideMap(d1 - 0.007, y, 0.012)),
        steps(4, y0, y1).map((y) => sideMap(d1 + 0.007, y, 0.012)),
      ],
      {
        out: [s, 0, 0],
      },
    )
    sheet(
      g,
      r.trim,
      6,
      2,
      (u, v) =>
        on(
          lerp(d0 + 0.3, d1 - 0.1, u),
          lerp(1.3, 1.36, v),
          0.012 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI) + 0.002,
        ),
      {
        out: [s, 0, 0],
        tone: r.wear,
      },
    )
    const hz = d1 - 0.16
    const hy = 1.8
    cushion(g, r.iron, on(hz + 0.06, hy, 0.008), [0.02, 0.05, 0.06], 0.008, 0)
    pipe(
      g,
      r.bright,
      curve([on(hz + 0.07, hy, 0.0), on(hz + 0.06, hy, 0.045), on(hz - 0.04, hy, 0.05), on(hz - 0.1, hy, 0.035)], 2),
      0.013,
      6,
    )
    for (const y of [1.42, 1.66]) {
      cushion(g, r.trim, on(d0 + 0.02, y, 0.012), [0.03, 0.08, 0.1], 0.01, 0)
      rod(g, r.iron, on(d0 - 0.02, y - 0.05, 0.025), on(d0 - 0.02, y + 0.05, 0.025), 0.014, 6)
    }

    const m0 = sideMap(sf + 0.03, y0 + 0.12, 0)
    const m1 = sideMap(sf + 0.03, y1 - 0.08, 0)
    const mc: V = [s * 1.27, y0 + 0.27, sf - 0.02]
    pipe(g, r.iron, curve([m0, [s * 1.2, y0 + 0.1, sf - 0.04], [mc[0], mc[1] - 0.1, mc[2] - 0.02]], 3), 0.012, 5)
    pipe(g, r.iron, curve([m1, [s * 1.2, y1 - 0.08, sf - 0.04], [mc[0], mc[1] + 0.1, mc[2] - 0.02]], 3), 0.012, 5)
    g.at(mc, s * -0.25, () => {
      cushion(g, r.iron, [0, 0, 0], [0.17, 0.28, 0.05], 0.022, 1)
      g.with({ grime: 0 }, () =>
        flat(
          g,
          look('steel', [0.7, 0.75, 0.8], 'glass'),
          [
            [-0.07, -0.12, 0.028],
            [0.07, -0.12, 0.028],
            [0.07, 0.12, 0.028],
            [-0.07, 0.12, 0.028],
          ],
          [0, 0, 1],
          undefined,
          0,
        ),
      )
    })
    pipe(
      g,
      r.iron,
      curve([on(d1 + 0.08, 1.45, 0), on(d1 + 0.08, 1.48, 0.05), on(d1 + 0.08, 1.68, 0.05), on(d1 + 0.08, 1.7, 0)], 2),
      0.012,
      5,
    )
  }

  const backMap: Map3 = (a, b, d) => [(a / fx) * (cabX(b) - CR), b, cabB(b) + d]
  pane(
    r,
    backMap,
    [
      [-fx, y0],
      [fx, y0],
      [fx, y1],
      [-fx, y1],
    ],
    [
      [-0.5, y0 + 0.14],
      [0.5, y0 + 0.14],
      [0.5, y1 - 0.08],
      [-0.5, y1 - 0.08],
    ],
    [0, 0, 1],
  )
  for (const s of SIDES)
    for (const e of [0, 1]) {
      const rows = steps(3, y0, y1).map((y) => {
        const cx = cabX(y) - CR
        const c0 = e ? cabB(y) - CR : cabF(y) + CR
        return steps(4).map((k): V => {
          const a = (k * Math.PI) / 2
          const x = cx + Math.cos(a) * CR
          const z = c0 + (e ? 1 : -1) * Math.sin(a) * CR
          return [s * x, y, z + (e ? 0 : vee(x) * (1 - clamp((z - cabF(y)) / CR)))]
        })
      })
      skin(g, r.paint, rows, { out, tone: r.wear })
    }

  const roof: [number, number][] = [
    [0, y1],
    [-0.03, y1 + 0.025],
    [-0.01, y1 + 0.04],
    [0.01, y1 + 0.08],
    [0.06, y1 + 0.115],
    [0.16, y1 + 0.135],
  ]
  const rr = roof.map(([ins, y]) => cabPlan(ins, y1).map((p): V => [p[0], y, p[2]]))
  const last = rr[rr.length - 1]
  const dome = (k: number, h: number): V[] => last.map((p) => [p[0] * k, y1 + h, lerp(cz + 0.05, p[2], k)])
  skin(g, r.paint, [...rr, dome(0.6, 0.15), dome(0, 0.155)], {
    out: (p) => [p[0], (p[1] - y1) * 8 + 0.05, (p[2] - cz) * 1.4],
    loop: true,
    tone: r.wear,
  })
  for (const x of [-0.25, 0, 0.25]) {
    const p: V = [x, y1 + 0.1, cabF(y1) + 0.12 + vee(x)]
    spin(
      g,
      look('paint', [1.4, 0.65, 0.1], 'glass'),
      p,
      [0, 1, 0],
      [
        [0.04, -0.03],
        [0.035, 0.03],
        [0, 0.05],
      ],
      8,
      { grain: 0 },
    )
  }
  turned(
    g,
    r.trim,
    [-0.4, y1 + 0.13, cz + 0.1],
    [0, 1, 0],
    [
      [
        [0.3, 0],
        [0.29, 0.04],
        [0.25, 0.06],
        [0, 0.065],
      ],
    ],
    16,
    { tone: r.wear },
  )
  g.box(r.iron, [-0.85, y0 - 0.1, CAB.front + 0.3], [0.85, y1, CAB.back - 0.12])
}

function intake(r: Rig): void {
  const { g } = r
  const x = -0.98
  const z = CAB.back + 0.02
  pipe(
    g,
    r.trim,
    curve(
      [
        [-0.8, 1.55, z + 0.1],
        [x, 1.62, z + 0.1],
        [x, 1.85, z + 0.08],
        [x, 2.62, z + 0.08],
      ],
      3,
    ),
    0.05,
    10,
    { tone: r.wear },
  )
  spin(
    g,
    r.iron,
    [x, 2.6, z + 0.08],
    [0, 1, 0],
    [
      [0.05, 0],
      [0.1, 0.04],
      [0.11, 0.1],
      [0.08, 0.15],
      [0, 0.16],
    ],
    12,
  )
}

export function lorry(g: Geo, paint: Look, seed: number): void {
  const r = rig(g, paint, new Dice(seed))
  chassis(r)
  hood(r)
  for (const s of SIDES) fender(r, s)
  bumper(r)
  cab(r)
  intake(r)
  bed(r)
}
