import type { Spawn, Team } from '../../src/sim/level.ts'
import { barriers, blastWall, car, crates, drums, fence, line, lowWall, rubble, sandbags, truck } from './cover.ts'
import { cell } from './decals.ts'
import { L } from './looks.ts'
import type { V } from './math.ts'
import { deadTree, rock, shrub, thicket } from './nature.ts'
import { cable, lattice } from './parts.ts'
import type { Site } from './site.ts'

const Q = Math.PI / 2
export const MAST: V = [7.5, 0, -6]
export const LANE = -2.5

function mast(site: Site): void {
  const g = site.g
  const [x, , z] = MAST
  site.made(
    'relay mast',
    'monument',
    MAST,
    0,
    [7, 26, 7],
    () => {
      g.with({ mode: 'map', density: 0.5, grime: 1 }, () => {
        g.lathe(
          L.concreteWarm,
          [0, 0, 0],
          [
            [3.6, 0],
            [3.6, 0.5],
            [3.4, 0.6],
          ],
          8,
        )
        g.lathe(
          L.trim,
          [0, 0, 0],
          [
            [3.4, 0.6],
            [2.2, 0.6],
          ],
          8,
        )
        g.lathe(
          L.concrete,
          [0, 0, 0],
          [
            [2.2, 0.6],
            [2.0, 1.6],
            [1.6, 1.8],
          ],
          8,
        )
        g.lathe(
          L.trim,
          [0, 0, 0],
          [
            [1.6, 1.8],
            [0.001, 1.8],
          ],
          8,
        )
      })
      site.solid([-3.2, 0, -1.6], [3.2, 0.6, 1.6], 'concrete')
      site.solid([-1.6, 0, -3.2], [1.6, 0.6, 3.2], 'concrete')
      site.solid([-2.4, 0, -2.4], [2.4, 0.6, 2.4], 'concrete')
      site.solid([-1.7, 0.6, -1.7], [1.7, 1.8, 1.7], 'concrete')
      site.solid([-0.9, 1.8, -0.9], [0.9, 14, 0.9], 'metal', 'move')
      g.with({ mode: 'probe', cast: true, grime: 0.4 }, () => {
        for (let i = 0; i < 4; i++)
          g.at([0, 0, 0], (i * Math.PI) / 2 + Math.PI / 4, () => {
            g.at([0, 0.6, 2.6], 0, () => g.beam(L.concreteWarm, [0, 0, 0], [0, 7.5, -1.9], 0.45, 0.6))
          })
        lattice(site, 0, 1.8, 0, 20, 2.0, 0.6, L.steel, 0.08)
        g.cyl(L.dark, [0, 1.8, 0], [0, 24, 0], 0.22, 0.12, 10)
        for (const [y, r] of [
          [9, 3.2],
          [13, 2.5],
          [17, 1.8],
          [21, 1.1],
        ]) {
          const ring: V[] = Array.from({ length: 33 }, (_, i) => [
            Math.cos((i / 32) * Math.PI * 2) * r,
            y,
            Math.sin((i / 32) * Math.PI * 2) * r,
          ])
          g.tube(L.rust, ring, 0.14, 8)
          g.tube(
            L.cyan,
            ring.map((p): V => [p[0] * 0.97, p[1] - 0.16, p[2] * 0.97]),
            0.05,
            6,
          )
          for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2
            g.beam(L.steel, [0, y - 1.2, 0], [Math.cos(a) * r, y, Math.sin(a) * r], 0.08)
            g.cyl(
              L.enamel,
              [Math.cos(a + 0.78) * r, y - 0.3, Math.sin(a + 0.78) * r],
              [Math.cos(a + 0.78) * r, y + 0.3, Math.sin(a + 0.78) * r],
              0.16,
              0.16,
              8,
            )
          }
        }
        g.cyl(L.steel, [0, 24, 0], [0, 30, 0], 0.1, 0.02, 6)
        g.lathe(
          L.cyan,
          [0, 23, 0],
          [
            [0.001, -0.5],
            [0.4, -0.25],
            [0.5, 0],
            [0.4, 0.25],
            [0.001, 0.5],
          ],
          12,
        )
        for (let i = 0; i < 3; i++) {
          const a = i * 2.094 + 0.5
          cable(site, [0, 18, 0], [Math.cos(a) * 3.3, 0.6, Math.sin(a) * 3.3], 0.05, 0.02)
        }
      })
      site.decal(cell('stripes'), [0, 0.3, 3.62], [1, 0, 0], 2.4, 0.22, 0.9)
      site.lamp('glow', [0, 4, 3], 0.8, [0.5, 0.9, 1], [0, -1, 0], 8)
    },
    'ground',
  )
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    site.spot('cover', [x + Math.cos(a) * 4.6, 0, z + Math.sin(a) * 4.6], [x, 0, z])
  }
}

function planter(site: Site, x: number, z: number, w: number, d: number): void {
  site.made(
    'planter',
    'cover',
    [x, 0, z],
    0,
    [w, 0.9, d],
    () => {
      const g = site.g
      g.with({ mode: 'map', density: 0.5, grime: 1 }, () => {
        g.box(L.concreteWarm, [-w / 2, 0, -d / 2], [w / 2, 0.85, d / 2], ['ny', 'py'])
        g.face(L.rubble, [-w / 2 + 0.2, 0.8, d / 2 - 0.2], [w - 0.4, 0, 0], [0, 0, -d + 0.4])
      })
      g.with({ mode: 'probe', cast: false }, () => {
        for (const s of [-1, 1]) {
          g.soft(
            L.trim,
            [-w / 2 - 0.05, 0.78, s * (d / 2 - 0.1) - 0.15],
            [w / 2 + 0.05, 0.92, s * (d / 2 - 0.1) + 0.15],
            0.02,
          )
          g.soft(
            L.trim,
            [s * (w / 2 - 0.1) - 0.15, 0.78, -d / 2 + 0.25],
            [s * (w / 2 - 0.1) + 0.15, 0.92, d / 2 - 0.25],
            0.02,
          )
        }
      })
      site.solid([-w / 2, 0, -d / 2], [w / 2, 0.9, d / 2], 'concrete')
    },
    'ground',
  )
  for (let i = 0; i < w * d * 0.6; i++)
    shrub(
      site,
      x + site.dice.range(-w / 2 + 0.4, w / 2 - 0.4),
      z + site.dice.range(-d / 2 + 0.4, d / 2 - 0.4),
      0.7,
      0.8,
    )
  site.spot('cover', [x, 0, z + d / 2 + 0.8], [x, 0, z - 10])
  site.spot('cover', [x, 0, z - d / 2 - 0.8], [x, 0, z + 10])
}

function kerbs(site: Site): void {
  const g = site.g
  g.with({ mode: 'probe', cast: false, grime: 0.8 }, () => {
    for (const s of [-1, 1])
      for (let z = -68; z < 68; z += 2) {
        if (z > -22 && z < 8) continue
        if (site.dice.chance(0.12)) continue
        g.with({ shade: site.dice.range(0.75, 1.05) }, () =>
          g.soft(L.trimDark, [s * 5.2 - 0.1, -0.02, z + 0.02], [s * 5.2 + 0.1, 0.1, z + 1.98], 0.02, ['ny']),
        )
      }
  })
}

function gate(site: Site): void {
  const g = site.g
  site.made(
    'boom gate',
    'gate',
    [-6.3, 0, 36.8],
    0,
    [0.5, 1.2, 0.5],
    () => {
      g.with({ mode: 'probe', cast: true }, () => {
        g.soft(L.yellow, [-0.2, 0, -0.2], [0.2, 1.15, 0.2], 0.03, ['ny'])
        g.at(
          [0, 1.0, 0],
          0,
          () => {
            for (let i = 0; i < 10; i++)
              g.box(i % 2 ? L.enamel : L.red, [i * 0.6, -0.05, -0.04], [i * 0.6 + 0.6, 0.05, 0.04])
            g.box(L.dark, [-0.9, -0.12, -0.1], [-0.3, 0.12, 0.1])
          },
          0,
          1.25,
        )
      })
      site.solid([-0.2, 0, -0.2], [0.2, 1.15, 0.2], 'metal')
    },
    'ground',
  )
}

function gantry(site: Site, z: number): void {
  const g = site.g
  site.thing('sign gantry', 'gate', [-7, 0, z - 0.3, 7, 7, z + 0.3], 'ground', () =>
    g.with({ mode: 'probe', cast: true, grime: 0.5 }, () => {
      for (const s of [-1, 1]) {
        g.box(L.trim, [s * 6.8 - 0.4, 0, z - 0.4], [s * 6.8 + 0.4, 0.6, z + 0.4], ['ny'])
        lattice(site, s * 6.8, 0.6, z, 6.2, 0.5, 0.5, L.steel, 0.05)
        site.solid([s * 6.8 - 0.4, 0, z - 0.4], [s * 6.8 + 0.4, 6.8, z + 0.4], 'metal')
      }
      for (const y of [5.6, 6.8]) for (const o of [-0.2, 0.2]) g.beam(L.steel, [-6.8, y, z + o], [6.8, y, z + o], 0.07)
      for (let i = 0; i < 12; i++)
        g.beam(L.steel, [-6.8 + i * 1.133, i % 2 ? 6.8 : 5.6, z], [-6.8 + (i + 1) * 1.133, i % 2 ? 5.6 : 6.8, z], 0.05)
      g.box(L.dark, [-3.2, 5.5, z + 0.25], [3.2, 6.9, z + 0.32])
      site.decal(cell('meridian'), [0, 6.2, z + 0.33], [1, 0, 0], 6.2, 1.16, 1)
      site.decal(cell('sector'), [0, 6.2, z + 0.24], [-1, 0, 0], 3.4, 1.27, 1)
    }),
  )
}

function spawns(site: Site): void {
  const side = (team: Team): void => {
    const s = team === 0 ? 1 : -1
    const yaw = team === 0 ? 0 : Math.PI
    for (const flank of [-1, 1]) {
      blastWall(site, flank * 24, s * 57, 0, 12, 3.4, flank < 0 ? 'sector' : 'meridian')
      blastWall(site, flank * 44, s * 58.5, flank * s * 0.25, 8, 3.4, 'b4')
      blastWall(site, flank * 13.5, s * 61, Q - flank * s * 0.5, 4, 3.4)
      for (let i = 0; i < 5; i++) {
        const sp: Spawn = { at: [flank * (18 + i * 7), 0, s * (63 + (i % 2) * 2.5)], yaw, team }
        site.spawns.push(sp)
      }
    }
  }
  side(0)
  side(1)
}

export function clear(site: Site, x: number, z: number, m: number): boolean {
  if (site.groups.some((b) => x > b[0] - m && x < b[3] + m && z > b[2] - m && z < b[5] + m)) return false
  if (site.keep.some((b) => x > b[0] - m && x < b[3] + m && z > b[2] - m && z < b[5] + m)) return false
  return !site.solids.some((s) => {
    if (s.c[1] - s.h[1] > 1.5) return false
    const r = Math.max(s.h[0], s.h[2])
    if (Math.abs(x - s.c[0]) > r * 1.5 + m || Math.abs(z - s.c[2]) > r * 1.5 + m) return false
    const c = Math.cos(s.yaw)
    const n = Math.sin(s.yaw)
    const dx = x - s.c[0]
    const dz = z - s.c[2]
    return Math.abs(dx * c - dz * n) < s.h[0] + m && Math.abs(dx * n + dz * c) < s.h[2] + m
  })
}

export function grounds(site: Site): void {
  site.paint.push(
    { kind: 'road', box: [-5.2, -200, 5.2, 200] },
    { kind: 'pave', box: [-15, -21, 17, 7] },
    { kind: 'yard', box: [5, -46, 30, -24] },
    { kind: 'yard', box: [5, 20, 10, 36] },
    { kind: 'path', box: [-11, 18.5, -5, 21.5] },
    { kind: 'path', box: [-9, 38.5, -5, 40.5] },
    { kind: 'path', box: [-12.5, -44, -5, -41] },
    { kind: 'path', box: [17, 12.5, 41, 15.5] },
    { kind: 'path', box: [24, 4, 27, 14] },
    { kind: 'path', box: [-40, -60, -36, 60] },
    { kind: 'path', box: [36, -60, 39.5, 60] },
    { kind: 'path', box: [-40, -28, 40, -25] },
    { kind: 'path', box: [-40, 50, 40, 53] },
  )
  mast(site)
  kerbs(site)
  gate(site)
  gantry(site, -50)
  spawns(site)

  planter(site, -9.5, -14, 2.2, 5)
  planter(site, -9.5, 2.5, 2.2, 4)
  planter(site, 12.5, 3.5, 4, 2)
  planter(site, 12, -17, 4, 2)

  barriers(site, 3.4, 42, 0.15, 2)
  sandbags(site, -7.4, 32.5, 0.3, 5)
  car(site, 3.6, 33, 0.25)
  barriers(site, 3.3, 22, -0.2, 2)
  crates(site, -7.5, 13, 0.2)
  sandbags(site, 6.5, 13, -0.3, 6)
  lowWall(site, 1.5, 4.5, 0.1, 4)
  barriers(site, 2, -15, 0.25, 3)
  sandbags(site, -8, -5, Q, 5)
  crates(site, 13.5, -8, Q + 0.2)
  lowWall(site, -8.5, -24, 0, 5)
  truck(site, 3.4, -27, 0.35)
  barriers(site, -6.5, -30, -0.3, 2)
  sandbags(site, 3, -40, 0.1, 6)
  crates(site, -7.5, -48, 0.4, true)
  barriers(site, 3.5, -55, 0.2, 2)
  sandbags(site, 3.5, 55, -0.2, 5)
  drums(site, 10, -23)
  drums(site, 28, -26)
  drums(site, -9, 47.5)

  truck(site, -31, 33, 1.9, L.olive)
  car(site, -44, 8, 1.2)
  crates(site, -30, 12, 0.3, true)
  sandbags(site, -38, 40, 0.2, 6)
  lowWall(site, -46, 24, 0.4, 6, 1.2, L.brick)
  barriers(site, -37, -2, 0.1, 3)
  crates(site, -45, -14, 1.2)
  sandbags(site, -37, -22, -0.2, 6)
  lowWall(site, -48, -32, -0.3, 6, 1.2)
  drums(site, -31, -30)
  truck(site, -40, -46, 2.6)
  barriers(site, -52, 44, 0.6, 2)
  crates(site, -55, -4, 0.5, true)

  car(site, 31, 40, -0.5)
  sandbags(site, 38, 30, 0.1, 6)
  crates(site, 30, 20, 0.8)
  lowWall(site, 46, 34, -0.2, 6, 1.2, L.brick)
  barriers(site, 38, 2, -0.2, 3)
  crates(site, 46, -6, 0.3, true)
  sandbags(site, 38, -16, 0.3, 6)
  truck(site, 45, -26, 0.6, L.grey)
  lowWall(site, 36, -36, 0.2, 5)
  drums(site, 31, -42)
  barriers(site, 44, -44, -0.4, 3)
  crates(site, 54, -14, 1.0)
  sandbags(site, 22, 46, 0.2, 5)
  crates(site, 56, 24, 0.2)
  lowWall(site, -22, 50, 0.1, 5)

  const hazards: [number, number, 'tank' | 'barrel'][] = [
    [5.9, 43.2, 'barrel'],
    [-9.2, 13.6, 'tank'],
    [8.8, 12.2, 'barrel'],
    [4.8, -15.8, 'barrel'],
    [15.2, -10.2, 'tank'],
    [-9.8, -30.8, 'barrel'],
    [5.4, -41, 'tank'],
    [-35.5, 41, 'barrel'],
    [-34.2, -1.5, 'tank'],
    [40.5, 30.8, 'barrel'],
    [40.6, -15.2, 'tank'],
    [29.5, -27.5, 'barrel'],
  ]
  for (const [x, z, k] of hazards) site.hazard(k, [x, 0, z])

  const pools: [number, number, number, number][] = [
    [-1.2, 44, 2.2, 3.4],
    [-2.5, 36, 1.8, 2.6],
    [0, 27, 2.6, 3.5],
    [-3, 17, 1.6, 2.4],
    [1, 9, 2.4, 2.2],
    [-4, -2, 3, 2.4],
    [-1, -10, 2.2, 3],
    [11, -1, 1.8, 2.2],
    [-3, -20, 2.2, 2.8],
    [-2, -32, 2.4, 3.4],
    [0, -46, 2.6, 3],
    [0.5, 60, 2, 2.6],
    [8, -36, 1.6, 2.4],
    [-38, 18, 1.8, 3],
    [37.5, -8, 1.6, 2.8],
    [-20, -26.5, 3, 1.3],
    [20, 51.5, 3, 1.3],
    [-38, -36, 1.8, 2.6],
    [37.5, 44, 1.6, 2.4],
    [30, 14, 2.4, 1.2],
    [-10, -9, 1.5, 2],
    [6, 0, 1.6, 1.4],
  ]
  for (const [x, z, rx, rz] of pools) site.puddles.push({ x, z, rx, rz })

  line(
    site,
    [
      [-7.2, 66],
      [-7.2, 50],
      [-8.6, 35.5],
      [-9.6, 24],
      [-9.6, 8.5],
    ],
    [1, 3],
  )
  line(
    site,
    [
      [7.6, -21],
      [7.8, -31.5],
      [7.8, -47],
      [7.6, -64],
    ],
    [1, 2],
    Math.PI,
  )
  line(
    site,
    [
      [-42.5, 50],
      [-42.5, 28],
      [-42.5, 4],
      [-42.5, -20],
      [-42.5, -40],
    ],
    [2],
  )
  line(
    site,
    [
      [41.5, 52],
      [41.5, 26],
      [34.8, 8],
      [41.5, -12],
      [41.5, -34],
      [41.5, -54],
    ],
    [1, 4],
    Math.PI,
  )
  cable(site, [-9.6, 6.8, 24], [10, 3.6, 22], 1.2)
  cable(site, [-9.6, 6.9, 24], [10, 3.7, 30], 1.4)
  cable(site, [-7.2, 6.8, 50], [-9, 3.6, 43], 0.4)
  cable(site, [7.8, 6.8, -31.5], [10, 4.6, -31], 0.3)
  cable(site, [7.8, 6.8, -47], [-12.5, 3.8, -44], 1.3)
  cable(site, [41.5, 6.8, 26], [41, 3.4, 17.5], 0.5)

  for (const [x, z] of [
    [-10.6, 11],
    [9.6, 34.8],
    [26.5, -30],
    [-14.6, -19.5],
    [16.6, 3],
  ] as [number, number][])
    site.put('utility', [x, 0, z], x < 0 ? Q : -Q)
  for (const [x, z, r] of [
    [-20, 5, 1.6],
    [28, 22, 1.4],
    [-28, -32, 2],
    [8, 40, 1],
    [-50, 14, 2.2],
    [52, -36, 2],
    [14, -50, 1.5],
    [-6.5, 26, 0.8],
    [20, 10, 1.2],
  ] as V[])
    rubble(site, x, z, r, r * 0.3, r > 1.8)

  for (const [x, z, h] of [
    [-28, 38, 7],
    [30, 48, 6],
    [-52, -22, 8],
    [58, 4, 7],
    [26, -54, 6.5],
    [-58, 34, 7],
    [60, 44, 8],
    [-30, -52, 6],
    [56, -52, 7],
    [12, 16, 5.5],
  ] as V[])
    deadTree(site, x, z, h)
  const rocks: [string, number, number, number][] = [
    ['boulder', -58, 18, 1.4],
    ['boulder2', -61, 14, 1.2],
    ['stone2', -55, 15, 1.3],
    ['boulder2', 60, -6, 1.5],
    ['boulder', 62, -2, 1.1],
    ['boulder', -60, -40, 1.6],
    ['stone', -57, -37, 1.5],
    ['boulder2', 60, 36, 1.3],
    ['boulder', 50, 54, 1.0],
    ['stone2', -50, 52, 1.4],
    ['boulder2', -33, 44, 0.9],
    ['boulder', 33, -50, 0.9],
    ['stone2', 52, -20, 1.5],
    ['boulder', -52, -52, 1.2],
    ['stone', 14, 42, 1.4],
    ['stone2', -28, 5, 1.0],
    ['boulder2', 64, -44, 1.6],
    ['stone', -62, 0, 1.6],
    ['stone2', 24, 40, 1.1],
  ]
  for (const [p, x, z, s] of rocks) rock(site, p, x, z, s)

  const E = 70
  for (const [a, b] of [
    [
      [-E, -E],
      [-8, -E],
    ],
    [
      [8, -E],
      [E, -E],
    ],
    [
      [E, -E],
      [E, E],
    ],
    [
      [E, E],
      [8, E],
    ],
    [
      [-8, E],
      [-E, E],
    ],
    [
      [-E, E],
      [-E, -E],
    ],
  ] as [[number, number], [number, number]][])
    fence(site, a, b, false)
  const perimeter = site.spots.length
  for (const s of [-1, 1]) {
    site.turned([0, 10, s * (E + 0.5)], [E + 1, 10, 0.5], 0, 'concrete', 'move')
    site.turned([s * (E + 0.5), 10, 0], [0.5, 10, E + 1], 0, 'concrete', 'move')
    barriers(site, -3.4, s * 68.5, 0, 2)
    barriers(site, 3.4, s * 68.5, 0, 2)
  }
  site.spots.splice(perimeter)

  const paved = (x: number, z: number): boolean =>
    site.paint.some(
      (p) => p.kind !== 'path' && x > p.box[0] - 0.5 && x < p.box[2] + 0.5 && z > p.box[1] - 0.5 && z < p.box[3] + 0.5,
    )
  const ok = (x: number, z: number): boolean =>
    Math.abs(x) < 69 && Math.abs(z) < 69 && !paved(x, z) && clear(site, x, z, 0.4)
  for (let i = 0; i < 160; i++) {
    const x = site.dice.range(-68, 68)
    const z = site.dice.range(-68, 68)
    const edge = Math.max(Math.abs(x), Math.abs(z))
    if (edge < 45 && site.dice.chance(0.6)) continue
    thicket(site, x, z, 4, 9, ok)
  }
  for (const b of site.groups)
    for (let i = 0; i < 26; i++) {
      const t = site.dice.next()
      const k = site.dice.int(4)
      const x = k < 2 ? b[0] + (b[3] - b[0]) * t : k === 2 ? b[0] - 0.5 : b[3] + 0.5
      const z = k >= 2 ? b[2] + (b[5] - b[2]) * t : k === 0 ? b[2] - 0.5 : b[5] + 0.5
      if (ok(x, z) && site.dice.chance(0.6)) shrub(site, x, z, 0.6)
    }
  for (let i = 0; i < 40; i++) {
    const x = site.dice.range(-66, 66)
    const z = site.dice.range(-66, 66)
    if (Math.abs(x) > 28 && ok(x, z))
      site.put(i % 3 ? 'stone' : 'branches', [x, i % 3 ? -0.08 : 0, z], site.dice.range(0, 6), {
        scale: site.dice.range(0.4, 0.8),
        solid: false,
      })
  }
}
