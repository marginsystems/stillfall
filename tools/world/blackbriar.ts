import { trail } from '../../src/sim/trails.ts'
import type { Built } from './building.ts'
import { barriers, blastWall, crates, drums, fence, line, lowWall, sandbags, truck } from './cover.ts'
import { clear } from './grounds.ts'
import { L } from './looks.ts'
import { Dice, round, yawTo } from './math.ts'
import type { V } from './math.ts'
import { rock } from './nature.ts'
import { flightLength, landing, railing, stairs, tubeLight } from './parts.ts'
import type { Site } from './site.ts'
import { guard, radio, works } from './town.ts'

function receiver(site: Site): void {
  const g = site.g
  g.with({ mode: 'probe', cast: true }, () => {
    g.beam(L.red, [0, 9, -1], [0, 14, 2.7], 0.4)
    g.beam(L.red, [0, 17, -1], [0, 14, 2.7], 0.38)
    g.cyl(L.dark, [-1.1, 14, 2.7], [1.1, 14, 2.7], 0.61, 0.61, 16)
    g.at(
      [0, 14, 3.45],
      -0.28,
      () => {
        const curve: [number, number][] = Array.from({ length: 10 }, (_, i) => {
          const r = 0.22 + i * 0.56
          return [r, r * r * 0.073]
        })
        const rim = curve[curve.length - 1]
        g.lathe(L.iron, [0, -0.09, 0], curve, 56)
        g.lathe(L.enamel, [0, 0, 0], curve.reverse(), 56)
        g.lathe(L.red, [0, 0, 0], [[rim[0], rim[1] - 0.18], rim, [rim[0] - 0.17, rim[1]]], 56)
        for (let i = 0; i < 16; i++) {
          g.at([0, 0, 0], (i * Math.PI) / 8, () => {
            g.beam(L.red, [0, -0.58, 0], [rim[0], rim[1] - 0.09, 0], 0.12)
            if (i % 4 === 0) g.beam(L.dark, [4.8, 1.68, 0], [0, 3.45, 0], 0.075)
          })
        }
        g.cyl(L.dark, [0, -0.75, 0], [0, 0.25, 0], 0.7, 0.3, 16)
        g.cyl(L.red, [0, 3.17, 0], [0, 3.8, 0], 0.4, 0.23, 16)
        g.cyl(L.beacon, [0, 3.8, 0], [0, 3.98, 0], 0.13, 0.13, 12)
      },
      1.02,
    )
  })
}

function crossing(site: Site): void {
  const h = 3.6
  const z = flightLength(h) + 1.7
  landing(site, [4, h - 0.29, -1.7], [25, h, 1.7], L.slab, false)
  for (const side of [-1, 1]) {
    const x = side > 0 ? 5.5 : 23.5
    stairs(site, { at: [x, 0, z * side], yaw: side > 0 ? 0 : Math.PI, rise: h, width: 2.7 })
    const edge = side * 1.64
    railing(site, [side > 0 ? 7 : 4, h, edge], [side > 0 ? 25 : 22, h, edge], 1, L.yellow)
    if (side > 0) for (const col of [4, 25]) railing(site, [col, h, -1.64], [col, h, 1.64], 1, L.yellow)
    site.g.with({ mode: 'map', density: 0.6 }, () => {
      site.wall(L.red, [4, 2.93, edge - 0.085], [25, 3.34, edge + 0.085])
      for (const col of [7.6, 21.4]) {
        site.wall(L.board, [col - 0.4, 0, edge - 0.34], [col + 0.4, 2.93, edge + 0.34])
        site.g.box(L.yellow, [col - 0.41, 0.5, edge - 0.35], [col + 0.41, 0.82, edge + 0.35])
      }
      site.wall(L.teal, [13, h, edge - 0.09], [16, h + 1.04, edge + 0.09])
    })
    site.spot('perch', [14.5, h, side * 0.8], [8, 0, side * 40])
  }
  site.g.with({ mode: 'probe' }, () => tubeLight(site, 14.5, 3.31, 0, 1.3))
}

function shelter(site: Site, s: number): void {
  for (const flank of [-1, 1]) {
    const center = flank * 23
    blastWall(site, center, s * 56, 0, 15, 3.1, flank < 0 ? 'sector' : 'b4')
    for (let i = -2; i <= 2; i++) {
      const at: V = [center + i * 3, 0, s * (62 + (i % 2) * 1.7)]
      site.spawns.push({ at, yaw: yawTo(at, [center + flank * (i > 0 ? 13 : -13), 0, s * 52]), team: s > 0 ? 0 : 1 })
    }
    sandbags(site, flank * 11, s * 44, s * flank * 0.55, 6)
    crates(site, flank * 32, s * 47, -s * flank * 0.26, flank === s)
    site.spot('roam', [flank * 36, 0, s * 39], [0, 0, 0])
    site.spot('roam', [flank * 46, 0, s * 24], [0, 0, 0])
    site.spot('roam', [flank * 18, 0, s * 12], [0, 0, 0])
    site.spot('roam', [flank * 47, 0, s * 6], [0, 0, 0])
  }
  for (const t of [-1, 1]) fence(site, [70 * s, 70 * t], [70 * t, -70 * s], false)
  lowWall(site, s * 7, s * 25, -0.42, 6.3, 1.16, L.board)
  barriers(site, -s * 6, s * 17, 0.42, 3)
  sandbags(site, s * 26, s * 13, -0.67, 7, 6)
  sandbags(site, -s * 24, s * 30, 0.16, 5, 7)
  truck(site, s * 15, s * 32, 0.42, s > 0 ? L.red : L.teal)
  crates(site, s * 11, s * 29, 0.53)
  drums(site, -s * 13, s * 36)
  site.hazard('tank', [s * 18.7, 0, s * 31])
  site.hazard('barrel', [-s * 11, 0, s * 35])
  site.puddles.push({ x: s * 2, z: s * 32, rx: 3.2, rz: 5.1 }, { x: s * 45, z: s * 5, rx: 2.8, rz: 1.9 })
  for (const [x, z] of [
    [2, 45],
    [1, 20],
    [18, 19],
    [44, 12],
    [31, 4],
    [-13, 28],
    [-36, 32],
    [-46, 1],
  ]) {
    site.spot('roam', [s * x, 0, s * z], [0, 0, 0])
  }
}

function copses(site: Site): V[] {
  const oaks: V[] = []
  const d = new Dice(2373)
  const dry = (x: number, z: number): boolean =>
    site.puddles.every((p) => Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz) > 1.65)
  const free = (x: number, z: number): boolean =>
    dry(x, z) && Math.hypot(x - 49, z - 16) > 4 && Math.hypot(x + 49, z + 16) > 4
  for (let i = 0; i < 1800 && oaks.length < 182; i++) {
    const x = round(d.range(-79, 79))
    const z = round(d.range(-79, 79))
    const edge = Math.max(Math.abs(x), Math.abs(z))
    if ((Math.abs(x) < 24 && Math.abs(z) < 16) || (edge < 34 && d.chance(0.78))) continue
    if ((Math.abs(z) > 52 && Math.abs(x) < 37) || Math.abs(edge - 70) < 1.4) continue
    if (!free(x, z) || trail(x, z) < 1.7 || !clear(site, x, z, 2.4)) continue
    if (site.groups.some((b) => x > b[0] - 5 && x < b[3] + 5 && z > b[2] - 5 && z < b[5] + 5)) continue
    if (oaks.some(([a, , b]) => (a - x) ** 2 + (b - z) ** 2 < 51)) continue
    oaks.push([x, 0, z])
    if (edge < 70) site.turned([x, 4, z], [0.43, 4, 0.43], 0, 'wood')
  }
  for (const [x, z] of [
    [-44, 10],
    [43, 26],
    [-33, -23],
    [26, 29],
    [54, -5],
    [-56, -29],
    [46, -39],
    [-18, 35],
    [17, -33],
    [-28, -2],
    [34, 7],
    [-45, -45],
    [-59, 32],
    [60, 35],
  ]) {
    for (let i = 0; i < 6; i++) {
      const a = x + d.range(-4, 4),
        b = z + d.range(-3, 3)
      const size = i < 2 ? d.range(1.65, 2.5) : d.range(0.65, 1.15)
      if (free(a, b) && clear(site, a, b, size) && trail(a, b) > size)
        rock(site, d.pick(['boulder', 'boulder2']), a, b, size)
    }
  }
  return oaks
}

export function blackbriar(site: Site): { built: Built[]; oaks: V[] } {
  const built = [radio(site, -8, 0), works(site, 30, -21), guard(site, -33, 19)]
  receiver(site)
  crossing(site)
  for (const side of [-1, 1]) shelter(site, side)
  line(
    site,
    [
      [-18, 52],
      [-21, 28],
      [-20, 3],
      [-18, -24],
      [-20, -51],
    ],
    [1, 2, 3],
  )
  lowWall(site, -21, -7, 0, 8, 1.08, L.brick)
  crates(site, -15.5, -4, 0.33, true)
  crates(site, 28, 2, 0.05, true)
  sandbags(site, -27, 9, 0.14, 5)
  sandbags(site, 20, -9, -0.1, 6)
  site.hazard('barrel', [30.5, 0, 1])
  site.puddles.push({ x: 12, z: 3, rx: 3.8, rz: 5.3 }, { x: -16, z: 8, rx: 4, rz: 2.4 })
  site.paint.push(
    { kind: 'pave', box: [-13.5, -5, 2, 5] },
    { kind: 'pave', box: [20, -31, 40, -10] },
    { kind: 'pave', box: [3, -3, 26, 3] },
  )
  site.shot('relay', [4, 1.68, 41], [0, 7, 0])
  site.shot('wood', [-43, 1.68, -15], [-30, 2, 19])
  site.shot('canopy', [47, 1.68, 14], [9, 3, 1])
  return { built, oaks: copses(site) }
}
