import type { Box } from '../../src/view/world/format.ts'
import { along, FACES, SLAB } from './building.ts'
import type { Built, Face } from './building.ts'
import type { Solid } from '../../src/sim/level.ts'
import { L } from './looks.ts'
import type { Look } from './looks.ts'
import type { V } from './math.ts'
import type { Side } from './mesh.ts'
import { chimney, lattice, railing, vent } from './parts.ts'
import type { Site } from './site.ts'
import { isWay, spans } from './walls.ts'
import type { Hole } from './walls.ts'

type Shade = 'hood' | 'louvre' | 'fins' | 'box' | 'shutters' | 'brow'
type Porch = 'slab' | 'gable' | 'steel' | 'blast'

interface Facade {
  reveal: number
  surround: Look
  shade: Shade
  shadeDepth: number
  shadeLook: Look
  pier: [width: number, depth: number, spacing: number]
  pierLook: Look
  band: [height: number, depth: number]
  bandLook: Look
  eave: [depth: number, thick: number]
  eaveLook: Look
  porch: Porch
  porchLook: Look
  porchDepth: number
  skip?: Partial<Record<Face, [number, number][]>>
  bare?: Face[]
  plain?: Face[]
}

const FACADES: Record<string, Facade> = {
  'guard post': {
    reveal: 0.22,
    surround: L.trimLight,
    shade: 'brow',
    shadeDepth: 0.6,
    shadeLook: L.red,
    pier: [0.5, 0.2, 4],
    pierLook: L.brick,
    band: [0.14, 0.1],
    bandLook: L.trimLight,
    eave: [1.3, 0.28],
    eaveLook: L.trimLight,
    porch: 'slab',
    porchLook: L.trimLight,
    porchDepth: 1.6,
  },
  dormitory: {
    reveal: 0.2,
    surround: L.trimLight,
    shade: 'shutters',
    shadeDepth: 0.7,
    shadeLook: L.frameTeal,
    pier: [0.55, 0.16, 3.4],
    pierLook: L.trimLight,
    band: [0.16, 0.12],
    bandLook: L.trimLight,
    eave: [0, 0],
    eaveLook: L.woodDark,
    porch: 'gable',
    porchLook: L.ironRust,
    porchDepth: 1.8,
  },
  administration: {
    reveal: 0.26,
    surround: L.trimLight,
    shade: 'box',
    shadeDepth: 0.75,
    shadeLook: L.trimLight,
    pier: [0.6, 0.24, 3],
    pierLook: L.concreteWarm,
    band: [0.4, 0.45],
    bandLook: L.trimLight,
    eave: [1.4, 0.42],
    eaveLook: L.trimLight,
    porch: 'slab',
    porchLook: L.concreteWarm,
    porchDepth: 2.0,
    skip: { e: [[-4.3, 4.7]] },
  },
  laboratory: {
    reveal: 0.24,
    surround: L.concrete,
    shade: 'louvre',
    shadeDepth: 1.0,
    shadeLook: L.grey,
    pier: [0.3, 0.24, 2.6],
    pierLook: L.concreteWarm,
    band: [0.2, 0.14],
    bandLook: L.concreteDark,
    eave: [0.8, 0.3],
    eaveLook: L.concreteWarm,
    porch: 'steel',
    porchLook: L.grey,
    porchDepth: 1.8,
    skip: { s: [[-8, 4.8]] },
  },
  canteen: {
    reveal: 0.2,
    surround: L.brick,
    shade: 'hood',
    shadeDepth: 0.8,
    shadeLook: L.tarp,
    pier: [0.6, 0.2, 3.2],
    pierLook: L.brick,
    band: [0.12, 0.12],
    bandLook: L.trimLight,
    eave: [0, 0],
    eaveLook: L.woodDark,
    porch: 'gable',
    porchLook: L.iron,
    porchDepth: 1.8,
  },
  workshop: {
    reveal: 0.22,
    surround: L.concreteDark,
    shade: 'fins',
    shadeDepth: 0.9,
    shadeLook: L.rust,
    pier: [0.5, 0.24, 3.6],
    pierLook: L.board,
    band: [0.25, 0.16],
    bandLook: L.concrete,
    eave: [0, 0],
    eaveLook: L.steel,
    porch: 'steel',
    porchLook: L.iron,
    porchDepth: 2.2,
  },
  'radio hut': {
    reveal: 0.16,
    surround: L.woodLight,
    shade: 'hood',
    shadeDepth: 0.6,
    shadeLook: L.olive,
    pier: [0.24, 0.12, 2.8],
    pierLook: L.woodDark,
    band: [0.14, 0.1],
    bandLook: L.woodDark,
    eave: [0, 0],
    eaveLook: L.woodDark,
    porch: 'gable',
    porchLook: L.ironRust,
    porchDepth: 1.5,
  },
  bunker: {
    reveal: 0.24,
    surround: L.concreteDark,
    shade: 'brow',
    shadeDepth: 0.9,
    shadeLook: L.concreteDark,
    pier: [0.8, 0.24, 3.5],
    pierLook: L.concrete,
    band: [0.3, 0.2],
    bandLook: L.concreteDark,
    eave: [0.9, 0.4],
    eaveLook: L.concreteDark,
    porch: 'blast',
    porchLook: L.concreteDark,
    porchDepth: 1.5,
    bare: ['w'],
    plain: ['s'],
  },
}

const HEAD = 2.25

const overlap = (a: Box, b: Box, m = 0): boolean => [0, 1, 2].every((k) => a[k] < b[k + 3] - m && a[k + 3] > b[k] + m)

function solidBox(s: Solid): Box {
  const c = Math.abs(Math.cos(s.yaw))
  const n = Math.abs(Math.sin(s.yaw))
  const e = [s.h[0] * c + s.h[2] * n, s.h[1], s.h[0] * n + s.h[2] * c]
  return [s.c[0] - e[0], s.c[1] - e[1], s.c[2] - e[2], s.c[0] + e[0], s.c[1] + e[1], s.c[2] + e[2]]
}

class Front {
  site: Site
  b: Built
  f: Facade
  near: Box[]
  constructor(site: Site, b: Built, f: Facade) {
    this.site = site
    this.b = b
    this.f = f
    const g = site.groups[b.group]
    const zone: Box = [g[0] - 4, -1, g[2] - 4, g[3] + 4, 20, g[5] + 4]
    this.near = site.solids
      .map(solidBox)
      .filter(
        (s) =>
          overlap(s, zone) && (s[0] < g[0] - 0.05 || s[2] < g[2] - 0.05 || s[3] > g[3] + 0.05 || s[5] > g[5] + 0.05),
      )
  }

  get g(): Site['g'] {
    return this.site.g
  }

  solid(look: Look, lo: V, hi: V, skip: Side[] = ['nz'], k = 0.3): void {
    this.g.with({ mode: 'map', density: k, grime: 0.5, room: -1 }, () => this.g.box(look, lo, hi, skip))
  }

  mass(look: Look, lo: V, hi: V, skip: Side[] = ['nz'], k = 0.3): void {
    this.solid(look, lo, hi, skip, k)
    this.site.ledge(lo, hi, look.surface)
  }

  thin(look: Look, lo: V, hi: V, skip: Side[] = ['nz']): void {
    this.g.with({ mode: 'probe', cast: true, grime: 0.4, room: -1 }, () => this.g.box(look, lo, hi, skip))
  }

  beam(look: Look, a: V, c: V, w: number, h = w): void {
    this.g.with({ mode: 'probe', cast: true, grime: 0.3, room: -1 }, () => this.g.beam(look, a, c, w, h))
  }

  taken(lo: V, hi: V, solids = true): boolean {
    const box = this.site.bounds(lo, hi)
    return this.site.fixtures.some((q) => overlap(q, box)) || (solids && this.near.some((q) => overlap(q, box, 0.02)))
  }

  skipped(face: Face, x: number, pad = 0): boolean {
    const sh = this.b.shell
    return (this.f.skip?.[face] ?? []).some(([a, c]) => {
      const p = along(face, sh.w, sh.d, a)
      const q = along(face, sh.w, sh.d, c)
      return x > Math.min(p, q) - pad && x < Math.max(p, q) + pad
    })
  }

  runs(face: Face, from: number, to: number): [number, number][] {
    const sh = this.b.shell
    const cuts = (this.f.skip?.[face] ?? []).map(([a, c]): Hole => {
      const p = along(face, sh.w, sh.d, a)
      const q = along(face, sh.w, sh.d, c)
      return { at: (p + q) / 2, w: Math.abs(p - q), y0: -9, y1: 99, fill: 'gap' }
    })
    return spans(to, cuts, 0, 1, from, to)
  }

  wedge(look: Look, x0: number, x1: number, prof: [number, number][]): void {
    this.g.with({ mode: 'map', density: 0.3, grime: 0.5, room: -1 }, () =>
      this.g.at([x1, 0, 0], -Math.PI / 2, () => this.g.prism(look, prof, x1 - x0)),
    )
  }

  surround(h: Hole): void {
    const { reveal: r, surround } = this.f
    const a = h.at - h.w / 2
    const c = h.at + h.w / 2
    const t = h.fill === 'slit' ? 0.25 : 0.16
    this.solid(surround, [a - t, h.y0, 0], [a, h.y1, r], ['nz', 'ny', 'py'], 0.4)
    this.solid(surround, [c, h.y0, 0], [c + t, h.y1, r], ['nz', 'ny', 'py'], 0.4)
    this.solid(surround, [a - t - 0.06, h.y0 - 0.12, 0], [c + t + 0.06, h.y0, r + 0.08], ['nz'], 0.4)
    this.solid(surround, [a - t, h.y1, 0], [c + t, h.y1 + 0.18, r], ['nz'], 0.4)
  }

  shade(h: Hole, ceiling: number, sunny: boolean): void {
    const { shade, shadeLook: look, surround } = this.f
    const d = this.f.shadeDepth * (sunny ? 1.15 : 0.85)
    const a = h.at - h.w / 2 - 0.2
    const c = h.at + h.w / 2 + 0.2
    const y = Math.max(h.y1 + 0.18, h.fill === 'slit' ? 0 : HEAD)
    if (y > ceiling - 0.05) return
    if (shade === 'hood') {
      this.g.with({ mode: 'map', density: 0.3, grime: 0.4, room: -1 }, () => {
        this.g.face(look, [a, y - 0.2, d], [c - a, 0, 0], [0, 0.4, -d])
        this.g.face(look, [c, y - 0.24, d], [a - c, 0, 0], [0, 0.4, -d])
        this.g.box(look, [a, y - 0.36, d - 0.03], [c, y - 0.2, d + 0.01], [])
      })
      this.site.slope(a, c, [0, y + 0.2], [d, y - 0.2], 0.08, look.surface)
      for (const x of [a + 0.05, c - 0.05]) this.beam(L.dark, [x, y - 0.5, 0], [x, y - 0.24, d - 0.05], 0.04)
    } else if (shade === 'louvre') {
      for (let z = 0.3; z < d; z += 0.22)
        this.g.with({ mode: 'probe', cast: true, grime: 0.3, room: -1 }, () =>
          this.g.at([(a + c) / 2, y + 0.1, z], 0, () => this.g.block(look, [0, 0, 0], [c - a, 0.03, 0.2]), 0.6),
        )
      for (const x of [a, c - 0.06]) this.thin(L.dark, [x, y, 0], [x + 0.06, y + 0.22, d])
      this.thin(L.dark, [a, y + 0.02, d - 0.06], [c, y + 0.2, d], [])
      this.site.ledge([a, y + 0.04, 0], [c, y + 0.14, d], look.surface)
    } else if (shade === 'fins') {
      this.mass(surround, [a, y, 0], [c, y + 0.14, d])
      for (const x of [a - 0.1, c]) this.mass(look, [x, h.y0 - 0.1, 0], [x + 0.1, y + 0.14, d * 0.8])
    } else if (shade === 'box') {
      const e = this.g.s.base > 1 ? h.y0 - 0.12 : HEAD
      this.mass(look, [a - 0.12, y - 0.1, 0], [c + 0.12, y + 0.1, d])
      for (const x of [a - 0.12, c]) this.mass(look, [x, e, 0], [x + 0.12, y - 0.1, d], ['nz', 'py'])
      if (this.g.s.base > 1) this.mass(look, [a, e, 0], [c, e + 0.12, d], ['nz', 'nx', 'px'])
    } else if (shade === 'shutters') {
      this.wedge(surround, a - 0.08, c + 0.08, [
        [0, y - 0.05],
        [d, y - 0.05],
        [d, y + 0.06],
        [0, y + 0.22],
      ])
      this.site.slope(a - 0.08, c + 0.08, [0, y + 0.22], [d, y + 0.06], 0.12, surround.surface)
      const sw = Math.min(0.6, h.w * 0.4)
      for (const [x, s] of [
        [a + 0.02, -1],
        [c - 0.02, 1],
      ])
        this.g.with({ mode: 'probe', cast: true, grime: 0.4, room: -1 }, () =>
          this.g.at([x, h.y0, 0.2], s > 0 ? -0.35 : Math.PI + 0.35, () => {
            const tall = h.y1 - h.y0
            this.g.box(look, [0, 0, -0.02], [sw, tall, 0.02])
            for (let k = 0.15; k < tall - 0.1; k += 0.18)
              this.g.with({ shade: 0.7 }, () => this.g.box(look, [0.06, k, 0.02], [sw - 0.06, k + 0.06, 0.04], ['nz']))
          }),
        )
    } else {
      this.wedge(look, a - 0.15, c + 0.15, [
        [0, y - 0.12],
        [d, y - 0.12],
        [d, y + 0.05],
        [0, y + 0.4],
      ])
      this.site.slope(a - 0.15, c + 0.15, [0, y + 0.4], [d, y + 0.05], 0.15, look.surface)
    }
  }

  porch(h: Hole, ceiling: number): void {
    const { porch, porchLook: look, porchDepth: d } = this.f
    const half = h.w / 2 + (h.fill === 'bay' ? 0.6 : 0.55)
    const a = h.at - half
    const c = h.at + half
    const y = h.fill === 'bay' ? 3.75 : Math.max(h.y1 + 0.08, Math.min(Math.max(h.y1 + 0.25, 2.6), ceiling - 0.1))
    const j = h.w / 2
    for (const [x0, x1] of [
      [h.at - j - 0.22, h.at - j],
      [h.at + j, h.at + j + 0.22],
    ])
      if (h.fill !== 'bay') this.solid(this.f.surround, [x0, 0, 0], [x1, y, 0.22], ['nz', 'ny', 'py'], 0.4)
    this.solid(this.f.surround, [h.at - j, h.y1, 0], [h.at + j, y, 0.22], ['nz', 'py', 'nx', 'px'], 0.4)
    if (porch === 'slab') {
      this.mass(look, [a, y, 0], [c, y + 0.22, d])
      this.thin(L.dark, [a - 0.02, y + 0.16, d - 0.02], [c + 0.02, y + 0.26, d + 0.03], [])
      for (const x of [a + 0.3, c - 0.45])
        this.wedge(look, x, x + 0.15, [
          [0, y - 0.5],
          [d * 0.7, y],
          [0, y],
        ])
    } else if (porch === 'gable') {
      const rise = Math.max(0.3, Math.min(0.8, half * 0.5, ceiling - y + 0.3))
      this.g.with({ mode: 'map', density: 0.3, grime: 0.4, room: -1 }, () => {
        this.g.face(look, [c + 0.15, y, d], [0, 0, -d], [-(half + 0.15), rise, 0])
        this.g.face(look, [a - 0.15, y, 0], [0, 0, d], [half + 0.15, rise, 0])
        this.g.face(L.planks, [c + 0.15, y - 0.06, 0], [0, 0, d], [-(half + 0.15), rise, 0])
        this.g.face(L.planks, [a - 0.15, y - 0.06, d], [0, 0, -d], [half + 0.15, rise, 0])
      })
      for (const yaw of [Math.PI / 2, -Math.PI / 2])
        this.g.at([h.at, 0, d / 2], yaw, () =>
          this.site.slope(-d / 2, d / 2, [-half - 0.15, y], [0, y + rise], 0.1, look.surface),
        )
      for (const x of [a - 0.15, c + 0.15])
        this.beam(L.woodDark, [x, y - 0.04, d], [h.at, y + rise - 0.04, d], 0.08, 0.2)
      this.beam(L.woodDark, [a, y, d - 0.15], [c, y, d - 0.15], 0.12, 0.16)
      this.beam(L.woodDark, [h.at, y, d - 0.15], [h.at, y + rise - 0.05, d - 0.15], 0.1)
      for (const x of [a + 0.1, c - 0.1]) {
        this.beam(L.woodDark, [x, y, 0], [x, y, d - 0.1], 0.12, 0.16)
        this.beam(L.woodDark, [x, Math.max(2.15, y - 0.6), 0.1], [x, y - 0.05, d * 0.6], 0.1, 0.12)
      }
    } else if (porch === 'steel') {
      this.g.with({ mode: 'map', density: 0.3, grime: 0.5, room: -1 }, () => {
        this.g.face(look, [a, y, d], [c - a, 0, 0], [0, 0.35, -d])
        this.g.face(look, [c, y - 0.05, d], [a - c, 0, 0], [0, 0.35, -d])
      })
      this.thin(L.dark, [a, y - 0.2, d - 0.08], [c, y + 0.02, d], [])
      this.site.slope(a, c, [0, y + 0.35], [d, y], 0.08, look.surface)
      const n = Math.max(2, Math.round((c - a) / 1.5) + 1)
      for (let i = 0; i < n; i++) {
        const x = a + 0.1 + ((c - a - 0.2) * i) / (n - 1)
        this.beam(L.dark, [x, y + 0.24, 0], [x, y - 0.1, d - 0.05], 0.08, 0.14)
        if (i === 0 || i === n - 1) this.beam(L.dark, [x, Math.max(2.2, y - 0.7), 0.05], [x, y + 0.05, d * 0.6], 0.07)
      }
    } else {
      this.wedge(look, a, c, [
        [0, y],
        [d, y],
        [d, y + 0.25],
        [0, y + 0.6],
      ])
      this.site.slope(a, c, [0, y + 0.6], [d, y + 0.25], 0.25, look.surface)
    }
    this.g.with({ mode: 'probe', room: -1 }, () =>
      this.g.box(L.bulb, [h.at - 0.15, y - 0.08, 0.5], [h.at + 0.15, y - 0.01, 0.7], ['py']),
    )
  }

  balcony(h: Hole, solidRail: boolean): void {
    const a = h.at - h.w / 2 - 0.6
    const c = h.at + h.w / 2 + 0.6
    const d = 1.3
    this.mass(this.f.surround, [a, -0.22, 0], [c, 0.05, d])
    for (const x of [a + 0.3, c - 0.45])
      this.wedge(this.f.pierLook, x, x + 0.15, [
        [0, -0.9],
        [d - 0.2, -0.22],
        [0, -0.22],
      ])
    if (solidRail) {
      this.mass(this.f.pierLook, [a, 0.05, d - 0.12], [c, 1.0, d], ['ny'])
      this.mass(this.f.pierLook, [a, 0.05, 0], [a + 0.12, 1.0, d - 0.12], ['ny', 'nz', 'pz'])
      this.mass(this.f.pierLook, [c - 0.12, 0.05, 0], [c, 1.0, d - 0.12], ['ny', 'nz', 'pz'])
      this.thin(this.f.surround, [a - 0.04, 1.0, d - 0.16], [c + 0.04, 1.08, d + 0.04], [])
    } else {
      for (const [lo, hi] of [
        [a, a + 0.1],
        [c - 0.1, c],
      ])
        this.site.ledge([lo, 0.05, 0], [hi, 1.05, d - 0.1], 'metal', 'move')
      this.site.ledge([a, 0.05, d - 0.1], [c, 1.05, d], 'metal', 'move')
      this.g.with({ room: -1 }, () => {
        railing(this.site, [a + 0.05, 0.05, 0.05], [a + 0.05, 0.05, d - 0.05], 1.0, L.dark, false)
        railing(this.site, [a + 0.05, 0.05, d - 0.05], [c - 0.05, 0.05, d - 0.05], 1.0, L.dark, false)
        railing(this.site, [c - 0.05, 0.05, d - 0.05], [c - 0.05, 0.05, 0.05], 1.0, L.dark, false)
      })
      for (let x = a + 0.2; x < c - 0.1; x += 0.16)
        this.thin(L.dark, [x, 0.1, d - 0.07], [x + 0.03, 1.05, d - 0.04], ['ny', 'py'])
    }
  }

  piers(face: Face, length: number, holes: Hole[], y0: number, y1: number): void {
    const [w, d, spacing] = this.f.pier
    const look = this.f.pierLook
    const put = (x: number, wide: number, ext = 0): void => {
      const lo: V = [x - wide / 2, y0, 0]
      const hi: V = [x + wide / 2, y1, d]
      if (this.skipped(face, x, 0.3) || this.taken([lo[0], y0 + 0.2, -0.05], [hi[0], y1 - 0.2, 0.25])) return
      const from: V = [lo[0] - (ext < 0 ? d : 0), y0, 0]
      const to: V = [hi[0] + (ext > 0 ? d : 0), y1, d]
      this.solid(look, from, to, ['nz', 'ny'], 0.35)
      this.site.ledge(from, to, look.surface, 'shoot')
      if (y0 < 0.1)
        this.thin(
          L.trimDark,
          [lo[0] - 0.04 - (ext < 0 ? d : 0), 0, 0],
          [hi[0] + 0.04 + (ext > 0 ? d : 0), 0.6, d + 0.04],
          ['nz', 'ny'],
        )
      this.thin(this.f.bandLook, [lo[0] - 0.05, y1 - 0.2, 0], [hi[0] + 0.05, y1, d + 0.06])
    }
    const free = spans(length, holes, 0, y1, 0, length, 0.3)
    for (const [a, c] of free) {
      const span = c - a
      if (span < w + 0.1) continue
      const ext = face === 'n' || face === 's'
      if (a < 0.01) put(w / 2, w, ext ? -1 : 0)
      if (c > length - 0.01) put(length - w / 2, w, ext ? 1 : 0)
      const from = a < 0.01 ? w + 1 : a
      const to = c > length - 0.01 ? length - w - 1 : c
      const room = to - from
      if (room < w) continue
      const n = Math.max(1, Math.round(room / spacing))
      for (let i = 0; i < n; i++) put(from + (room * (i + 0.5)) / n, w)
    }
  }

  band(face: Face, length: number, holes: Hole[], y: number, tall: number, d: number, look: Look): void {
    const ext = face === 'n' || face === 's' ? d : 0
    const only = d >= 0.3 ? undefined : 'shoot'
    for (const [p, q] of this.runs(face, -ext, length + ext))
      for (const [a, c] of spans(length, holes, y - 0.1, y + tall + 0.1, p, q, 0.25)) {
        if (c - a < 0.4) continue
        if (this.taken([a, y, -0.05], [c, y + tall, 0.2], false)) {
          const n = Math.ceil((c - a) / 1)
          for (let i = 0; i < n; i++) {
            const u = a + ((c - a) * i) / n
            const v = a + ((c - a) * (i + 1)) / n
            if (!this.taken([u, y, -0.05], [v, y + tall, 0.2], false)) {
              this.thin(look, [u, y, 0], [v, y + tall, d], ['nz', 'nx', 'px'])
              this.site.ledge([u, y, 0], [v, y + tall, d], look.surface, only)
            }
          }
          continue
        }
        this.solid(look, [a, y, 0], [c, y + tall, d], ['nz'], 0.3)
        this.site.ledge([a, y, 0], [c, y + tall, d], look.surface, only)
      }
  }

  eave(face: Face, length: number, y: number): void {
    const [d, t] = this.f.eave
    if (d <= 0) return
    const ext = face === 'n' || face === 's' ? d : 0
    for (const [a, c] of this.runs(face, -ext, length + ext)) {
      this.mass(this.f.eaveLook, [a, y, 0], [c, y + t, d], ['nz'], 0.3)
      const e2 = ext ? 0.06 : 0
      this.thin(
        L.trimDark,
        [a - (a < 0 ? e2 : 0), y + t - 0.1, d - 0.02],
        [c + (c > length ? e2 : 0), y + t + 0.04, d + 0.06],
        ['nz'],
      )
      const n = Math.floor((c - a) / 1.6)
      for (let i = 0; i < n; i++) {
        const x = a + ((c - a) * (i + 0.5)) / n
        if (x < 0.3 || x > length - 0.3) continue
        if (this.taken([x - 0.1, y - 0.5, -0.05], [x + 0.1, y, d], false)) continue
        this.wedge(this.f.pierLook, x - 0.08, x + 0.08, [
          [0, y - 0.45],
          [d * 0.8, y],
          [0, y],
        ])
      }
    }
  }

  dress(): void {
    const { b, f } = this
    const sh = b.shell
    for (const face of FACES) {
      if (f.bare?.includes(face)) continue
      const sunny = face === 'n' || face === 'w'
      const every: Hole[] = []
      sh.storeys.forEach((s, k) => {
        const y0 = b.levels[k]
        const holes = (s.holes[face] ?? []).map((h) => ({ ...h, at: along(face, sh.w, sh.d, h.at) }))
        every.push(...holes.map((h) => ({ ...h, y0: h.y0 + y0, y1: h.y1 + y0 })))
        const last = k === sh.storeys.length - 1
        const ceiling = last ? s.h + (f.eave[0] > 0 ? 0.3 : 0.1) : s.h - 0.1
        b.side(face, y0, (length) =>
          this.g.with({ base: y0, room: -1 }, () => {
            holes.forEach((h, i) => {
              if (this.skipped(face, h.at, h.w / 2)) return
              const a = h.at - h.w / 2
              const c = h.at + h.w / 2
              if (isWay(h)) {
                if (k > 0) return
                if (this.taken([a - 0.3, h.y1 + 0.05, 0.1], [c + 0.3, h.y1 + 0.5, f.porchDepth])) {
                  if (!this.taken([a - 0.3, 0.2, 0.05], [c + 0.3, h.y1, 0.3]))
                    for (const x of [a - 0.2, c])
                      this.solid(f.surround, [x, 0, 0], [x + 0.2, h.y1, 0.18], ['nz', 'ny'], 0.4)
                  return
                }
                this.porch(h, s.h + (f.eave[0] > 0 ? 0 : SLAB))
                return
              }
              if (this.taken([a, h.y0, 0.05], [c, h.y1, 0.3])) return
              this.surround(h)
              if (
                k > 0 &&
                (face === 'n' || face === 'w' || face === 's') &&
                (i + (face === 'w' ? 1 : 0)) % 2 === 0 &&
                h.fill !== 'board'
              ) {
                this.balcony(h, face === 'n')
              }
              if (f.plain?.includes(face) || this.taken([a, h.y1, 0.05], [c, h.y1 + 0.6, f.shadeDepth])) return
              if (f.shade === 'shutters' && this.taken([a - 0.8, h.y0, -0.05], [c + 0.8, h.y1, 0.4])) return
              this.shade(h, ceiling, sunny)
            })
            const [tall, d] = f.band
            if (!last) this.band(face, length, [], s.h - 0.05, tall, d, f.bandLook)
            else if (f.eave[0] <= 0) this.band(face, length, holes, s.h - 0.12, tall + 0.1, d + 0.08, f.bandLook)
            const low = sh.style.outer.length > 1 ? sh.style.outer[0].to : 0.85
            if (k === 0) this.band(face, length, holes, low - 0.06, 0.12, 0.1, f.bandLook)
          }),
        )
      })
      b.side(face, 0, (length) =>
        this.g.with({ base: 0, room: -1 }, () => {
          const top = b.top - SLAB
          const ey = f.eave[0] > 0 ? Math.max(top - 0.1, ...every.map((h) => h.y1 + 0.3)) : top + 0.1
          if (sh.name === 'administration') this.eave(face, length, b.top - 0.3)
          else this.eave(face, length, ey)
          this.piers(face, length, every, 0, Math.min(ey, top + 0.1))
        }),
      )
    }
  }
}

function hut(fr: Front, look: Look, lo: V, hi: V, cap: Look, over = 0.4): void {
  fr.mass(look, lo, hi, ['ny', 'py'], 0.25)
  fr.mass(cap, [lo[0] - over, hi[1], lo[2] - over], [hi[0] + over, hi[1] + 0.2, hi[2] + over], [], 0.2)
}

function louvres(fr: Front, x0: number, x1: number, y0: number, y1: number, z: number, look: Look): void {
  fr.thin(L.dark, [x0, y0, z - 0.02], [x1, y1, z + 0.02], [])
  for (let y = y0 + 0.05; y < y1 - 0.05; y += 0.16) fr.thin(look, [x0, y, z - 0.08], [x1, y + 0.06, z + 0.08], [])
}

function dormer(fr: Front, x: number, y: number, z: number, yaw: number, wall: Look, roof: Look): void {
  fr.g.at([x, y, z], yaw, () => {
    fr.mass(wall, [-0.9, -0.6, -2.6], [0.9, 1.3, 0], ['ny', 'nz', 'py'], 0.25)
    fr.thin(L.screen, [-0.6, 0.25, 0], [0.6, 1.1, 0.03])
    fr.thin(L.frame, [-0.03, 0.25, 0], [0.03, 1.1, 0.06])
    fr.thin(L.trimLight, [-0.7, 0.15, 0], [0.7, 0.25, 0.15])
    fr.g.with({ mode: 'map', density: 0.25, room: -1 }, () =>
      fr.g.at([0, 0, -3.2], 0, () =>
        fr.g.prism(
          roof,
          [
            [-1.15, 1.25],
            [1.15, 1.25],
            [0, 2.0],
          ],
          3.5,
        ),
      ),
    )
    for (const yaw of [Math.PI / 2, -Math.PI / 2])
      fr.g.at([0, 0, 0], yaw, () => {
        const [from, to] = yaw > 0 ? [-0.3, 3.2] : [-3.2, 0.3]
        fr.site.slope(from, to, [-1.15, 1.25], [0, 2.0], 0.1, roof.surface)
      })
  })
}

function monitor(fr: Front, half: number, wide: number, y: number, tall: number, roof: Look): void {
  fr.mass(L.iron, [-half, y - 1, -wide], [half, y + tall, wide], ['ny', 'py'], 0.2)
  for (const s of [-1, 1]) louvres(fr, -half + 0.3, half - 0.3, y + 0.1, y + tall - 0.1, s * (wide + 0.03), L.grey)
  fr.g.with({ mode: 'map', density: 0.2, room: -1 }, () =>
    fr.g.at([-half - 0.4, y + tall, 0], Math.PI / 2, () =>
      fr.g.prism(
        roof,
        [
          [-wide - 0.5, 0],
          [wide + 0.5, 0],
          [0, 0.7],
        ],
        2 * half + 0.8,
      ),
    ),
  )
  for (const s of [-1, 1])
    fr.site.slope(-half - 0.4, half + 0.4, [s * (wide + 0.5), y + tall], [0, y + tall + 0.7], 0.1, roof.surface)
}

function cooler(fr: Front, x: number, y: number, z: number): void {
  fr.mass(L.grey, [x - 1.2, y + 0.2, z - 0.8], [x + 1.2, y + 1.5, z + 0.8], [], 0.2)
  for (const o of [-0.6, 0.6])
    fr.g.with({ mode: 'probe', cast: true, room: -1 }, () => {
      fr.g.cyl(L.dark, [x + o, y + 1.5, z], [x + o, y + 1.7, z], 0.45, 0.45, 12)
      fr.g.box(L.steel, [x + o - 0.05, y, z - 0.7], [x + o + 0.05, y + 0.2, z + 0.7], ['ny', 'py'])
    })
  louvres(fr, x - 1.0, x + 1.0, y + 0.4, y + 1.3, z + 0.82, L.steel)
}

function rooftop(fr: Front): void {
  const { b, g, site } = fr
  const t = b.top
  const name = b.shell.name
  const probed = (fn: () => void): void => g.with({ mode: 'probe', cast: true, room: -1, base: t }, fn)
  if (name === 'guard post') {
    hut(fr, L.pale, [-0.6, t, -1.8], [1.4, t + 1.8, 0.2], L.red, 0.5)
    fr.thin(L.screen, [-0.4, t + 0.8, 0.2], [1.2, t + 1.5, 0.23])
    fr.thin(L.screen, [1.4, t + 0.8, -1.6], [1.43, t + 1.5, 0])
    probed(() => {
      g.cyl(L.dark, [-2, t, -1.5], [-2, t + 1.6, -1.5], 0.06, 0.06, 6)
      g.cyl(L.olive, [-2, t + 1.7, -1.2], [-2, t + 1.7, -1.8], 0.2, 0.28, 10)
    })
    site.ledge([-2.06, t, -1.56], [-1.94, t + 1.6, -1.44], 'metal')
  } else if (name === 'dormitory') {
    for (const z of [-5.5, 0, 5.5]) dormer(fr, 4.2, t + 0.8, z, Math.PI / 2, L.ochre, L.ironRust)
    for (const z of [1, 6.5]) dormer(fr, -4.2, t + 0.8, z, -Math.PI / 2, L.ochre, L.ironRust)
    fr.mass(L.brick, [1.8, t, 2.4], [2.8, t + 3.6, 3.4], ['ny'], 0.25)
    fr.thin(L.trimDark, [1.65, t + 3.6, 2.25], [2.95, t + 3.8, 3.55], [])
  } else if (name === 'administration') {
    fr.mass(L.trimLight, [-5.8, t + 3.0, -3.8], [-0.2, t + 3.25, 3.8], [], 0.2)
    louvres(fr, -4.5, -1.5, t + 1.2, t + 2.4, 3.03, L.grey)
    cooler(fr, 5, t, 3)
    cooler(fr, -4.5, t, -7)
    hut(fr, L.sand, [1, t, -1.5], [3.5, t + 1.6, 1.0], L.trimLight)
    fr.mass(L.concreteWarm, [7.4, t + 0.9, -4.5], [8.0, t + 2.4, 4.9], ['ny'], 0.25)
    fr.mass(L.trimLight, [7.2, t + 2.4, -4.8], [8.4, t + 2.7, 5.2], [], 0.2)
    for (let z = -4; z <= 4.5; z += 1.05) fr.thin(L.trimLight, [8.0, t + 0.9, z - 0.1], [8.3, t + 2.4, z + 0.1], ['nx'])
    for (const z of [-3.9, 4.3]) {
      fr.mass(L.trimLight, [8, t - 0.45, z - 0.15], [10.6, t - 0.1, z + 0.15], ['nx'])
    }
    fr.mass(L.trimLight, [10.4, t - 0.45, -4.05], [10.7, t - 0.1, 4.45], [])
    for (let z = -3.5; z < 4.2; z += 0.6) {
      fr.thin(L.concreteWarm, [9.3, t - 0.35, z], [10.4, t - 0.15, z + 0.12], ['nx', 'px'])
      site.ledge([9.3, t - 0.35, z], [10.4, t - 0.15, z + 0.12], 'concrete', 'shoot')
    }
    site.ledge([9.3, t - 0.35, -3.75], [10.4, t - 0.15, 4.15], 'concrete', 'move')
  } else if (name === 'laboratory') {
    fr.mass(L.concreteWarm, [1.5, t + 2.75, -7.5], [6.5, t + 2.95, -2.5], [], 0.2)
    louvres(fr, 2.5, 5.5, t + 1.0, t + 2.2, -2.97, L.grey)
    probed(() => {
      for (const x of [2.6, 3.4]) site.ledge([x - 0.16, t + 2.9, -6.56], [x + 0.16, t + 4.6, -6.24], 'metal')
      for (const x of [2.6, 3.4]) g.cyl(L.steel, [x, t + 2.9, -6.4], [x, t + 4.6, -6.4], 0.18, 0.18, 10)
      lattice(site, 5.4, t + 2.95, -3.6, 4, 0.6, 0.2, L.steel, 0.04)
    })
  } else if (name === 'canteen') {
    g.at([-1.5, 0, 0], Math.PI / 2, () => monitor(fr, 4.5, 1.1, t + 1.0, 1.0, L.iron))
    fr.mass(L.steel, [3.6, t, -0.8], [6.2, t + 2.2, 1.2], ['ny'], 0.2)
    louvres(fr, 3.8, 6.0, t + 1.2, t + 2.0, 1.23, L.grey)
  } else if (name === 'workshop') {
    monitor(fr, 5.5, 1.6, t + 2.2, 1.2, L.iron)
    chimney(site, -5, t + 1, 3.5, 4.5, 0.4)
    site.ledge([-6, t + 0.85, -4.85], [3, t + 1.55, -4.15], 'metal')
    for (const x of [-6, -1.5]) site.ledge([x - 0.27, t + 0.8, -4.77], [x + 0.27, t + 2.6, -4.23], 'metal')
    probed(() => {
      g.cyl(L.steel, [-6, t + 1.2, -4.5], [3, t + 1.2, -4.5], 0.35, 0.35, 10)
      for (const x of [-6, -1.5]) g.cyl(L.steel, [x, t + 0.8, -4.5], [x, t + 2.6, -4.5], 0.3, 0.3, 10)
    })
  } else if (name === 'radio hut') {
    hut(fr, L.siding, [-1, t + 0.6, -0.8], [1, t + 2.3, 0.8], L.ironRust, 0.3)
    louvres(fr, -0.7, 0.7, t + 1.6, t + 2.2, 0.83, L.woodDark)
    probed(() => {
      for (const x of [-3, 3]) {
        g.cyl(L.steel, [x, t + 1.2, 0], [x, t + 5, 0], 0.04, 0.03, 6)
        for (let k = 0; k < 4; k++)
          g.beam(L.steel, [x, t + 4 + k * 0.25, -0.8 + k * 0.1], [x, t + 4 + k * 0.25, 0.8 - k * 0.1], 0.03)
      }
    })
  } else if (name === 'bunker') {
    fr.mass(L.concreteDark, [2.2, t + 1.3, -3.8], [4.8, t + 1.55, -1.2], [], 0.2)
    vent(site, 3.5, t + 1.55, -3.0, 0.6)
  }
}

export function facades(site: Site, built: Built[]): void {
  for (const b of built) {
    const f = FACADES[b.shell.name]
    if (!f) continue
    const fr = new Front(site, b, f)
    fr.dress()
    b.run(() => site.g.with({ base: b.top, room: -1 }, () => rooftop(fr)))
  }
}
