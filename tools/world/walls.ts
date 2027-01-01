import { cell } from './decals.ts'
import { L } from './looks.ts'
import type { Look } from './looks.ts'
import type { V } from './math.ts'
import type { Plane } from './mesh.ts'
import type { Site } from './site.ts'

export type Fill = 'glass' | 'open' | 'board' | 'door' | 'bay' | 'slit' | 'gap' | 'shut'

export interface Hole {
  at: number
  w: number
  y0: number
  y1: number
  fill: Fill
  bars?: number
  swing?: number
}

export interface Band {
  to: number
  look: Look
}

export interface WallSpec {
  length: number
  height: number
  thick: number
  holes: Hole[]
  front: Band[]
  back: Band[]
  reveal: Look
  frame: Look
  door: Look
  outer: boolean
  frontRoom: number
  backRoom: number
  building: string
  trim: Look
  skirt: Look | null
  plinth: number
  inset: number
  cut?: [number, number]
}

export const win = (at: number, fill: Fill = 'glass', w = 1.5, y0 = 1.0, y1 = 2.5, bars = 1): Hole => ({
  at,
  w,
  y0,
  y1,
  fill,
  bars,
})
export const door = (at: number, w = 1.6, swing = 1, y1 = 2.4): Hole => ({ at, w, y0: 0, y1, fill: 'door', swing })
export const gap = (at: number, w = 1.8, y1 = 2.6): Hole => ({ at, w, y0: 0, y1, fill: 'gap' })
export const bay = (at: number, w = 4, y1 = 3.4): Hole => ({ at, w, y0: 0, y1, fill: 'bay' })

export const isWay = (h: Hole): boolean => h.fill === 'door' || h.fill === 'bay' || h.fill === 'gap'

const uniq = (a: number[]): number[] => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q)

export function spans(
  length: number,
  holes: Hole[],
  y0: number,
  y1: number,
  from = 0,
  to = length,
  pad = 0,
): [number, number][] {
  const cuts = holes
    .filter((h) => h.y0 < y1 - 1e-3 && h.y1 > y0 + 1e-3)
    .map((h): [number, number] => [h.at - h.w / 2 - pad, h.at + h.w / 2 + pad])
    .sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  let x = from
  for (const [a, b] of cuts) {
    if (a > x + 0.01) out.push([x, Math.min(a, to)])
    x = Math.max(x, b)
  }
  if (to > x + 0.01) out.push([x, to])
  return out
}

function skin(site: Site, w: WallSpec, bands: Band[], front: boolean, from: number, to: number): Plane {
  const g = site.g
  const z = front ? 0 : -w.thick
  const pl = front
    ? g.plane([from, 0, z], [1, 0, 0], [0, 1, 0], to - from, w.height)
    : g.plane([to, 0, z], [-1, 0, 0], [0, 1, 0], to - from, w.height)
  const xs = uniq([
    from,
    to,
    ...w.holes.flatMap((h) => [h.at - h.w / 2, h.at + h.w / 2]).filter((x) => x > from && x < to),
  ])
  const ys = uniq(
    [0, w.height, ...bands.map((b) => b.to), ...w.holes.flatMap((h) => [h.y0, h.y1])].filter(
      (y) => y >= 0 && y <= w.height,
    ),
  )
  for (let j = 0; j < ys.length - 1; j++) {
    const ym = (ys[j] + ys[j + 1]) / 2
    const look = (bands.find((b) => ym <= b.to) ?? bands[bands.length - 1]).look
    const filled = (i: number): boolean => {
      const xm = (xs[i] + xs[i + 1]) / 2
      return !w.holes.some((h) => Math.abs(xm - h.at) < h.w / 2 && ym > h.y0 && ym < h.y1)
    }
    let i = 0
    while (i < xs.length - 1) {
      if (!filled(i)) {
        i++
        continue
      }
      let k = i
      while (k + 1 < xs.length - 1 && filled(k + 1)) k++
      const a = xs[i]
      const b = xs[k + 1]
      if (front) g.face(look, [a, ys[j], z], [b - a, 0, 0], [0, ys[j + 1] - ys[j], 0], pl)
      else g.face(look, [b, ys[j], z], [a - b, 0, 0], [0, ys[j + 1] - ys[j], 0], pl)
      i = k + 1
    }
  }
  return pl
}

function colliders(site: Site, w: WallSpec): void {
  const surface = w.front[w.front.length - 1].look.surface
  const solidHoles = w.holes.filter((h) => h.fill !== 'board' && h.fill !== 'shut')
  const xs = uniq([0, w.length, ...solidHoles.flatMap((h) => [h.at - h.w / 2, h.at + h.w / 2])])
  for (let i = 0; i < xs.length - 1; i++) {
    const xm = (xs[i] + xs[i + 1]) / 2
    const cuts = solidHoles.filter((h) => Math.abs(xm - h.at) < h.w / 2).sort((a, b) => a.y0 - b.y0)
    let y = 0
    for (const h of cuts) {
      if (h.y0 > y + 0.01) site.solid([xs[i], y, -w.thick], [xs[i + 1], h.y0, 0], surface)
      y = h.y1
    }
    if (w.height > y + 0.01) site.solid([xs[i], y, -w.thick], [xs[i + 1], w.height, 0], surface)
  }
}

function reveals(site: Site, w: WallSpec, h: Hole): void {
  const g = site.g
  const a = h.at - h.w / 2
  const b = h.at + h.w / 2
  const t = w.thick
  const tall = h.y1 - h.y0
  g.face(w.reveal, [a, h.y0, 0], [0, 0, -t], [0, tall, 0])
  g.face(w.reveal, [b, h.y0, -t], [0, 0, t], [0, tall, 0])
  g.face(w.reveal, [a, h.y1, -t], [h.w, 0, 0], [0, 0, t])
  if (h.y0 > 0.01) g.face(w.reveal, [a, h.y0, 0], [h.w, 0, 0], [0, 0, -t])
}

function windowFit(site: Site, w: WallSpec, h: Hole): void {
  const g = site.g
  const a = h.at - h.w / 2
  const b = h.at + h.w / 2
  const t = w.thick
  const z = -t * 0.55
  const f = 0.06
  if (w.outer) {
    g.soft(w.trim, [a - 0.1, h.y0 - 0.08, z], [b + 0.1, h.y0 + 0.01, 0.09], 0.015)
    g.soft(w.trim, [a - 0.14, h.y1, -0.02], [b + 0.14, h.y1 + 0.16, 0.04], 0.012, ['nz'])
    if (h.fill !== 'slit') {
      g.box(w.trim, [a - 0.1, h.y0, -0.01], [a, h.y1, 0.025], ['nz', 'ny', 'py'])
      g.box(w.trim, [b, h.y0, -0.01], [b + 0.1, h.y1, 0.025], ['nz', 'ny', 'py'])
    }
    if (site.dice.chance(0.75)) {
      const name = site.dice.pick(['leak1', 'leak2', 'leak3'])
      const tall = Math.min(h.y0 - 0.1, site.dice.range(0.7, 1.3))
      if (tall > 0.3)
        site.decal(
          cell(name),
          [h.at + site.dice.range(-0.2, 0.2), h.y0 - 0.08 - tall / 2, 0.006],
          [1, 0, 0],
          h.w * 0.9,
          tall,
          site.dice.range(0.5, 0.9),
        )
    }
  }
  g.with({ room: w.backRoom }, () =>
    g.soft(L.wood, [a - 0.06, h.y0 - 0.04, -t - 0.06], [b + 0.06, h.y0 + 0.005, z], 0.01),
  )
  if (h.fill === 'slit') return
  const fr = w.frame
  g.box(fr, [a, h.y0, z - 0.04], [a + f, h.y1, z + 0.04], ['nx'])
  g.box(fr, [b - f, h.y0, z - 0.04], [b, h.y1, z + 0.04], ['px'])
  g.box(fr, [a + f, h.y1 - f, z - 0.04], [b - f, h.y1, z + 0.04], ['py', 'nx', 'px'])
  g.box(fr, [a + f, h.y0, z - 0.04], [b - f, h.y0 + f, z + 0.04], ['ny', 'nx', 'px'])
  const transom = h.y1 - h.y0 > 1.2 ? h.y1 - 0.45 : 0
  if (h.fill === 'board' || h.fill === 'shut') {
    g.box(L.dark, [a + f, h.y0 + f, -t + 0.02], [b - f, h.y1 - f, -t + 0.05])
    const n = Math.round((h.y1 - h.y0) / 0.2)
    for (let i = 0; i < n; i++) {
      const y = h.y0 + 0.1 + (i * (h.y1 - h.y0 - 0.2)) / (n - 1)
      g.with({ shade: site.dice.range(0.75, 1.15) }, () =>
        g.at(
          [h.at, y, -0.04 - (i % 2) * 0.012],
          0,
          () => g.block(L.planks, [0, 0, 0], [h.w + 0.04, 0.17, 0.025]),
          0,
          site.dice.range(-0.05, 0.05),
        ),
      )
    }
    return
  }
  if (transom) g.box(fr, [a + f, transom - 0.025, z - 0.03], [b - f, transom + 0.025, z + 0.03], ['nx', 'px'])
  const bars = h.bars ?? 1
  for (let i = 1; i <= bars; i++) {
    const x = a + (h.w * i) / (bars + 1)
    if (h.fill === 'open' && i === 1 && site.dice.chance(0.5)) continue
    g.box(fr, [x - 0.022, h.y0 + f, z - 0.025], [x + 0.022, h.y1 - f, z + 0.025], ['ny', 'py'])
  }
  if (h.fill === 'glass') {
    const c = g.world([h.at, (h.y0 + h.y1) / 2, z + 0.005])
    site.panes.push({
      c: c.map((v) => Math.round(v * 1000) / 1000) as V,
      w: +(h.w - 2 * f).toFixed(3),
      h: +(h.y1 - h.y0 - 2 * f).toFixed(3),
      yaw: +site.yaw().toFixed(4),
    })
  }
}

function leaf(site: Site, look: Look, width: number, height: number): void {
  const g = site.g
  g.soft(look, [0, 0.01, -0.025], [width, height, 0.025], 0.008)
  for (const s of [-1, 1]) {
    const z0 = s > 0 ? 0.025 : -0.035
    const z1 = z0 + 0.01
    for (const [y0, y1] of [
      [0.2, height * 0.45],
      [height * 0.52, height - 0.18],
    ])
      g.with({ shade: 0.85 }, () => g.box(look, [0.12, y0, z0], [width - 0.12, y1, z1]))
    g.box(L.steel, [width - 0.16, 1.0, s > 0 ? 0.025 : -0.08], [width - 0.06, 1.03, s > 0 ? 0.08 : -0.025])
  }
}

function doorFit(site: Site, w: WallSpec, h: Hole): void {
  const g = site.g
  const a = h.at - h.w / 2
  const b = h.at + h.w / 2
  const t = w.thick
  const f = 0.07
  const look = w.door
  const casing = w.outer ? w.trim : L.woodDark
  for (const [z0, z1, room] of [
    [0, 0.03, w.frontRoom],
    [-t - 0.03, -t, w.backRoom],
  ])
    g.with({ room }, () => {
      const c = room >= 0 && w.outer ? L.woodDark : casing
      g.box(c, [a - f, 0, z0], [a, h.y1 + f, z1], ['ny'])
      g.box(c, [b, 0, z0], [b + f, h.y1 + f, z1], ['ny'])
      g.box(c, [a, h.y1, z0], [b, h.y1 + f, z1], ['nx', 'px'])
    })
  g.box(L.trimDark, [a, 0, -t], [b, 0.012, 0.02], ['ny'])
  if (h.fill === 'bay') {
    g.with({ room: w.backRoom }, () => {
      g.box(L.steel, [a - 0.1, h.y1 - 0.35, -t - 0.4], [b + 0.1, h.y1 + 0.1, -t], ['pz'])
      g.box(L.steel, [a - 0.08, 0, -t - 0.08], [a, h.y1, -t], ['pz', 'ny'])
      g.box(L.steel, [b, 0, -t - 0.08], [b + 0.08, h.y1, -t], ['pz', 'ny'])
    })
    for (const x of [a - 0.25, b + 0.25])
      site.decal(cell('stripes'), [x, 0.8, 0.008], [0, 1, 0], 1.6, 0.15, 0.9, [-1, 0, 0])
    return
  }
  if (h.fill !== 'door') return
  const pair = h.w > 1.3
  const lw = pair ? h.w / 2 : h.w
  const swing = h.swing ?? 1
  g.with({ room: w.backRoom }, () => {
    const hinge = (x: number, dir: number): void => {
      const open = 1.62 + site.dice.range(0, 0.12)
      const yaw = dir > 0 ? open : Math.PI - open
      g.at([x, 0, -t - 0.04], yaw, () => leaf(site, look, lw - 0.01, h.y1 - 0.02))
    }
    if (pair || swing > 0) hinge(a - 0.02, 1)
    if (pair || swing < 0) hinge(b + 0.02, -1)
  })
}

export function buildWall(site: Site, w: WallSpec): void {
  const g = site.g
  const outerDensity = w.outer ? 0.6 : 1
  const [c0, c1] = w.cut ?? [w.inset, w.length - w.inset]
  g.with({ mode: 'map', density: outerDensity, room: w.frontRoom, grime: w.outer ? 1 : 0.5 }, () =>
    skin(site, w, w.front, true, w.outer ? 0 : w.inset, w.outer ? w.length : w.length - w.inset),
  )
  g.with({ mode: 'map', density: 1, room: w.backRoom, grime: 0.5 }, () => skin(site, w, w.back, false, c0, c1))
  g.with({ mode: 'map', density: 0.7, room: w.backRoom, grime: 0.3 }, () => {
    for (const h of w.holes) reveals(site, w, h)
  })
  colliders(site, w)
  g.with({ mode: 'probe', cast: false, room: w.frontRoom, grime: 0.4 }, () => {
    for (const h of w.holes) {
      if (isWay(h)) {
        doorFit(site, w, h)
        const a = h.at - h.w / 2
        const b = h.at + h.w / 2
        site.doors.push({
          label: `${w.building} ${h.fill}`,
          building: w.building,
          box: site.bounds([a + 0.05, 0.05, -w.thick - 0.7], [b - 0.05, 2.0, 0.7]),
          at: g.world([h.at, 0, -w.thick / 2]),
          width: h.w,
          outer: w.outer,
        })
        site.reserve([a - 0.15, 0, -w.thick - 1.4], [b + 0.15, 2.2, 1.4])
      } else windowFit(site, w, h)
    }
    if (w.plinth > 0)
      for (const [a, b] of spans(
        w.length,
        w.holes,
        0,
        w.plinth,
        c0 > 0.2 ? -0.05 : 0,
        w.length - c1 > 0.2 ? w.length + 0.05 : w.length,
      ))
        g.soft(L.trimDark, [a, 0, -0.02], [b, w.plinth, 0.05], 0.02, ['ny', 'nz'])
  })
  if (w.skirt) {
    const skirt = w.skirt
    g.with({ mode: 'probe', cast: false, room: w.backRoom, grime: 0.3 }, () => {
      for (const [a, b] of spans(w.length, w.holes, 0, 0.15, c0, c1, 0.07))
        g.box(skirt, [a, 0, -w.thick - 0.02], [b, 0.13, -w.thick], ['ny', 'pz'])
      const dado = w.back.length > 1 ? w.back[0].to : 0
      if (dado > 0.5 && dado < 2)
        for (const [a, b] of spans(w.length, w.holes, dado - 0.05, dado + 0.05, c0, c1, 0.07))
          g.box(skirt, [a, dado - 0.02, -w.thick - 0.015], [b, dado + 0.02, -w.thick], ['pz'])
    })
    if (!w.outer)
      g.with({ mode: 'probe', cast: false, room: w.frontRoom, grime: 0.3 }, () => {
        for (const [a, b] of spans(w.length, w.holes, 0, 0.15, w.inset, w.length - w.inset, 0.07))
          g.box(skirt, [a, 0, 0], [b, 0.13, 0.02], ['ny', 'nz'])
        const dado = w.front.length > 1 ? w.front[0].to : 0
        if (dado > 0.5 && dado < 2)
          for (const [a, b] of spans(w.length, w.holes, dado - 0.05, dado + 0.05, w.inset, w.length - w.inset, 0.07))
            g.box(skirt, [a, dado - 0.02, 0], [b, dado + 0.02, 0.015], ['nz'])
      })
  }
}
