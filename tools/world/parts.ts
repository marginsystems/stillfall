import { L } from './looks.ts'
import type { Look } from './looks.ts'
import { mix } from './math.ts'
import type { V } from './math.ts'
import { xf } from './mesh.ts'
import type { Site } from './site.ts'

export function railing(site: Site, a: V, b: V, h = 1.05, look: Look = L.dark, solid = true): void {
  const g = site.g
  const l = Math.hypot(b[0] - a[0], b[2] - a[2])
  const n = Math.max(1, Math.round(l / 1.4))
  g.with({ mode: 'probe', cast: false }, () => {
    for (let i = 0; i <= n; i++) {
      const p = mix(a, b, i / n)
      g.box(look, [p[0] - 0.025, p[1], p[2] - 0.025], [p[0] + 0.025, p[1] + h, p[2] + 0.025], ['ny'])
    }
    g.beam(look, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.06, 0.05)
    for (const f of [0.35, 0.68]) g.beam(look, [a[0], a[1] + h * f, a[2]], [b[0], b[1] + h * f, b[2]], 0.03, 0.03)
  })
  if (!solid) return
  const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]) + site.yaw()
  const pieces = Math.abs(b[1] - a[1]) > 0.1 ? Math.ceil(l / 1.2) : 1
  for (let i = 0; i < pieces; i++) {
    const p = g.world(mix(a, b, (i + 0.5) / pieces))
    site.turned([p[0], p[1] + h / 2, p[2]], [l / pieces / 2, h / 2, 0.05], yaw, 'metal', 'move')
  }
}

export interface Flight {
  at: V
  yaw: number
  rise: number
  width: number
  run?: number
  look?: Look
  open?: boolean
  rails?: [boolean, boolean]
}

export function flightLength(rise: number, run = 0.3): number {
  return Math.ceil(rise / 0.2 - 1e-6) * run
}

export function stairs(site: Site, f: Flight): void {
  const g = site.g
  const n = Math.ceil(f.rise / 0.2 - 1e-6)
  const r = f.rise / n
  const run = f.run ?? 0.3
  const total = n * run
  const hw = f.width / 2
  const look = f.look ?? L.trim
  const made = site.made('stairs', 'stairs', f.at, f.yaw, [f.width, f.rise, total * 2], () => {
    for (let i = 0; i < n; i++) {
      const z1 = -i * run
      const z0 = z1 - run
      const y = (i + 1) * r
      if (f.open) {
        g.with({ mode: 'probe', cast: true }, () => g.box(look, [-hw, y - 0.05, z0], [hw, y, z1 + 0.02]))
        site.solid([-hw, Math.max(0, y - 0.4), z0], [hw, y, z1], look.surface)
      } else {
        g.with({ mode: 'map', density: 0.6, grime: 0.4 }, () => {
          g.face(look, [-hw, y, z1], [f.width, 0, 0], [0, 0, -run])
          g.face(look, [-hw, y - r, z1], [f.width, 0, 0], [0, r, 0])
        })
        g.with({ mode: 'probe', cast: false }, () =>
          g.box(L.trimDark, [-hw, y - 0.03, z1 - 0.04], [hw, y + 0.005, z1 + 0.025], ['ny']),
        )
        site.solid([-hw, 0, z0], [hw, y, z1], look.surface)
      }
    }
    if (f.open) {
      g.with({ mode: 'probe', cast: true }, () => {
        for (const x of [-hw, hw]) g.beam(L.steel, [x, 0.05, 0.1], [x, f.rise - 0.12, -total], 0.06, 0.26)
        for (const k of [0.5, 0.97])
          for (const x of [-hw + 0.05, hw - 0.05])
            g.box(L.steel, [x - 0.05, 0, -total * k - 0.05], [x + 0.05, f.rise * k - 0.15, -total * k + 0.05], ['ny'])
      })
    } else
      g.with({ mode: 'map', density: 0.6, grime: 0.4 }, () => {
        g.poly(look, [
          [hw, 0, 0],
          [hw, 0, -total],
          [hw, f.rise, -total],
          [hw, r, 0],
        ])
        g.poly(look, [
          [-hw, 0, -total],
          [-hw, 0, 0],
          [-hw, r, 0],
          [-hw, f.rise, -total],
        ])
        g.face(look, [hw, 0, -total], [-f.width, 0, 0], [0, f.rise, 0])
      })
    const [left, right] = f.rails ?? [true, true]
    if (left) railing(site, [-hw + 0.04, r, -0.1], [-hw + 0.04, f.rise, -total], 0.95)
    if (right) railing(site, [hw - 0.04, r, -0.1], [hw - 0.04, f.rise, -total], 0.95)
    site.reserve([-hw - 0.3, 0, -total - 1.4], [hw + 0.3, f.rise + 2, 1.6])
  })
  made.box = site.bounds([-hw, 0, -total], [hw, f.rise, 0], xf(g.world(f.at), f.yaw + site.yaw()))
}

export function landing(site: Site, lo: V, hi: V, look: Look = L.trim, posts = true): void {
  const g = site.g
  g.with({ mode: 'map', density: 0.6 }, () => g.box(look, lo, hi))
  site.solid(lo, hi, look.surface)
  if (posts && lo[1] > 0.5)
    g.with({ mode: 'probe', cast: true }, () => {
      for (const x of [lo[0] + 0.1, hi[0] - 0.1])
        for (const z of [lo[2] + 0.1, hi[2] - 0.1])
          g.box(L.steel, [x - 0.06, 0, z - 0.06], [x + 0.06, lo[1], z + 0.06], ['ny', 'py'])
    })
}

export function pendant(
  site: Site,
  x: number,
  ceil: number,
  z: number,
  power = 1,
  drop = 0.7,
  shade: Look = L.teal,
): void {
  const g = site.g
  const y = ceil - drop
  g.with({ mode: 'probe', cast: false, grime: 0 }, () => {
    g.cyl(L.black, [x, ceil, z], [x, y + 0.15, z], 0.008, 0.008, 4, false)
    g.cyl(L.dark, [x, ceil - 0.03, z], [x, ceil, z], 0.06, 0.06, 8)
    g.lathe(
      shade,
      [x, y, z],
      [
        [0.26, 0],
        [0.2, 0.06],
        [0.08, 0.14],
        [0.05, 0.22],
        [0.001, 0.23],
      ],
      14,
    )
    g.lathe(
      L.enamel,
      [x, y, z],
      [
        [0.05, 0.16],
        [0.19, 0.055],
        [0.255, 0.002],
      ],
      14,
    )
    g.lathe(
      L.bulb,
      [x, y - 0.02, z],
      [
        [0.001, -0.04],
        [0.05, -0.01],
        [0.055, 0.04],
        [0.02, 0.1],
      ],
      8,
    )
  })
  site.lamp('hang', [x, y - 0.12, z], power)
}

export function tubeLight(site: Site, x: number, ceil: number, z: number, power = 1, yaw = 0, drop = 0.35): void {
  const g = site.g
  const y = ceil - drop
  g.with({ mode: 'probe', cast: false, grime: 0 }, () =>
    g.at([x, y, z], yaw, () => {
      g.box(L.enamel, [-0.65, 0, -0.1], [0.65, 0.06, 0.1])
      for (const o of [-0.05, 0.05]) g.cyl(L.tube, [-0.6, -0.025, o], [0.6, -0.025, o], 0.018, 0.018, 6)
      for (const o of [-0.45, 0.45]) g.cyl(L.black, [o, 0.06, 0], [o, drop, 0], 0.006, 0.006, 4, false)
    }),
  )
  site.lamp('tube', [x, y - 0.15, z], power, [0.92, 0.95, 1.0])
}

export function sconce(site: Site, x: number, y: number, z: number, power = 0.6, glow: Look = L.bulb): void {
  const g = site.g
  g.with({ mode: 'probe', cast: false, grime: 0 }, () => {
    g.box(L.dark, [x - 0.08, y - 0.14, z], [x + 0.08, y + 0.14, z + 0.04], ['nz'])
    g.box(glow, [x - 0.055, y - 0.1, z + 0.04], [x + 0.055, y + 0.1, z + 0.12], ['nz'])
    for (const o of [-0.06, 0, 0.06])
      g.box(L.dark, [x - 0.07, y + o - 0.008, z + 0.04], [x + 0.07, y + o + 0.008, z + 0.135], ['nz'])
  })
  site.lamp('wall', [x, y, z + 0.35], power, glow === L.bulb ? [1, 0.7, 0.42] : glow.tint, [0, -0.3, 1], 6)
}

export function awning(site: Site, x: number, y: number, w: number, depth: number, look: Look, cloth = true): void {
  const g = site.g
  const fall = cloth ? 0.45 : 0.15
  site.fixtures.push(site.bounds([x - w / 2, y - fall - 0.3, -0.1], [x + w / 2, y + 0.2, depth]))
  g.with({ mode: 'probe', cast: true, grime: 0.3 }, () => {
    if (cloth) {
      const n = Math.max(4, Math.round(w / 0.5))
      for (let i = 0; i < n; i++) {
        const a = x - w / 2 + (w * i) / n
        const b = a + w / n
        const lk = i % 2 ? look : L.linen
        const sag = (u: number, v: number): V => [
          a + (b - a) * u,
          y - fall * v - Math.sin(v * Math.PI) * 0.05,
          depth * v,
        ]
        g.grid(lk, 1, 4, (u, v) => sag(u, 1 - v), [w / n, depth])
        g.grid(lk, 1, 4, sag, [w / n, depth])
        g.poly(lk, [
          [a, y - fall - 0.22, depth],
          [b, y - fall - 0.22, depth],
          [b, y - fall, depth],
          [a, y - fall, depth],
        ])
        g.poly(lk, [
          [b, y - fall - 0.22, depth - 0.005],
          [a, y - fall - 0.22, depth - 0.005],
          [a, y - fall, depth - 0.005],
          [b, y - fall, depth - 0.005],
        ])
      }
      for (const s of [-1, 1]) {
        g.beam(L.dark, [x + (s * w) / 2, y - fall - 0.5, 0], [x + (s * w) / 2, y - fall, depth], 0.03)
        g.beam(L.dark, [x + (s * w) / 2, y, 0], [x + (s * w) / 2, y - fall, depth], 0.03)
      }
      g.beam(L.dark, [x - w / 2, y - fall, depth], [x + w / 2, y - fall, depth], 0.03)
    } else {
      g.soft(look, [x - w / 2, y, 0], [x + w / 2, y + 0.14, depth], 0.02, ['nz'])
      for (const s of [-1, 1])
        g.beam(L.dark, [x + s * (w / 2 - 0.15), y + 0.9, 0], [x + s * (w / 2 - 0.15), y + 0.14, depth - 0.1], 0.025)
    }
  })
  if (cloth) site.slope(x - w / 2, x + w / 2, [0, y - 0.03], [depth, y - fall - 0.03], 0.06, 'cloth')
  else site.ledge([x - w / 2, y, 0], [x + w / 2, y + 0.14, depth], look.surface)
}

export function drainpipe(site: Site, x: number, top: number): void {
  const g = site.g
  g.with({ mode: 'probe', cast: false }, () => {
    g.tube(
      L.steel,
      [
        [x, top, 0.25],
        [x, top - 0.25, 0.25],
        [x, top - 0.5, 0.1],
        [x, 0.3, 0.1],
        [x, 0.12, 0.25],
      ],
      0.055,
      8,
    )
    g.box(L.steel, [x - 0.14, top - 0.1, 0.1], [x + 0.14, top + 0.15, 0.38])
    for (let y = 0.8; y < top - 0.5; y += 1.5) g.box(L.dark, [x - 0.07, y, 0], [x + 0.07, y + 0.04, 0.17], ['nz'])
  })
}

export function cable(site: Site, a: V, b: V, sag: number, r = 0.015): void {
  const n = 12
  const path: V[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const p = mix(a, b, t)
    p[1] -= sag * 4 * t * (1 - t)
    path.push(p)
  }
  site.g.with({ cast: false, grime: 0 }, () => site.g.tube(L.black, path, r, 4))
}

export function pipeRun(site: Site, path: V[], r = 0.05, look: Look = L.rust): void {
  const g = site.g
  g.with({ mode: 'probe', cast: g.s.room >= 0 }, () => {
    for (let i = 0; i < path.length - 1; i++) {
      g.cyl(look, path[i], path[i + 1], r, r, 8, false)
      const m = mix(path[i], path[i + 1], 0.5)
      const e = mix(path[i], path[i + 1], 0.51)
      g.cyl(L.dark, m, e, r * 1.35, r * 1.35, 8)
      if (i > 0) g.block(look, path[i], [r * 2.3, r * 2.3, r * 2.3], r * 0.5)
    }
  })
}

export function vent(site: Site, x: number, y: number, z: number, s = 1): void {
  const g = site.g
  g.with({ mode: 'probe', cast: true }, () => {
    g.soft(L.trim, [x - 0.5 * s, y, z - 0.5 * s], [x + 0.5 * s, y + 0.9 * s, z + 0.5 * s], 0.03, ['ny'])
    g.soft(L.trimDark, [x - 0.62 * s, y + 0.9 * s, z - 0.62 * s], [x + 0.62 * s, y + 1.0 * s, z + 0.62 * s], 0.02)
    for (let i = 0; i < 4; i++)
      g.box(
        L.dark,
        [x - 0.51 * s, y + (0.35 + i * 0.12) * s, z - 0.35 * s],
        [x + 0.51 * s, y + (0.41 + i * 0.12) * s, z + 0.35 * s],
      )
  })
  site.ledge([x - 0.55 * s, y, z - 0.55 * s], [x + 0.55 * s, y + s, z + 0.55 * s], 'metal')
}

export function chimney(site: Site, x: number, y: number, z: number, h: number, r = 0.3): void {
  const g = site.g
  g.with({ mode: 'probe', cast: true }, () => {
    g.cyl(L.rust, [x, y, z], [x, y + h, z], r, r * 0.85, 12)
    for (let k = 1; k < h; k += 1.5) g.cyl(L.dark, [x, y + k, z], [x, y + k + 0.08, z], r * 1.08, r * 1.08, 12)
    g.cyl(L.dark, [x, y + h + 0.25, z], [x, y + h + 0.5, z], r * 1.5, 0.02, 12)
    for (const a of [0, 2.1, 4.2])
      g.cyl(
        L.dark,
        [x + Math.cos(a) * r * 0.8, y + h, z + Math.sin(a) * r * 0.8],
        [x + Math.cos(a) * r * 0.8, y + h + 0.3, z + Math.sin(a) * r * 0.8],
        0.02,
        0.02,
        4,
        false,
      )
  })
  site.ledge([x - r * 0.85, y, z - r * 0.85], [x + r * 0.85, y + h, z + r * 0.85], 'metal')
}

export function lattice(
  site: Site,
  x: number,
  y: number,
  z: number,
  h: number,
  w0: number,
  w1: number,
  look: Look = L.rust,
  thick = 0.06,
): void {
  const g = site.g
  const n = Math.max(2, Math.round(h / Math.max(1, (w0 + w1) * 0.6)))
  const c = (i: number, k: number): V => {
    const t = i / n
    const w = (w0 + (w1 - w0) * t) / 2
    const sx = k % 4 === 0 || k % 4 === 3 ? -1 : 1
    const sz = k % 4 < 2 ? -1 : 1
    return [x + sx * w, y + h * t, z + sz * w]
  }
  for (let k = 0; k < 4; k++) {
    g.beam(look, c(0, k), c(n, k), thick * 1.4)
    for (let i = 0; i < n; i++) {
      g.beam(look, c(i + 1, k), c(i + 1, k + 1), thick)
      g.beam(look, i % 2 ? c(i, k) : c(i, k + 1), i % 2 ? c(i + 1, k + 1) : c(i + 1, k), thick * 0.7)
    }
  }
}
