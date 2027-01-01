import { cell } from './decals.ts'
import { pallet } from './furniture.ts'
import { L } from './looks.ts'
import type { Look } from './looks.ts'
import { fbm, noise } from './math.ts'
import type { V } from './math.ts'
import { cable } from './parts.ts'
import { offset } from './site.ts'
import type { Site } from './site.ts'
import { lorry } from './vehicle.ts'
import { crate, mast, sack } from './vehicle-yard.ts'

function bag(site: Site, c: V, yaw: number, load: number, l = 0.66, w = 0.4, h = 0.2): void {
  const g = site.g
  const d = site.dice
  const seed = d.range(0, 50)
  g.with({ shade: d.range(0.7, 1.1) * (0.75 + 0.25 * Math.min(1, c[1] / 0.8)) }, () =>
    g.at(c, yaw, () => sack(g, seed, l, w, h, load), d.range(-0.05, 0.05), d.range(-0.06, 0.06)),
  )
}

function stack(site: Site, w: number, h: number, d: number): void {
  const shade = site.dice.range(0.8, 1.2)
  const at = site.g.world([0, 0, 0])
  const seed = Math.round(Math.abs(at[0] * 977 + at[1] * 313 + at[2] * 571)) + 3
  site.g.with({ shade }, () => {
    const military = crate(site.g, w, h, d, seed)
    if (!military) return
    for (const s of [-1, 1])
      site.decal(cell('b4'), [0, h * 0.32, s * (d / 2 - 0.02)], [s, 0, 0], w * 0.42, w * 0.18, 0.8)
  })
}

export function coverSpots(site: Site, at: V, yaw: number, depth: number, both = true): void {
  for (const s of both ? [1, -1] : [1]) {
    const p = offset(at, yaw, [0, 0, s * (depth / 2 + 0.75)])
    site.spot('cover', p, offset(at, yaw, [0, 0, -s * 10]))
  }
}

export function sandbags(site: Site, x: number, z: number, yaw: number, n = 5, rows = 7, y = 0, bend = 0.25): void {
  const l = n * 0.58
  const h = rows * 0.155
  const at: V = [x, y, z]
  site.made(
    'sandbags',
    'cover',
    at,
    yaw,
    [l, h, 0.7 + bend],
    () =>
      site.g.with({ mode: 'probe', cast: true, grime: 0.3, base: y }, () => {
        for (let r = 0; r < rows; r++) {
          const layers = r < rows - 2 ? [-0.17, 0.17] : [0]
          const count = n - (r === rows - 1 ? 1 : 0)
          for (const o of layers)
            for (let i = 0; i < count; i++) {
              const t = (i + 0.5 + (r % 2 ? 0.25 : -0.1)) / count - 0.5
              const px = t * (count * 0.58) + site.dice.range(-0.03, 0.03)
              const pz = o * (1 - r * 0.04) + bend * (t * t * 4) + site.dice.range(-0.03, 0.03)
              bag(
                site,
                [px, r * 0.155 - 0.02, pz],
                -t * bend * 1.2 + site.dice.range(-0.12, 0.12),
                r < rows - 1 ? 1 : 0,
              )
            }
        }
        site.g.with({ shade: 0.4 }, () =>
          site.g.box(L.sack, [-l / 2 + 0.4, 0, -0.1], [l / 2 - 0.4, h - 0.45, 0.15], ['ny']),
        )
        site.solid([-l / 2, 0, -0.33], [l / 2, h, 0.33 + bend * 0.5], 'sand')
      }),
    y > 0 ? 'floor' : 'ground',
  )
  if (y === 0) coverSpots(site, at, yaw, 0.9)
}

export function barriers(site: Site, x: number, z: number, yaw: number, n = 2): void {
  for (let i = 0; i < n; i++) {
    const p = offset([x, 0, z], yaw, [(i - (n - 1) / 2) * 1.65, 0, site.dice.range(-0.05, 0.05)])
    site.put('barrier', p, yaw + site.dice.range(-0.06, 0.06), { solid: 'concrete', shrink: 0.97 })
  }
  coverSpots(site, [x, 0, z], yaw, 0.5)
}

export function lowWall(
  site: Site,
  x: number,
  z: number,
  yaw: number,
  l: number,
  h = 1.1,
  look: Look = L.concrete,
): void {
  site.made(
    'low wall',
    'cover',
    [x, 0, z],
    yaw,
    [l, h, 0.4],
    () => {
      const g = site.g
      g.with({ mode: 'map', density: 0.5, grime: 1, base: 0 }, () =>
        g.box(look, [-l / 2, 0, -0.18], [l / 2, h - 0.08, 0.18], ['ny', 'py']),
      )
      g.with({ mode: 'probe', cast: false }, () => {
        g.soft(L.trim, [-l / 2 - 0.04, h - 0.08, -0.23], [l / 2 + 0.04, h, 0.23], 0.02)
        g.box(L.trimDark, [-l / 2 - 0.03, 0, -0.21], [l / 2 + 0.03, 0.2, 0.21], ['ny'])
      })
      site.solid([-l / 2, 0, -0.2], [l / 2, h, 0.2], look.surface)
      if (l > 3) site.decal(cell('grime'), [0, 0.45, 0.185], [1, 0, 0], Math.min(l, 3), 0.9, 0.6)
    },
    'ground',
  )
  coverSpots(site, [x, 0, z], yaw, 0.4)
}

export function blastWall(site: Site, x: number, z: number, yaw: number, n: number, h = 3.2, sign?: string): void {
  const seg = 1.5
  const l = n * seg
  site.made(
    'blast wall',
    'wall',
    [x, 0, z],
    yaw,
    [l, h, 1.0],
    () => {
      const g = site.g
      for (let i = 0; i < n; i++) {
        const a = -l / 2 + i * seg
        const hh = h + site.dice.range(-0.06, 0.06)
        g.with({ mode: 'map', density: 0.4, grime: 1, base: 0, shade: site.dice.range(0.85, 1.1) }, () =>
          g.at([a + 0.01, 0, 0], Math.PI / 2, () =>
            g.prism(
              L.concrete,
              [
                [-0.5, 0],
                [0.5, 0],
                [0.5, 0.25],
                [0.15, 0.8],
                [0.15, hh],
                [-0.15, hh],
                [-0.15, 0.8],
                [-0.5, 0.25],
              ],
              seg - 0.02,
            ),
          ),
        )
      }
      site.solid([-l / 2, 0, -0.2], [l / 2, h, 0.2], 'concrete')
      site.solid([-l / 2, 0, -0.45], [l / 2, 0.5, 0.45], 'concrete')
      if (sign) {
        site.decal(cell(sign), [0, 2.0, 0.16], [1, 0, 0], 2.6, 2.6 * (sign === 'meridian' ? 0.1875 : 0.375), 0.85)
        site.decal(cell(sign), [0, 2.0, -0.16], [-1, 0, 0], 2.6, 2.6 * (sign === 'meridian' ? 0.1875 : 0.375), 0.85)
      }
      for (let i = 0; i < n; i += 2)
        site.decal(cell('leak1'), [-l / 2 + (i + 0.5) * seg, h - 0.9, 0.158], [1, 0, 0], 1.0, 1.7, 0.6)
    },
    'ground',
  )
}

export function crates(site: Site, x: number, z: number, yaw: number, tall = false): void {
  const d = site.dice
  site.made(
    'crate stack',
    'cover',
    [x, 0, z],
    yaw,
    [2.6, tall ? 2.1 : 1.2, 1.3],
    () =>
      site.g.with({ mode: 'probe', cast: true, grime: 0.3 }, () => {
        site.g.at([-0.65, 0, 0], d.range(-0.08, 0.08), () => {
          stack(site, 1.2, 1.1, 1.2)
          if (tall) site.g.at([0.05, 1.1, 0], d.range(-0.3, 0.3), () => stack(site, 0.95, 0.95, 0.95))
        })
        site.solid([-1.25, 0, -0.6], [-0.05, tall ? 2.05 : 1.1, 0.6], 'wood')
        site.g.at([0.65, 0, 0.05], 0, () => pallet(site, 1.2, 1.1))
        site.solid([0.05, 0, -0.5], [1.25, 1.05, 0.6], 'wood')
      }),
    'ground',
  )
  const t = site.things[site.things.length - 1]
  for (let i = 0; i < 2; i++)
    for (const o of [-0.24, 0.3])
      site.put(
        'crate',
        offset([x, 0, z], yaw, [0.65, 0.13 + i * site.top('crate') * 0.95, o]),
        yaw + d.range(-0.05, 0.05),
        { on: t, scale: 0.95 },
      )
  coverSpots(site, [x, 0, z], yaw, 1.3)
}

export function drums(site: Site, x: number, z: number): void {
  const spots: [number, number][] = [
    [0, 0],
    [0.7, 0.1],
    [0.3, 0.65],
    [-0.4, 0.6],
  ]
  const n = 3 + site.dice.int(2)
  for (let i = 0; i < n; i++)
    site.put('drum', [x + spots[i][0], 0, z + spots[i][1]], site.dice.range(0, 6), {
      solid: 'metal',
      tint: site.dice.pick<V>([
        [1, 1, 1],
        [1.3, 0.9, 0.7],
        [0.9, 1.1, 0.8],
      ]),
    })
  site.spot('cover', [x + 0.1, 0, z + 1.8], [x, 0, z - 10])
}

export function car(site: Site, x: number, z: number, yaw: number): void {
  site.put('car', [x, 0, z], yaw, { solid: 'metal', shrink: 0.95 })
  for (const s of [-1, 1])
    site.spot('cover', offset([x, 0, z], yaw, [s * 1.7, 0, 0.3]), offset([x, 0, z], yaw, [-s * 10, 0, 0]))
}

export function truck(site: Site, x: number, z: number, yaw: number, paint: Look = L.olive): void {
  site.made(
    'wrecked truck',
    'vehicle',
    [x, 0, z],
    yaw,
    [2.5, 2.9, 7.2],
    () => {
      site.dice.range(0.8, 1.2)
      site.g.with({ mode: 'probe', cast: true, grime: 0.35, base: 0 }, () =>
        lorry(site.g, paint, Math.round(Math.abs(x * 131 + z * 71)) + 7),
      )
      site.solid([-1.2, 0.3, -3.7], [1.2, 1.75, 3.6], 'metal')
      site.solid([-1.1, 1.75, -2.8], [1.1, 2.6, -1.2], 'metal')
      site.solid([-1.2, 0, -3.0], [1.2, 0.3, 3.0], 'metal', 'move')
    },
    'ground',
  )
  for (const s of [-1, 1])
    for (const o of [-1.5, 1.8])
      site.spot('cover', offset([x, 0, z], yaw, [s * 2.1, 0, o]), offset([x, 0, z], yaw, [-s * 10, 0, o]))
}

export function chunk(site: Site, look: Look, c: V, s: number): void {
  const d = site.dice
  const seed = d.range(0, 90)
  const sx = d.range(0.8, 1.6)
  const sy = d.range(0.4, 0.8)
  site.g.with({ shade: d.range(0.6, 1.0) }, () =>
    site.g.at(c, d.range(0, 6.28), () =>
      site.g.grid(
        look,
        6,
        3,
        (u, v) => {
          const a = -u * Math.PI * 2
          const b = (v - 0.5) * Math.PI
          const k = s * (0.7 + 0.6 * noise(Math.cos(a) * 1.7 + seed, Math.sin(a) * 1.7 + v * 2.5))
          const r = Math.pow(Math.cos(b), 0.6) * k
          return [Math.cos(a) * r * sx, Math.sin(b) * k * sy, Math.sin(a) * r]
        },
        [s * 4, s * 2],
        true,
      ),
    ),
  )
}

export function rubble(site: Site, x: number, z: number, r: number, h = 0.5, solid = false): void {
  const seed = site.dice.int(1000)
  const draw = (): void =>
    site.g.with({ mode: 'probe', cast: solid, grime: 0.3 }, () => {
      const mound = (px: number, pz: number): number => {
        const d = Math.hypot(px, pz) + (fbm(px * 1.5 + seed, pz * 1.5, seed) - 0.5) * 0.6
        const k = Math.max(0, 1 - d)
        return k > 0 ? h * Math.pow(k, 1.1) * (0.6 + 0.8 * fbm(px * 3 + seed, pz * 3, seed)) - 0.04 : -0.06
      }
      site.g.with({ shade: 0.8 }, () =>
        site.g.grid(
          L.rubble,
          14,
          14,
          (u, v) => [(u - 0.5) * 2.6 * r, mound((u - 0.5) * 2.6, (0.5 - v) * 2.6), (0.5 - v) * 2.6 * r],
          [r * 2.6, r * 2.6],
        ),
      )
      const n = Math.round(10 + r * 16)
      for (let i = 0; i < n; i++) {
        const a = site.dice.range(0, 6.28)
        const d = Math.sqrt(site.dice.next()) * 1.25
        const s = site.dice.range(0.04, 0.16) * (0.7 + r * 0.4)
        const px = Math.cos(a) * d
        const pz = Math.sin(a) * d
        chunk(
          site,
          site.dice.pick([L.trim, L.concrete, L.brick, L.trimDark, L.concrete]),
          [px * r, Math.max(0, mound(px, pz)), pz * r],
          s,
        )
      }
    })
  if (solid)
    site.made(
      'rubble heap',
      'cover',
      [x, 0, z],
      0,
      [r * 1.4, h, r * 1.4],
      () => {
        draw()
        site.solid([-r * 0.5, 0, -r * 0.5], [r * 0.5, h * 0.8, r * 0.5], 'stone')
      },
      'ground',
    )
  else site.g.at([x, 0, z], 0, draw)
}

export function pole(site: Site, x: number, z: number, yaw: number, lamp = false): V[] {
  const h = 7.5
  site.made(
    'power pole',
    'pole',
    [x, 0, z],
    yaw,
    [0.3, h, 0.3],
    () => {
      const g = site.g
      g.with({ mode: 'probe', cast: true, grime: 0.5 }, () => {
        mast(g, h, lamp, site.dice.chance(0.4), Math.round(Math.abs(x * 613 + z * 271)) + 5)
      })
      site.solid([-0.14, 0, -0.14], [0.14, h, 0.14], 'wood')
      if (lamp) site.lamp('hang', [1.7, 5.5, 0], 1.5, [1, 0.68, 0.38], [0, -1, 0], 12)
    },
    'ground',
  )
  return [-0.85, -0.35, 0.35, 0.85].map((o) => offset([x, 0, z], yaw, [o, h - 0.33, 0]))
}

export function line(site: Site, pts: [number, number][], lamps: number[] = [], yaw = 0): void {
  let prev: V[] | null = null
  pts.forEach(([x, z], i) => {
    const now = pole(site, x, z, yaw, lamps.includes(i))
    if (prev) {
      const p = prev
      const d = Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1])
      now.forEach((q, k) => cable(site, p[k], q, d * 0.035 + k * 0.05))
    }
    prev = now
  })
}

export function fence(site: Site, a: [number, number], b: [number, number], solid = true): void {
  const g = site.g
  const l = Math.hypot(b[0] - a[0], b[1] - a[1])
  const yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0])
  const n = Math.max(1, Math.round(l / 3))
  const seg = l / n
  g.at([a[0], 0, a[1]], yaw, () => {
    g.with({ mode: 'probe', cast: false, grime: 0.6 }, () => {
      for (let i = 0; i <= n; i++) {
        g.box(L.trim, [i * seg - 0.08, 0, -0.08], [i * seg + 0.08, 2.6, 0.08], ['ny'])
        g.beam(L.dark, [i * seg, 2.6, 0], [i * seg, 3.0, 0.3], 0.04)
      }
      for (const y of [0.3, 1.4, 2.5]) g.box(L.steel, [0, y, -0.015], [l, y + 0.03, 0.015])
      for (const k of [0.33, 0.66, 1]) g.box(L.dark, [0, 2.6 + k * 0.4, k * 0.3], [l, 2.615 + k * 0.4, k * 0.3 + 0.015])
    })
    for (let i = 0; i < n; i++) {
      const c = g.world([(i + 0.5) * seg, 0.15, 0])
      site.leaves.push({ at: c, w: seg, h: 2.4, yaw: yaw + 0, cell: 3, tint: [1, 1, 1] })
    }
    if (solid) site.solid([0, 0, -0.1], [l, 3, 0.1], 'metal', 'move')
  })
}
