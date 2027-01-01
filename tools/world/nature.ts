import { L } from './looks.ts'
import { add, fbm, mad, norm } from './math.ts'
import type { V } from './math.ts'
import type { Mode } from './mesh.ts'
import type { Site } from './site.ts'

function limb(site: Site, from: V, dir: V, length: number, r: number, depth: number): void {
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
  site.g.tube(L.bark, path, (t) => r * (1 - t * (depth ? 0.55 : 0.9)) + 0.004, depth > 1 ? 7 : depth ? 5 : 3)
  if (depth === 0) return
  const kids = depth > 1 ? 4 : 3
  for (let k = 0; k < kids; k++) {
    const at = path[Math.max(1, n - (k % 3))]
    const a = d.range(0, 6.28)
    const out = norm(add(way, [Math.cos(a) * 1.1, d.range(-0.1, 0.5), Math.sin(a) * 1.1]))
    limb(site, at, out, length * d.range(0.5, 0.75), r * 0.5, depth - 1)
  }
}

export function deadTree(site: Site, x: number, z: number, h = 6, y = 0, mode: Mode = 'probe'): void {
  const d = site.dice
  const grow = (): void =>
    site.g.with({ mode, cast: mode === 'probe', grime: 0.2, shade: d.range(0.9, 1.4) }, () =>
      limb(site, [x, y - 0.2, z], norm([d.range(-0.2, 0.2), 1, d.range(-0.2, 0.2)]), h * 0.5, h * 0.035, 3),
    )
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
