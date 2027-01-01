import { L } from './looks.ts'
import { add, Dice, fbm, mad, mul, norm, smooth, sub } from './math.ts'
import type { V } from './math.ts'
import type { Geo, Mode } from './mesh.ts'
import type { Site } from './site.ts'
import { curve, lerp, pipe } from './vehicle-kit.ts'

interface Limb {
  path: V[]
  r: number
  depth: number
}

function limb(site: Site, from: V, dir: V, length: number, r: number, depth: number, out: Limb[]): void {
  const d = site.dice
  const n = depth > 1 ? 5 : 3
  const path: V[] = [from]
  let way = dir
  let p = from
  for (let i = 0; i < n; i++) {
    way = norm(add(way, [d.range(-0.35, 0.35), d.range(-0.1, 0.3), d.range(-0.35, 0.35)]))
    p = mad(p, way, length / n)
    path.push(p)
  }
  out.push({ path, r, depth })
  if (depth === 0) return
  const kids = depth > 1 ? 4 : 3
  for (let k = 0; k < kids; k++) {
    const at = path[Math.max(1, n - (k % 3))]
    const a = d.range(0, 6.28)
    const dirOut = norm(add(way, [Math.cos(a) * 1.1, d.range(-0.1, 0.5), Math.sin(a) * 1.1]))
    limb(site, at, dirOut, length * d.range(0.5, 0.75), r * 0.5, depth - 1, out)
  }
}

function twig(g: Geo, d: Dice, from: V, dir: V, length: number, r: number, depth: number): void {
  const mid = mad(from, dir, length * 0.5)
  const bend = norm(add(dir, [d.range(-0.5, 0.5), d.range(-0.2, 0.4), d.range(-0.5, 0.5)]))
  const end = mad(mid, bend, length * 0.5)
  pipe(g, L.bark, [from, mid, end], (t) => r * (1 - t * 0.85) + 0.002, 3)
  if (depth > 0)
    for (let k = 0; k < 2; k++)
      twig(
        g,
        d,
        k ? end : mid,
        norm(add(bend, [d.range(-0.9, 0.9), d.range(-0.3, 0.6), d.range(-0.9, 0.9)])),
        length * 0.6,
        r * 0.6,
        depth - 1,
      )
}

function bough(g: Geo, d: Dice, b: Limb): void {
  const { path, r, depth } = b
  const fine = curve(path, depth > 1 ? 3 : 2)
  const taper = (t: number): number => {
    const base = r * (1 - t * (depth ? 0.62 : 0.92)) + 0.004
    const collar = depth < 3 ? 1 + 0.35 * (1 - smooth(0, 0.15, t)) : 1
    const flare = depth === 3 ? 1 + 0.7 * (1 - smooth(0.02, 0.22, t)) : 1
    return base * collar * flare
  }
  const sides = [3, 5, 6, 10][depth]
  pipe(g, L.bark, fine, taper, sides, { tone: (p) => mul([1, 1, 1], lerp(0.7, 1.15, smooth(0, 5, p[1]))) })
  if (depth === 3) {
    const root = path[0]
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + d.range(-0.4, 0.4)
      const reach = r * d.range(2.6, 4)
      const o = (m: number, y: number): V => [root[0] + Math.cos(a) * m, root[1] + y, root[2] + Math.sin(a) * m]
      pipe(
        g,
        L.bark,
        curve([o(r * 0.3, 0.75), o(r * 1.1, 0.32), o(reach * 0.7, 0.2), o(reach, 0.1)], 2),
        (t) => r * lerp(0.55, 0.12, t),
        6,
        { tone: () => [0.7, 0.7, 0.7] },
      )
    }
  }
  if (depth <= 1) {
    const count = depth ? 1 : 2
    for (let k = 0; k < count; k++) {
      const i = 1 + d.int(fine.length - 1)
      const way = norm(sub(fine[i], fine[i - 1]))
      const dir = norm(add(way, [d.range(-1, 1), d.range(-0.4, 0.7), d.range(-1, 1)]))
      twig(g, d, fine[i], dir, d.range(0.35, 0.7), Math.max(0.008, taper(i / fine.length) * 0.7), depth ? 1 : 0)
    }
  }
}

export function deadTree(site: Site, x: number, z: number, h = 6, y = 0, mode: Mode = 'probe'): void {
  const d = site.dice
  const grow = (): void =>
    site.g.with({ mode, cast: mode === 'probe', grime: 0.2, shade: d.range(0.9, 1.4) }, () => {
      const limbs: Limb[] = []
      limb(site, [x, y - 0.2, z], norm([d.range(-0.2, 0.2), 1, d.range(-0.2, 0.2)]), h * 0.5, h * 0.035, 3, limbs)
      if (mode !== 'probe') {
        for (const b of limbs)
          site.g.tube(
            L.bark,
            b.path,
            (t) => b.r * (1 - t * (b.depth ? 0.55 : 0.9)) + 0.004,
            b.depth > 1 ? 7 : b.depth ? 5 : 3,
          )
        return
      }
      const own = new Dice(Math.round(Math.abs(x * 389 + z * 157)) + 1)
      for (const b of limbs) bough(site.g, own, b)
    })
  if (mode !== 'probe') return grow()
  site.thing('dead tree', 'tree', [x - 0.25, y, z - 0.25, x + 0.25, y + h, z + 0.25], 'ground', () => {
    grow()
    site.solid([x - 0.18, y, z - 0.18], [x + 0.18, y + 2.5, z + 0.18], 'wood')
  })
}

export function shrub(site: Site, x: number, z: number, s = 1, y = 0): void {
  const d = site.dice
  const kind = d.chance(0.55) ? 0 : d.chance(0.6) ? 1 : 2
  const h = (kind === 2 ? 0.6 : kind === 1 ? 1.1 : 0.9) * s * d.range(0.7, 1.3)
  const w = h * (kind === 2 ? 1.3 : 1.4)
  const k = d.range(0.75, 1.15)
  const tint: V = [k, k * d.range(0.92, 1.02), k * d.range(0.85, 1)]
  const a0 = d.range(0, 3.14)
  for (let i = 0; i < 3; i++)
    site.leaves.push({ at: [x, y - 0.05, z], w, h, yaw: a0 + (i * Math.PI) / 3, cell: kind, tint })
}

export function thicket(
  site: Site,
  x: number,
  z: number,
  r: number,
  n: number,
  ok: (x: number, z: number) => boolean,
  ground: (x: number, z: number) => number = () => 0,
): void {
  for (let i = 0; i < n; i++) {
    const a = site.dice.range(0, 6.28)
    const q = Math.sqrt(site.dice.next()) * r
    const px = x + Math.cos(a) * q
    const pz = z + Math.sin(a) * q
    if (ok(px, pz) && fbm(px * 0.15, pz * 0.15, 7) > 0.4) shrub(site, px, pz, site.dice.range(0.7, 1.4), ground(px, pz))
  }
}

export function rock(site: Site, prop: string, x: number, z: number, s: number, y = 0, solid = true): void {
  const size = site.size(prop)
  const sink = size[1] * s * 0.15
  site.put(prop, [x, y - sink, z], site.dice.range(0, 6.28), {
    scale: s,
    solid: solid && size[1] * s > 0.6 ? 'stone' : false,
    shrink: 0.75,
    support: 'ground',
  })
}
