import type {
  Hazard,
  HazardKind,
  Lamp,
  Pane,
  Room,
  Solid,
  Spawn,
  Spot,
  SpotKind,
  Surface,
  Puddle,
} from '../../src/sim/level.ts'
import type { Box, Placed, Shot, Zone } from '../../src/view/world/format.ts'
import type { Look } from './looks.ts'
import { add, Dice, round, roundV, turn, yawTo } from './math.ts'
import type { V } from './math.ts'
import { atOf, dirOf, Geo, xf } from './mesh.ts'
import type { Side, Xf } from './mesh.ts'

export interface Spec {
  size: V
  ledges: number[]
}

export type Support = 'ground' | 'floor' | 'wall' | 'ceiling' | 'on' | 'free'

export interface Thing {
  id: number
  label: string
  family: string
  box: Box
  support: Support
  on: number
  solid: number
  blocks: boolean
}

export interface Doorway {
  label: string
  building: string
  box: Box
  at: V
  width: number
  outer: boolean
}

export interface Decal {
  cell: number
  at: V
  u: V
  v: V
  alpha: number
  room: number
  tint: V
}

export interface Leaf {
  at: V
  w: number
  h: number
  yaw: number
  cell: number
  tint: V
}

export interface Portal {
  at: V
  dir: V
  w: number
  h: number
  room: number
  sun: number
}

export interface Fixture extends Lamp {
  kind: 'hang' | 'tube' | 'wall' | 'desk' | 'glow'
  dir: V
  room: number
}

export interface Paint {
  kind: 'road' | 'pave' | 'path' | 'yard'
  box: [number, number, number, number]
}

export interface Building {
  name: string
  box: Box
  floors: number
  upper: boolean
}

export interface PlaceOpts {
  scale?: number
  on?: Thing
  support?: Support
  solid?: boolean | Surface
  tilt?: [number, number]
  tint?: V
  hazard?: number
  shrink?: number
  label?: string
}

const SURFACE_OF: Record<string, Surface> = {
  desk: 'metal',
  rack: 'metal',
  shelves: 'metal',
  cart: 'metal',
  welder: 'metal',
  compressor: 'metal',
  chest: 'metal',
  stove: 'metal',
  car: 'cloth',
  barrier: 'concrete',
  drum: 'metal',
  barrel: 'metal',
  utility: 'metal',
  bed: 'metal',
  daybed: 'cloth',
  armchair: 'cloth',
  boulder: 'stone',
  boulder2: 'stone',
  stone: 'stone',
  stone2: 'stone',
}

const TREAD = 0.08

export class Site {
  g = new Geo()
  dice = new Dice(1974)
  solids: Solid[] = []
  owners: number[] = []
  panes: Pane[] = []
  hazards: Hazard[] = []
  rooms: Room[] = []
  zones: Zone[] = []
  groups: Box[] = []
  spawns: Spawn[] = []
  spots: Spot[] = []
  puddles: Puddle[] = []
  lamps: Fixture[] = []
  props: Placed[] = []
  things: Thing[] = []
  doors: Doorway[] = []
  decals: Decal[] = []
  leaves: Leaf[] = []
  paint: Paint[] = []
  buildings: Building[] = []
  shots: Shot[] = []
  keep: Box[] = []
  held: (() => number)[] = []
  ledges = Infinity
  fixtures: Box[] = []
  portals: Portal[] = []
  moods: number[] = []
  specs: Record<string, Spec>
  group = -1
  current = -1

  constructor(specs: Record<string, Spec>) {
    this.specs = specs
  }

  solid(lo: V, hi: V, surface: Surface, only?: 'move' | 'shoot'): number {
    const c: V = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]
    const h: V = [Math.abs(hi[0] - lo[0]) / 2, Math.abs(hi[1] - lo[1]) / 2, Math.abs(hi[2] - lo[2]) / 2]
    return this.turned(this.g.world(c), h, this.yaw(), surface, only)
  }

  yaw(): number {
    const x = this.g.s.frame.x
    return Math.atan2(-x[2], x[0])
  }

  turned(c: V, h: V, yaw: number, surface: Surface, only?: 'move' | 'shoot'): number {
    if (h[0] < 0.005 || h[1] < 0.005 || h[2] < 0.005) return -1
    let y = yaw
    let e = h
    const q = Math.round(y / (Math.PI / 2))
    if (Math.abs(y - (q * Math.PI) / 2) < 1e-4) {
      if (Math.abs(q) % 2 === 1) e = [h[2], h[1], h[0]]
      y = 0
    }
    const s: Solid = { c: roundV(c), h: roundV(e), yaw: round(y, 10000), surface }
    if (only) s.only = only
    this.owners.push(this.current)
    return this.solids.push(s) - 1
  }

  ledge(lo: V, hi: V, surface: Surface, only?: 'move' | 'shoot'): void {
    const c = this.g.world([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2])
    const h: V = [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2]
    const yaw = this.yaw()
    const owner = this.current
    this.held.push(() => {
      this.current = owner
      return this.turned(c, h, yaw, surface, only)
    })
  }

  slope(x0: number, x1: number, a: [number, number], b: [number, number], thick: number, surface: Surface): void {
    const n = Math.max(1, Math.ceil(Math.abs(b[1] - a[1]) / TREAD))
    for (let i = 0; i < n; i++) {
      const z0 = a[0] + ((b[0] - a[0]) * i) / n
      const z1 = a[0] + ((b[0] - a[0]) * (i + 1)) / n
      const y = a[1] + ((b[1] - a[1]) * (i + 0.5)) / n
      this.ledge([x0, y - thick, Math.min(z0, z1)], [x1, y, Math.max(z0, z1)], surface)
    }
  }

  settle(): void {
    this.ledges = this.solids.length
    const before = this.current
    for (const put of this.held) put()
    this.current = before
    this.held = []
  }

  wall(look: Look, lo: V, hi: V, skip: Side[] = [], top?: Look): void {
    this.g.box(look, lo, hi, skip, top)
    this.solid(lo, hi, look.surface)
  }

  bounds(lo: V, hi: V, f: Xf = this.g.s.frame): Box {
    const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
    for (let i = 0; i < 8; i++) {
      const p = atOf(f, [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]])
      for (let k = 0; k < 3; k++) {
        b[k] = Math.min(b[k], p[k])
        b[k + 3] = Math.max(b[k + 3], p[k])
      }
    }
    return b.map((v) => round(v)) as Box
  }

  thing(label: string, family: string, box: Box, support: Support, build?: () => void, on = -1): Thing {
    const t: Thing = { id: this.things.length, label, family, box, support, on, solid: -1, blocks: false }
    this.things.push(t)
    if (build) {
      const before = this.current
      const first = this.solids.length
      this.current = t.id
      build()
      this.current = before
      if (this.solids.length > first) {
        t.solid = first
        t.blocks = true
      }
    }
    return t
  }

  made(
    label: string,
    family: string,
    at: V,
    yaw: number,
    size: V,
    build: () => void,
    support: Support = 'floor',
    on = -1,
  ): Thing {
    const f = xf(this.g.world(at), yaw + this.yaw())
    const box = this.bounds([-size[0] / 2, 0, -size[2] / 2], [size[0] / 2, size[1], size[2] / 2], f)
    return this.thing(label, family, box, support, () => this.g.with({ frame: f, plane: null }, build), on)
  }

  put(prop: string, at: V, yaw = 0, o: PlaceOpts = {}): Thing {
    const spec = this.specs[prop]
    if (!spec) throw Error(`unknown prop ${prop}`)
    const k = o.scale ?? 1
    const w = this.g.world(at)
    const y = yaw + this.yaw()
    const [sx, sy, sz] = spec.size.map((v) => v * k)
    const p: Placed = {
      prop,
      at: roundV(w),
      yaw: round(y, 10000),
      scale: round(k),
      room: this.g.s.room,
      group: this.group,
    }
    if (o.tilt) p.tilt = o.tilt
    if (o.tint) p.tint = o.tint
    if (o.hazard !== undefined) p.hazard = o.hazard
    this.props.push(p)
    const box = this.bounds([-sx / 2, 0, -sz / 2], [sx / 2, sy, sz / 2], xf(w, y))
    const blocks = o.solid ?? (!o.on && o.hazard === undefined && sy > 0.45 && Math.max(sx, sz) > 0.5)
    const support = o.support ?? (o.on ? 'on' : this.g.s.room >= 0 ? 'floor' : 'ground')
    return this.thing(
      o.label ?? prop,
      'prop',
      box,
      support,
      () => {
        if (!blocks) return
        const m = o.shrink ?? 0.92
        const surface = typeof blocks === 'string' ? blocks : (SURFACE_OF[prop] ?? 'wood')
        const top = prop === 'bed' ? 0.6 * k : sy
        this.turned([w[0], w[1] + top / 2, w[2]], [(sx / 2) * m, top / 2, (sz / 2) * m], y, surface)
      },
      o.on?.id ?? -1,
    )
  }

  top(prop: string): number {
    const s = this.specs[prop]
    return s.ledges.length ? s.ledges[s.ledges.length - 1] : s.size[1]
  }

  size(prop: string): V {
    return this.specs[prop].size
  }

  hazard(kind: HazardKind, at: V): void {
    const w = this.g.world(at)
    const index = this.hazards.length
    const k = kind === 'tank' ? 1.7 : 1.05
    const prop = kind === 'tank' ? 'tank' : 'barrel'
    const s = this.size(prop)
    this.hazards.push({ at: roundV(w), kind, r: round((s[0] * k) / 2), h: round(s[1] * k) })
    this.put(prop, at, this.dice.range(0, 6.28), { scale: k, hazard: index, label: `hazard ${kind}` })
  }

  spot(kind: SpotKind, at: V, toward: V): void {
    const w = this.g.world(at)
    this.spots.push({ at: roundV(w), yaw: round(yawTo(w, this.g.world(toward))), kind })
  }

  lamp(kind: Fixture['kind'], at: V, power: number, color: V = [1, 0.72, 0.45], dir: V = [0, -1, 0], range = 7): void {
    this.lamps.push({
      kind,
      at: roundV(this.g.world(at)),
      color,
      power,
      range,
      dir: roundV(dirOf(this.g.s.frame, dir)),
      room: this.g.s.room,
    })
  }

  decal(cell: number, at: V, right: V, w: number, h: number, alpha = 1, up: V = [0, 1, 0], tint: V = [1, 1, 1]): void {
    const f = this.g.s.frame
    this.decals.push({
      cell,
      at: atOf(f, at),
      u: dirOf(f, [right[0] * w, right[1] * w, right[2] * w]),
      v: dirOf(f, [up[0] * h, up[1] * h, up[2] * h]),
      alpha,
      room: this.g.s.room,
      tint,
    })
  }

  shot(name: string, at: V, look: V, off?: Shot['off']): void {
    const s: Shot = { name, at: roundV(this.g.world(at)), look: roundV(this.g.world(look)) }
    if (off) s.off = off
    this.shots.push(s)
  }

  reserve(lo: V, hi: V): void {
    this.keep.push(this.bounds(lo, hi))
  }
}

export const offset = (at: V, yaw: number, d: V): V => add(at, turn(d, yaw))
