import { L } from './looks.ts'
import type { Look } from './looks.ts'
import { clamp, mix, mul, noise, smooth } from './math.ts'
import type { V } from './math.ts'
import {
  BED,
  close,
  curve,
  cushion,
  dyed,
  lerp,
  look,
  outline,
  pipe,
  rod,
  SIDES,
  skin,
  slab,
  spin,
  steps,
  sweep,
} from './vehicle-kit.ts'
import type { P, Rig, Tone } from './vehicle-kit.ts'

const BAYS = 4
const COVERED = 3
const LEN = BED.back - BED.front
const post = (i: number): number => BED.front + 0.04 + (i * (LEN - 0.08)) / BAYS
const HW = BED.half - 0.04
const HEM = BED.top - 0.06
const SHOULDER = 2.42
const CROWN = 2.9
const BEND = 0.42

function arch(u: number): [number, number, number, number] {
  const side = SHOULDER - HEM
  const bend = (BEND * Math.PI) / 2
  const flatTop = (HW - BEND) * 2
  const total = 2 * side + 2 * bend + flatTop
  let d = u * total
  const s = d > total / 2 ? 1 : -1
  if (s > 0) d = total - d
  if (d < side) return [s * HW, HEM + d, s, 0]
  d -= side
  if (d < bend) {
    const a = d / BEND
    return [s * (HW - BEND + Math.cos(a) * BEND), SHOULDER + Math.sin(a) * BEND, s * Math.cos(a), Math.sin(a)]
  }
  d -= bend
  const x = HW - BEND - d
  const k = x / (HW - BEND)
  const rise = CROWN - SHOULDER - BEND
  const slope = (2 * rise * k) / (HW - BEND)
  const l = Math.hypot(slope, 1)
  return [s * x, CROWN - rise * k * k, (s * slope) / l, 1 / l]
}

function board(r: Rig, l: Look, a: V, b: V, h: number, thick: number, out: V): void {
  const prof: P[] = [
    [-thick / 2, -h / 2],
    [thick / 2, -h / 2 + 0.012],
    [thick / 2, h / 2 - 0.012],
    [-thick / 2, h / 2],
  ]
  const dir: V = [b[0] - a[0], 0, b[2] - a[2]]
  const right = dir[2] * out[0] - dir[0] * out[2]
  sweep(r.g, l, right > 0 ? [a, b] : [b, a], prof, [0, 1, 0], { hard: true, tone: r.wear, turn: true })
}

function wall(r: Rig, a: V, b: V, out: V, n: number): void {
  const { g } = r
  const rows = 4
  const h = (BED.top - BED.floor) / rows
  for (let i = 0; i < rows; i++) {
    const y = BED.floor + (i + 0.5) * h
    const l = dyed(r.paint, r.dice.range(0.82, 1.0))
    board(r, l, [a[0], y, a[2]], [b[0], y, b[2]], h - 0.012, 0.045, out)
  }
  const off = (p: V, d: number, y: number): V => [p[0] + out[0] * d, y, p[2] + out[2] * d]
  board(r, r.iron, off(a, -0.03, BED.floor + 0.27), off(b, -0.03, BED.floor + 0.27), 0.52, 0.01, out)
  board(r, r.trim, off(a, 0.005, BED.top + 0.01), off(b, 0.005, BED.top + 0.01), 0.04, 0.07, out)
  const along: V = norm2(a, b)
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const p = mix(mix(a, b, 0.012), mix(a, b, 0.988), t)
    const c = off(p, 0.035, (BED.floor + BED.top) / 2)
    const size: V = [
      Math.abs(along[0]) * 0.07 + Math.abs(out[0]) * 0.035,
      BED.top - BED.floor + 0.06,
      Math.abs(along[2]) * 0.07 + Math.abs(out[2]) * 0.035,
    ]
    g.block(r.trim, c, size)
    g.block(r.iron, off(p, 0.045, BED.top - 0.06), [size[0] + 0.02, 0.12, size[2] + 0.02])
    if (i === n) continue
    for (const f of n > 2 ? [0.3, 0.7] : [0.5]) {
      const q = mix(a, b, (i + f) / n)
      const e = (k: number, y: number, d = 0.04): V => {
        const o = off(q, d, y)
        return [o[0] + along[0] * k, y, o[2] + along[2] * k]
      }
      rod(g, r.iron, e(-0.07, BED.floor + 0.01), e(0.07, BED.floor + 0.01), 0.022, 5, 0.022, false)
      g.block(r.iron, e(0, BED.floor + 0.1, 0.03), [
        Math.abs(along[0]) * 0.06 + Math.abs(out[0]) * 0.02,
        0.2,
        Math.abs(along[2]) * 0.06 + Math.abs(out[2]) * 0.02,
      ])
    }
  }
}

function norm2(a: V, b: V): V {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2])
  return [(b[0] - a[0]) / l, 0, (b[2] - a[2]) / l]
}

function crate(r: Rig, c: V, size: V, yaw: number, l: Look): void {
  const { g } = r
  const [w, h, d] = size
  g.at(c, yaw, () => {
    cushion(g, l, [0, h / 2, 0], [w, h - 0.04, d], 0.015, 0)
    cushion(g, dyed(l, 0.85), [0, h - 0.04, 0], [w + 0.03, 0.08, d + 0.03], 0.015, 0)
    for (const s of SIDES) {
      g.block(dyed(l, 0.75), [s * w * 0.32, h / 2, 0], [0.07, h + 0.02, d + 0.04])
      g.block(r.iron, [s * w * 0.18, h - 0.1, d / 2 + 0.02], [0.05, 0.09, 0.02])
      pipe(
        g,
        L.sack,
        curve(
          [
            [(s * w) / 2, h * 0.6, -0.08],
            [s * (w / 2 + 0.05), h * 0.52, 0],
            [(s * w) / 2, h * 0.6, 0.08],
          ],
          2,
        ),
        0.012,
        4,
      )
    }
  })
}

function canvas(r: Rig): void {
  const { g } = r
  const cloth = look('cloth', [0.5, 0.56, 0.4], 'cloth')
  const z0 = post(0) - 0.03
  const z1 = post(COVERED) + 0.04
  const seed = r.seed
  const disp = (u: number, z: number): number => {
    const f = (z - post(0)) / ((LEN - 0.08) / BAYS)
    const t = f - Math.floor(clamp(f, 0, COVERED - 0.001))
    const tt = clamp(t)
    const [, , , ny] = arch(u)
    const sag = Math.pow(Math.max(0, Math.sin(tt * Math.PI)), 0.7)
    const edge = smooth(0, 0.12, Math.min(u, 1 - u))
    const m = Math.min(u, 1 - u)
    const bayNo = Math.floor(clamp(f, 0, COVERED - 0.001)) + (u > 0.5 ? 7 : 0)
    const q = Math.min(tt, 1 - tt) * 2
    const hgt = m * 4.2
    const fan = Math.sin((q * 1.6 - hgt * 1.5 + noise(bayNo, 3.3 + seed)) * Math.PI * 2)
    const pull = fan * (1 - smooth(0.2, 1.3, hgt)) * (1 - q * 0.5)
    const wrinkle = (noise(u * 14 + seed + bayNo, z * 2.2) - 0.5) * 0.035
    const tie = Math.sin(tt * Math.PI * 3)
    const flare = (1 - edge) * (0.012 + 0.025 * Math.abs(tie))
    return 0.045 - sag * lerp(0.055, 0.1, ny) * (0.4 + 0.6 * edge) + (pull * 0.022 + wrinkle) * sag + flare
  }
  const at = (u: number, z: number, extra = 0): V => {
    const [x, y, nx, ny] = arch(u)
    const d = disp(u, z) + extra
    const m = Math.min(u, 1 - u)
    const f = (z - post(0)) / ((LEN - 0.08) / BAYS)
    const scallop = (1 - smooth(0, 0.08, m)) * 0.05 * Math.abs(Math.sin(f * Math.PI * 3))
    return [x + nx * d, y + ny * d + scallop, z]
  }
  const tone: Tone = (p, n) => {
    const a = noise(p[2] * 1.3 + seed, p[0] * 1.5 + p[1])
    const fade = 1 + 0.18 * smooth(0.5, 1, n[1])
    const dirt = 1 - smooth(HEM, HEM + 0.4, p[1])
    return mul(mix([1, 1, 1], [1.05, 0.9, 0.78], dirt * 0.7), fade * (0.88 + 0.24 * a))
  }
  const cols = 30
  const rows = COVERED * 10
  const grid = (extra: number, c: number, w: number): V[][] =>
    steps(w, z0, z1).map((z) => steps(c).map((u) => at(u, z, extra)))
  const out = (p: V): V => [p[0], p[1] - 2.1, 0]
  const outer = grid(0, cols, rows)
  skin(g, cloth, outer, { out, tone, grain: 0.6 })
  const lining = dyed(cloth, 0.45)
  skin(g, lining, grid(-0.04, 15, COVERED * 5), { out: (p) => [-p[0], 2.1 - p[1], 0], grain: 0.6 })
  skin(g, dyed(cloth, 0.8), [outer[rows], outer[rows].map((p, i) => at(i / cols, z1, -0.04))], { out: [0, 0, 1] })

  const band = dyed(cloth, 0.82)
  for (let i = 0; i <= COVERED; i++) {
    const z = clamp(post(i), z0 + 0.04, z1 - 0.04)
    skin(
      g,
      band,
      [-0.04, 0.04].map((o) => steps(cols).map((u) => at(u, z + o, 0.01))),
      { out, tone, grain: 0.6 },
    )
  }
  for (const s of [0, 1])
    skin(
      g,
      band,
      [0, 0.018].map((o) => steps(rows, z0, z1).map((z) => at(s ? 1 - o : o, z, 0.006))),
      { out, tone, grain: 0.6 },
    )

  const rim = outer[0]
  const half = cols / 2
  const frontRows = steps(half).map((v) => {
    const k = Math.round(v * half)
    const a = rim[k]
    const b = rim[cols - k]
    return steps(10).map((t): V => {
      const p = mix(a, b, t)
      const belly = Math.sin(t * Math.PI) * Math.sin(Math.min(1, v * 1.1) * Math.PI)
      const fold = Math.sin(t * 22 + v * 5 + seed) * 0.012
      return [p[0], p[1], z0 + 0.005 - belly * 0.05 - fold * belly]
    })
  })
  skin(g, cloth, frontRows, { out: [0, 0, -1], tone, grain: 0.6 })
  skin(
    g,
    lining,
    frontRows.map((row) => row.map((p): V => [p[0], p[1], p[2] + 0.02])),
    { out: [0, 0, 1] },
  )

  const roll = steps(12, -1, 1).map((k): V => [
    k * 0.9,
    CROWN - 0.13 - 0.1 * k * k * k * k - 0.03 * Math.abs(Math.sin(k * 4.7)),
    z1 + 0.03,
  ])
  pipe(g, dyed(cloth, 0.9), roll, (t) => 0.075 + 0.012 * Math.sin(t * 40), 8, { tone, grain: 0.6 })
  for (const k of [-0.6, 0, 0.6]) {
    const y = CROWN - 0.13 - 0.1 * k ** 4 - 0.03 * Math.abs(Math.sin(k * 4.7))
    spin(
      g,
      L.woodDark,
      [k * 0.9 - 0.02, y, z1 + 0.03],
      [1, 0, 0],
      [
        [0.09, 0],
        [0.092, 0.04],
      ],
      8,
    )
  }
  for (const s of SIDES) {
    const flap = steps(8).map((v) =>
      steps(6).map((u): V => {
        const w = lerp(0.42, 0.2, smooth(0, 0.75, v)) + 0.06 * smooth(0.8, 1, v)
        const y = lerp(SHOULDER + 0.2, HEM + 0.04, v)
        const top = y > SHOULDER ? HW - BEND + Math.sqrt(Math.max(0, BEND * BEND - (y - SHOULDER) ** 2)) : HW
        const x = top + 0.02 - u * w
        return [s * x, y, z1 - 0.03 + 0.03 * Math.sin(u * 12 + v * 2) * (0.5 + v)]
      }),
    )
    skin(g, dyed(cloth, 0.85), flap, { out: [0, 0, 1], both: true, tone, grain: 0.6 })
  }

  const rope = look('cloth', [0.75, 0.68, 0.55], 'cloth')
  const ties = COVERED * 3
  for (const s of SIDES) {
    const u = s > 0 ? 0.995 : 0.005
    const path: V[] = []
    for (let i = 0; i <= ties; i++) {
      const z = post(0) + (i / 3) * ((LEN - 0.08) / BAYS)
      const top = at(u, z, 0.012)
      path.push(top)
      if (i === ties) break
      const zm = z + (LEN - 0.08) / BAYS / 6
      const hook: V = [s * (BED.half + 0.05), BED.top - 0.24, zm]
      path.push(hook)
      g.block(r.iron, [s * (BED.half + 0.035), BED.top - 0.25, zm], [0.04, 0.03, 0.04])
    }
    pipe(g, rope, path, 0.01, 3)
  }
}

export function bed(r: Rig): void {
  const { g } = r
  const { front, back, half, floor } = BED
  g.with({ swap: true }, () => g.box(L.planks, [-half, floor - 0.06, front], [half, floor, back]))
  for (const s of SIDES) slab(g, r.iron, [s * 0.42, 1.06, front], [s * 0.52, floor - 0.06, back - 0.05])
  for (let i = 0; i <= 6; i++) {
    const z = lerp(front + 0.06, back - 0.06, i / 6)
    g.box(r.iron, [-half + 0.02, floor - 0.16, z - 0.04], [half - 0.02, floor - 0.06, z + 0.04], ['py'])
  }
  for (const s of SIDES) {
    wall(r, [s * (half - 0.02), 0, front], [s * (half - 0.02), 0, back], [s, 0, 0], BAYS)
    slab(g, r.trim, [s * (half - 0.06), floor - 0.12, front], [s * (half + 0.01), floor, back])
  }
  wall(r, [-half + 0.04, 0, back - 0.02], [half - 0.04, 0, back - 0.02], [0, 0, 1], 2)
  wall(r, [-half + 0.04, 0, front + 0.02], [half - 0.04, 0, front + 0.02], [0, 0, -1], 2)
  slab(g, r.trim, [-half, floor - 0.12, back - 0.06], [half, floor, back + 0.01])

  for (let i = COVERED; i <= BAYS; i++) {
    const z = post(i)
    const path = steps(18).map((u): V => {
      const [x, y] = arch(u)
      return [x * 0.975, y - (u === 0 || u === 1 ? 0.1 : 0.01), z]
    })
    pipe(g, r.iron, path, 0.022, 6)
  }
  for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const [x, y] = arch(u)
    rod(g, L.woodDark, [x * 0.97, y - 0.03, post(COVERED)], [x * 0.97, y - 0.03, post(BAYS)], 0.018, 4, 0.018, false)
  }
  canvas(r)

  for (const s of SIDES) {
    slab(g, L.wood, [s * 0.78, floor + 0.4, front + 0.1], [s * 1.15, floor + 0.44, back - 0.1])
    for (const z of [2.0, 3.2]) slab(g, r.iron, [s * 0.82, floor, z], [s * 0.86, floor + 0.4, z + 0.04])
    const lx = s * 0.85
    slab(g, r.iron, [lx - 0.14, floor - 0.3, back - 0.12], [lx + 0.14, floor - 0.16, back - 0.04], 0.01)
    g.with({ grime: 0 }, () => {
      slab(
        g,
        look('paint', [1.2, 0.08, 0.05], 'glass'),
        [lx - 0.12, floor - 0.28, back - 0.04],
        [lx + 0.02, floor - 0.18, back - 0.02],
      )
      slab(
        g,
        look('paint', [1.4, 0.6, 0.08], 'glass'),
        [lx + 0.04, floor - 0.28, back - 0.04],
        [lx + 0.12, floor - 0.18, back - 0.02],
      )
    })
    slab(g, r.iron, [s * 0.4, 0.95, 3.3], [s * 0.5, floor - 0.1, 3.4])
  }
  g.box(r.iron, [-0.5, 0.82, 3.42], [0.5, 1.04, 3.5])
  spin(
    g,
    r.iron,
    [0, 0.92, 3.48],
    [0, 0, 1],
    [
      [0.07, 0],
      [0.05, 0.1],
      [0, 0.12],
    ],
    8,
  )
  pipe(
    g,
    r.rust,
    close(outline(0.14, 0.12, 0.05, 2)).map(([x, z]): V => [x, 0.92, 3.62 + z]),
    0.02,
    5,
  )

  const ammo = dyed(L.olive, 0.9)
  crate(r, [-0.25, floor, 2.95], [0.9, 0.42, 0.5], 0.08, ammo)
  crate(r, [-0.3, floor + 0.42, 2.93], [0.8, 0.36, 0.45], -0.06, dyed(ammo, 1.1))
  crate(r, [0.35, floor, 2.2], [0.7, 0.6, 0.7], 0.2, dyed(L.wood, 1.3))
  g.block(dyed(L.wood, 0.8), [0, floor + 0.5, 0.8], [1.4, 1.0, 1.6])
}
