import type { Box } from '../../src/view/world/format.ts'
import type { Built, Edge, Space } from './building.ts'
import { aspect, cell } from './decals.ts'
import {
  bookRow,
  bottles,
  console_,
  counter,
  dishes,
  filing,
  lockers,
  mainframe,
  mattress,
  radiator,
  stack,
  vessel,
  wallShelf,
  workbench,
} from './furniture.ts'
import type { Piece } from './furniture.ts'
import { L } from './looks.ts'
import type { V } from './math.ts'
import { pendant, pipeRun, tubeLight } from './parts.ts'
import { offset } from './site.ts'
import type { Site, Thing } from './site.ts'
import { isWay } from './walls.ts'

type Clutter = 'office' | 'lab' | 'radio' | 'food' | 'tools' | 'home' | 'army' | 'books' | 'none'

interface Item {
  prop?: string
  piece?: Piece
  turn?: number
  clutter?: Clutter
  hero?: string
  seat?: string
  tall?: number
  w: number
  h: number
  d: number
}

interface Recipe {
  items: string[]
  fill: number
  light: 'pendant' | 'tube' | 'none'
  walls: string[]
  island?: string
  power?: number
}

const P = (prop: string, clutter: Clutter = 'none', more: Partial<Item> = {}): Omit<Item, 'w' | 'h' | 'd'> => ({
  prop,
  clutter,
  ...more,
})
const M = (piece: Piece, clutter: Clutter = 'none', more: Partial<Item> = {}): Omit<Item, 'w' | 'h' | 'd'> => ({
  piece,
  clutter,
  ...more,
})

const ITEMS: Record<string, Omit<Item, 'w' | 'h' | 'd'>> = {
  desk: P('desk', 'office', { seat: 'chair' }),
  deskTv: P('desk', 'office', { seat: 'chair', hero: 'tv' }),
  deskRadio: P('desk', 'radio', { seat: 'chair', hero: 'radio' }),
  deskScope: P('desk', 'lab', { seat: 'stool', hero: 'scope' }),
  deskLamp: P('desk', 'office', { seat: 'chair', hero: 'lamp' }),
  bench: M(counter(2.4), 'lab', { hero: 'chem', seat: 'stool' }),
  bench2: M(counter(1.8, L.wood, L.teal), 'lab', { hero: 'microscope' }),
  console: M(console_(2.2), 'none', { seat: 'chair' }),
  mainframe: M(mainframe(3)),
  mainframe2: M(mainframe(2)),
  vessel: M(vessel()),
  filing: M(filing(3), 'office'),
  filing1: M(filing(1), 'office'),
  lockers: M(lockers(4)),
  lockers2: M(lockers(3, L.olive)),
  lockers3: M(lockers(3, L.grey)),
  kitchen: M(counter(2.4, L.steel, L.enamel), 'food', { hero: 'kettle' }),
  kitchen2: M(counter(1.8, L.wood, L.olive), 'food'),
  stove: P('stove', 'none', { hero: 'pot' }),
  work: M(workbench(2.4), 'tools', { tall: 1.9 }),
  bed: P('bed', 'home', { tall: 0.9 }),
  desk2: P('desk', 'office', { seat: 'chair', hero: 'lamp' }),
  pair: P('desk', 'radio', { seat: 'chair', hero: 'scope' }),
  low: M(counter(2.0, L.wood, L.grey), 'lab', { hero: 'scope' }),
  prep: M(counter(2.0, L.steel, L.grey), 'food'),
  maptable: P('table3', 'office'),
  mess: P('table3', 'home', { seat: 'chair' }),
  daybed: P('daybed', 'none', { tall: 0.95 }),
  night: P('nightstand', 'home'),
  rack: P('rack', 'army'),
  rackLab: P('rack', 'lab'),
  rackFood: P('rack', 'food'),
  shelves: P('shelves', 'tools'),
  shelvesArmy: P('shelves', 'army'),
  books: P('bookshelf', 'books'),
  drawers: P('drawers', 'office'),
  cabinet: P('cabinet', 'home'),
  cabinetTv: P('cabinet', 'none', { hero: 'tv' }),
  cupboard: P('cupboard', 'food'),
  files: P('files', 'office'),
  armchair: P('armchair'),
  seat: P('bench'),
  crate: P('crate', 'army'),
  case: P('case', 'army', { turn: Math.PI / 2 }),
  cart: P('cart', 'tools'),
  welder: P('welder'),
  compressor: P('compressor', 'none', { turn: Math.PI / 2 }),
  chest: P('chest'),
  drum: P('drum'),
  drill: P('table2', 'none', { hero: 'drill' }),
  chalk: P('chalkboard'),
  ladder: P('ladder'),
  side: P('table2', 'home'),
  sideArmy: P('table2', 'army', { seat: 'chair' }),
  bin: P('bin', 'tools'),
}

type Spot4 = [string, number, number, number]
const back = (a: string, b: string, x: number, z: number, d = 0.5): Spot4[] => [
  [a, x, z + d, 0],
  [b, x, z - d, Math.PI],
]
const CLUSTERS: Record<string, Spot4[]> = {
  works: [
    ['work', 3.5, -1.5, 0],
    ['cart', 3.2, 0.2, 0.3],
    ['crate', -3.5, 3.5, 1.4],
    ['case', -3.4, 5, 1.7],
    ['drum', 5, 4.5, 0],
    ['drum', 5.7, 4.9, 1],
    ['chest', 0.5, 1.5, 0.5],
    ['drill', -0.5, 4.5, 2.8],
    ['crate', 0.2, -4.8, 0.2],
  ],
  lobby: [
    ['desk', 2.5, -1.2, 0],
    ['seat', 3, 3.2, Math.PI],
    ['armchair', -2.5, 3.4, Math.PI + 0.3],
    ['side', -1.2, 3.6, Math.PI],
    ['files', -2, -2.6, 0],
  ],
  office: [...back('deskLamp', 'desk', -2.6, 0), ...back('deskTv', 'desk', 2.8, 0)],
  control: [...back('pair', 'deskScope', 0, -1.8), ['console', 0, 2.4, 0]],
  bunks: [
    ['mess', 0, -2.2, Math.PI / 2],
    ['crate', -0.8, 2.6, 0],
    ['crate', 0.8, 2.6, 0.1],
    ['seat', 0, 1.6, Math.PI],
  ],
  radio: [['pair', 0.3, 0.6, Math.PI * 0.75]],
  bunker: [['maptable', 0, 0.5, Math.PI / 2]],
  store: [['crate', 0, 0.2, Math.PI / 2]],
}

const RECIPES: Record<string, Recipe> = {
  lobby: {
    items: ['seat', 'files', 'cabinet', 'armchair', 'desk', 'seat', 'books'],
    fill: 0.97,
    light: 'pendant',
    walls: ['notice', 'poster1', 'map', 'poster4'],
    island: 'lobby',
  },
  office: {
    island: 'office',
    items: ['deskLamp', 'filing', 'books', 'desk', 'drawers', 'filing1', 'deskTv', 'armchair'],
    fill: 0.97,
    light: 'pendant',
    walls: ['map', 'chart', 'poster1', 'notice'],
  },
  archive: {
    items: ['filing', 'books', 'filing', 'drawers', 'files', 'shelves', 'desk'],
    fill: 0.97,
    light: 'tube',
    walls: ['notice', 'chart'],
  },
  meeting: {
    items: ['books', 'cabinetTv', 'chalk', 'armchair', 'side', 'drawers'],
    fill: 0.97,
    light: 'pendant',
    walls: ['map', 'chalk', 'poster4', 'chart'],
    island: 'meeting',
  },
  control: {
    island: 'control',
    items: ['console', 'mainframe', 'deskScope', 'mainframe2', 'console', 'filing1', 'deskRadio'],
    fill: 0.97,
    light: 'tube',
    walls: ['chart', 'map', 'chalk', 'poster2'],
  },
  lab: {
    items: ['bench', 'rackLab', 'bench2', 'deskScope', 'vessel', 'bench', 'lockers3', 'cart'],
    fill: 0.97,
    light: 'tube',
    walls: ['chalk', 'chart', 'poster2', 'danger'],
    island: 'lab',
  },
  store: {
    island: 'store',
    items: ['rack', 'shelvesArmy', 'crate', 'case', 'rack', 'bin', 'drum'],
    fill: 0.97,
    light: 'pendant',
    walls: ['keepout', 'notice'],
  },
  dining: {
    items: ['cabinet', 'seat', 'side', 'cupboard', 'cabinetTv', 'seat', 'kitchen2'],
    fill: 0.97,
    light: 'pendant',
    walls: ['poster3', 'notice', 'poster1', 'poster4'],
    island: 'dining',
  },
  kitchen: {
    items: ['kitchen', 'stove', 'stove', 'kitchen2', 'rackFood', 'cupboard', 'rackFood'],
    fill: 0.95,
    light: 'tube',
    walls: ['notice', 'poster3'],
  },
  bunks: {
    island: 'bunks',
    items: ['bed', 'night', 'bed', 'bed', 'night', 'bed', 'lockers3', 'bed', 'night', 'bed', 'cabinet'],
    fill: 0.95,
    light: 'pendant',
    walls: ['poster4', 'poster1', 'notice', 'poster3'],
  },
  lounge: {
    items: ['daybed', 'armchair', 'cabinetTv', 'side', 'books', 'armchair'],
    fill: 0.97,
    light: 'pendant',
    walls: ['poster1', 'map', 'poster4'],
    island: 'cards',
  },
  radio: {
    island: 'radio',
    items: ['deskRadio', 'mainframe2', 'console', 'deskScope', 'rack', 'filing1'],
    fill: 0.95,
    light: 'pendant',
    walls: ['map', 'chart', 'notice'],
  },
  works: {
    items: ['work', 'shelves', 'welder', 'drill', 'compressor', 'chest', 'lockers2', 'cart', 'drum', 'work', 'ladder'],
    fill: 0.97,
    light: 'pendant',
    walls: ['poster3', 'danger', 'notice', 'keepout'],
    power: 1.6,
    island: 'works',
  },
  guard: {
    items: ['deskLamp', 'lockers2', 'filing1', 'crate', 'sideArmy', 'seat'],
    fill: 0.97,
    light: 'pendant',
    walls: ['map', 'notice', 'poster2'],
  },
  bunker: {
    island: 'bunker',
    items: ['console', 'rack', 'deskRadio', 'lockers2', 'crate', 'shelvesArmy', 'mainframe2', 'sideArmy'],
    fill: 0.97,
    light: 'tube',
    walls: ['map', 'contain', 'chart', 'danger'],
  },
  hall: {
    items: ['seat', 'filing1', 'cabinet', 'armchair', 'side'],
    fill: 0.6,
    light: 'pendant',
    walls: ['notice', 'poster1', 'poster3'],
  },
  empty: { items: ['seat', 'filing', 'cabinet', 'books'], fill: 0.7, light: 'pendant', walls: ['notice', 'map'] },
}

interface Cursor {
  i: number
  used: Record<string, number>
}

const ONCE = new Set([
  'lockers3',
  'lockers',
  'cart',
  'welder',
  'compressor',
  'drill',
  'ladder',
  'vessel',
  'chalk',
  'cabinetTv',
  'deskTv',
  'chest',
  'daybed',
  'mainframe',
])

const CLUTTER: Record<string, string[]> = {
  office: ['#stack', 'clipboard', '#stack', '#papers', '#books', 'thermos'],
  lab: ['#bottles', 'meter', 'clipboard', '#bottles', 'medkit', 'scope'],
  radio: ['meter', 'scope', 'clipboard', 'thermos', '#stack'],
  food: ['#dishes', 'pot', '#dishes', '#dishes', 'thermos', '#dishes'],
  tools: ['toolbox', 'oiltin', '#stack', 'oiltin', 'ammo'],
  home: ['#stack', 'thermos', '#dishes', '#books', '#stack'],
  army: ['ammo', 'box', 'medkit', '#stack', 'jerrycan', 'crate2', 'box'],
  books: ['#books', '#books', 'books', '#books', '#stack'],
}

const hits = (a: Box, b: Box, m = 0): boolean =>
  a[0] < b[3] + m && a[3] > b[0] - m && a[1] < b[4] + m && a[4] > b[1] - m && a[2] < b[5] + m && a[5] > b[2] - m

class Dresser {
  site: Site
  taken: Box[] = []
  isles: Box[] = []
  constructor(site: Site) {
    this.site = site
  }

  item(name: string): Item {
    const it = ITEMS[name]
    if (!it) throw Error(`unknown item ${name}`)
    if (it.piece) return { ...it, w: it.piece.w, h: it.piece.h, d: it.piece.d }
    const s = this.site.size(it.prop ?? '')
    return it.turn ? { ...it, w: s[2], h: s[1], d: s[0] } : { ...it, w: s[0], h: s[1], d: s[2] }
  }

  free(b: Box, m = 0.05): boolean {
    return !this.taken.some((t) => hits(t, b, m)) && !this.site.keep.some((t) => hits(t, b))
  }

  clutter(
    kind: Clutter | undefined,
    on: Thing,
    w: number,
    d: number,
    y: number,
    from = -0.5,
    to = 0.5,
    dense = 0.7,
  ): void {
    const s = this.site
    if (!kind || kind === 'none') return
    const list = CLUTTER[kind]
    let x = from * w + 0.08
    const end = to * w - 0.08
    while (x < end - 0.15) {
      const c = s.dice.pick(list)
      const z = s.dice.range(-d * 0.2, d * 0.15)
      if (c.startsWith('#')) {
        const cw = c === '#papers' ? 0.6 : 0.4
        if (x + cw > end) break
        const at: V = [x + cw / 2, y, z]
        s.g.with({ mode: 'probe', cast: true, grime: 0 }, () => {
          if (c === '#stack') stack(s, at)
          else if (c === '#books') bookRow(s, at, 0.38)
          else if (c === '#dishes') dishes(s, [at[0] - 0.08, y, z])
          else if (c === '#bottles') bottles(s, [at[0] - 0.15, y, z - 0.05], 3)
          else s.decal(cell('papers'), [at[0], y + 0.006, z], [1, 0, 0], 0.55, 0.5, 1, [0, 0, -1])
        })
        x += cw + s.dice.range(0.05, 0.3) / dense
        continue
      }
      const sz = s.size(c)
      const k = c === 'basket' || c === 'box' || c === 'crate2' || c === 'jerrycan' ? (d < 0.65 ? 0.8 : 1) : 1
      if (x + sz[0] * k > end || sz[2] * k > d) {
        if (sz[2] * k > d || x + 0.3 > end) break
        x += 0.2
        continue
      }
      s.put(
        c,
        [x + (sz[0] * k) / 2, y, Math.max(-d / 2 + (sz[2] * k) / 2, Math.min(d / 2 - (sz[2] * k) / 2, z))],
        s.dice.range(-0.25, 0.25),
        { on, scale: k },
      )
      x += sz[0] * k + s.dice.range(0.04, 0.35) / dense
    }
  }

  place(it: Item, at: V, yaw: number): Thing {
    const s = this.site
    let made: Thing | undefined
    s.g.at(at, yaw, () => {
      const t = it.piece ? it.piece.make(s) : s.put(it.prop ?? '', [0, 0, 0], it.turn ?? 0, { solid: it.h > 0.4 })
      made = t
      this.taken.push(t.box)
      const prop = it.prop ?? ''
      if (prop === 'bed') mattress(s, t, [0, 0, 0], 0)
      const spec = prop ? s.specs[prop] : undefined
      const shelf = ['rack', 'shelves', 'bookshelf', 'drawers', 'cupboard'].includes(prop)
      if (shelf && spec) {
        const low = prop === 'drawers' ? 1.0 : prop === 'cupboard' ? 1.1 : 0.2
        spec.ledges.forEach((y, i) => {
          const room = (spec.ledges[i + 1] ?? y + 0.6) - y
          if (y < low || room < 0.26 || y > 2.1) return
          const kind = room < 0.4 && it.clutter !== 'books' ? 'home' : it.clutter
          this.clutter(kind, t, it.w - 0.1, Math.min(it.d, 0.5), y, -0.5, 0.5, 1.2)
        })
        return
      }
      if (prop === 'crate' || prop === 'case' || prop === 'bin') {
        const y = s.top(prop)
        if (s.dice.chance(0.6))
          s.put(prop === 'bin' ? 'toolbox' : 'crate2', [0, y, 0], s.dice.range(-0.1, 0.1), {
            on: t,
            scale: prop === 'case' ? 0.9 : 1,
          })
        else this.clutter(it.clutter, t, it.w, it.d, y)
        return
      }
      const y = it.piece ? it.h : s.top(prop)
      if (it.hero) {
        const hs = s.size(it.hero)
        const hx = it.hero === 'pot' || it.hero === 'drill' ? 0 : -it.w / 2 + hs[0] / 2 + 0.15
        const hz = it.hero === 'pot' ? 0.05 : Math.min(0, -it.d / 2 + hs[2] / 2 + 0.12)
        s.put(it.hero, [hx, y, hz], it.hero === 'drill' ? 0 : s.dice.range(-0.15, 0.15), { on: t })
        if (it.hero === 'lamp') {
          s.g.with({ mode: 'probe', cast: false }, () =>
            s.g.cyl(L.bulb, [hx, y + 0.2, hz + 0.04], [hx, y + 0.25, hz + 0.04], 0.04, 0.03, 8),
          )
          s.lamp('desk', [hx, y + 0.45, hz + 0.25], 0.25, [1, 0.7, 0.4], [0, -1, 0], 3)
        }
        this.clutter(it.clutter, t, it.w, it.d, y, (hx + hs[0] / 2) / it.w + 0.05, 0.5)
      } else if (prop !== 'bed' && prop !== 'chest') this.clutter(it.clutter, t, it.w, it.d, y)
      if (it.seat) {
        const sx = s.dice.range(-0.3, 0.3)
        const seat: V = [sx, 0, it.d / 2 + 0.3]
        const b = s.bounds([sx - 0.3, 0, it.d / 2], [sx + 0.3, 1, it.d / 2 + 0.6])
        if (!s.keep.some((k) => hits(k, b))) {
          const c = s.put(it.seat, seat, Math.PI + s.dice.range(-0.5, 0.5), { solid: false })
          this.taken.push(c.box)
        }
      }
    })
    if (!made) throw Error('nothing placed')
    return made
  }

  edge(sp: Space, e: Edge, r: Recipe, cursor: Cursor): void {
    const s = this.site
    e.run(() =>
      s.g.with({ room: sp.zone, mode: 'probe', cast: true }, () => {
        let x = e.from + 0.08
        let guard = 0
        while (x < e.to - 0.5 && guard++ < 40 && r.items.length) {
          let placed = false
          for (let tries = 0; tries < r.items.length && !placed; tries++) {
            const name = r.items[(cursor.i + tries) % r.items.length]
            const cap = r.items.filter((n) => n === name).length * (name === 'bed' ? 4 : 3)
            if ((cursor.used[name] ?? 0) >= (ONCE.has(name) ? 1 : cap)) continue
            const it = this.item(name)
            const tall = it.tall ?? it.h + (it.hero ? 0.45 : 0)
            if (x + it.w > e.to - 0.05) continue
            const blocked = e.holes.some(
              (h) =>
                Math.abs(h.at - (x + it.w / 2)) < h.w / 2 + it.w / 2 + (isWay(h) ? 0.3 : 0.05) &&
                (isWay(h) || tall > h.y0 + 0.05),
            )
            if (blocked) continue
            const cx = x + it.w / 2
            const cz = -e.depth - 0.04 - it.d / 2
            const b = s.bounds([cx - it.w / 2, 0.05, cz - it.d / 2], [cx + it.w / 2, it.h, cz + it.d / 2])
            const front = s.bounds(
              [cx - it.w / 2 + 0.1, 0.05, cz - it.d / 2 - 1.0],
              [cx + it.w / 2 - 0.1, 1, cz - it.d / 2 - 0.1],
            )
            if (!this.free(b) || this.taken.some((t) => hits(t, front))) continue
            if (!s.dice.chance(r.fill)) {
              x += it.w * 0.8
              placed = true
              break
            }
            this.place(it, [cx, 0, cz], Math.PI)
            cursor.used[name] = (cursor.used[name] ?? 0) + 1
            cursor.i += tries + 1
            if (
              tall < 1.5 &&
              it.w > 1 &&
              s.dice.chance(0.45) &&
              !e.holes.some((h) => Math.abs(h.at - cx) < h.w / 2 + 0.7)
            )
              s.g.with({ cast: true, grime: 0.1 }, () =>
                wallShelf(s, cx, Math.max(1.75, tall + 0.4), -e.depth, Math.min(1.4, it.w)),
              )
            x += it.w + s.dice.range(0.06, 0.3)
            placed = true
          }
          if (!placed) x += 0.3
        }
        this.walls(sp, e, r)
      }),
    )
  }

  walls(sp: Space, e: Edge, r: Recipe): void {
    const s = this.site
    const z = -e.depth - 0.008
    for (const h of e.holes) {
      if (isWay(h) || h.at < e.from || h.at > e.to) continue
      if (e.outer && h.y0 > 0.85 && h.w > 1) {
        const rad = radiator(Math.min(1.3, h.w - 0.2))
        const b = s.bounds([h.at - rad.w / 2, 0.1, -e.depth - 0.3], [h.at + rad.w / 2, 0.7, -e.depth - 0.05])
        if (this.free(b, 0)) s.g.at([h.at, 0, -e.depth - 0.14], Math.PI, () => rad.make(s))
      }
    }
    let x = e.from + 0.6
    while (x < e.to - 0.6) {
      const name = s.dice.pick(r.walls)
      const w = aspect(name) > 1 ? 0.6 : name === 'chalk' || name === 'map' ? 1.5 : 1.0
      const h = w * aspect(name)
      const cx = x + w / 2
      const cy = 1.75
      if (cx + w / 2 > e.to - 0.3) break
      const clear = !e.holes.some((o) => Math.abs(o.at - cx) < o.w / 2 + w / 2 + 0.2)
      const b = s.bounds([cx - w / 2, cy - h / 2 - 0.5, z - 0.5], [cx + w / 2, cy + h / 2, z])
      if (clear && !this.taken.some((t) => hits(t, b)) && s.dice.chance(0.7)) {
        const hang = s.dice.chance(0.6) ? 'clock' : 'phone'
        if (s.dice.chance(0.12))
          s.put(hang, [cx, hang === 'clock' ? 2.1 : 1.3, -e.depth - s.size(hang)[2] / 2], Math.PI, {
            support: 'wall',
            solid: false,
          })
        else s.decal(cell(name), [cx, cy, z], [-1, 0, 0], w, h, 1)
        x += w + s.dice.range(0.8, 2.5)
      } else x += 0.7
    }
    for (let k = 0; k < (e.to - e.from) / 5 && e.to - e.from > 1.5; k++) {
      const cx = s.dice.range(e.from + 0.6, e.to - 0.6)
      if (e.holes.some((o) => Math.abs(o.at - cx) < o.w / 2 + 0.6)) continue
      if (s.dice.chance(0.5))
        s.decal(cell(s.dice.pick(['leak1', 'leak2'])), [cx, sp.h - 0.7, z + 0.002], [-1, 0, 0], 0.8, 1.4, 0.45)
      else
        s.decal(
          cell(s.dice.pick(['crack1', 'crack2'])),
          [cx, s.dice.range(1.2, 2.4), z + 0.002],
          [-1, 0, 0],
          1.1,
          1.1,
          0.6,
        )
    }
  }

  island(sp: Space, kind: string): void {
    const s = this.site
    const [x0, z0, x1, z1] = sp.rect
    const wide = x1 - x0 >= z1 - z0
    const yaw = wide ? 0 : Math.PI / 2
    const cluster = CLUSTERS[kind]
    if (cluster) {
      const cx = (x0 + x1) / 2
      const cz = (z0 + z1) / 2
      const turnBy = kind === 'office' && !wide ? Math.PI / 2 : kind === 'control' && wide ? Math.PI / 2 : 0
      for (const [name, a, c, yaw] of cluster) {
        const it = this.item(name)
        const at = offset([cx, sp.y, cz], turnBy, [a, 0, c])
        const r = Math.max(it.w, it.d) / 2
        const b = s.bounds([at[0] - r * 0.7, sp.y + 0.1, at[2] - r * 0.7], [at[0] + r * 0.7, sp.y + 1, at[2] + r * 0.7])
        if (Math.abs(at[0] - cx) + r > (x1 - x0) / 2 - 1.6 || Math.abs(at[2] - cz) + r > (z1 - z0) / 2 - 1.6) continue
        if (!s.keep.some((t) => hits(t, b))) this.place(it, at, yaw + turnBy)
      }
      return
    }
    const prop = kind === 'dining' ? 'table' : kind === 'cards' ? 'table2' : 'table3'
    const [w, , d] = s.size(prop)
    const len = (wide ? x1 - x0 : z1 - z0) - 5
    const across = (wide ? z1 - z0 : x1 - x0) - 5
    const n = kind === 'dining' ? 3 : kind === 'meeting' || (kind === 'lab' && len > 6) ? 2 : 1
    const rows = kind === 'dining' && across > 3.5 ? 2 : 1
    const cx = (x0 + x1) / 2
    const cz = (z0 + z1) / 2
    for (let i = 0; i < n; i++)
      for (let j = 0; j < rows; j++) {
        const a = (i - (n - 1) / 2) * Math.min(w + 2.2, (len + 2) / Math.max(1, n - 1))
        const c = (j - (rows - 1) / 2) * (d + 2.2)
        const at = offset([cx, sp.y, cz], yaw, [a, 0, c])
        const hw = (wide ? w : d) / 2
        const hd = (wide ? d : w) / 2
        const b = s.bounds([at[0] - hw, sp.y + 0.1, at[2] - hd], [at[0] + hw, sp.y + 1, at[2] + hd])
        if (this.taken.some((t) => hits(t, b, 1.0)) || this.site.keep.some((t) => hits(t, b, 0.3))) continue
        s.g.at(at, yaw, () => {
          const t = s.put(prop, [0, 0, 0], 0, { solid: true })
          this.taken.push(t.box)
          const y = s.top(prop)
          if (kind === 'lab') {
            s.put('chem', [-0.5, y, 0], 0, { on: t })
            s.put('microscope', [0.5, y, -0.1], 0.4, { on: t })
            s.put('meter', [0.85, y, 0.2], -0.3, { on: t })
          } else this.clutter(kind === 'dining' ? 'food' : 'office', t, w, d, y, -0.5, 0.5, 0.9)
          const seats = kind === 'cards' ? 1 : 2
          for (let k = 0; k < seats; k++)
            for (const side of [-1, 1]) {
              if (s.dice.chance(0.25)) continue
              const sx = seats === 1 ? 0 : (k - 0.5) * 1.1
              s.put(
                kind === 'lab' ? 'stool' : 'chair',
                [sx + s.dice.range(-0.1, 0.1), 0, side * (d / 2 + 0.25)],
                (side > 0 ? Math.PI : 0) + s.dice.range(-0.4, 0.4),
                { solid: false },
              )
            }
        })
      }
  }

  room(sp: Space): void {
    const s = this.site
    const r = RECIPES[sp.kind]
    if (!r) throw Error(`unknown room kind ${sp.kind}`)
    const cursor: Cursor = { i: s.dice.int(Math.max(1, r.items.length)), used: {} }
    const island = r.island
    const from = this.taken.length
    if (island) s.g.with({ room: sp.zone, base: sp.y, mode: 'probe' }, () => this.island(sp, island))
    this.isles = this.taken.slice(from)
    for (const e of [...sp.edges].sort((a, b) => Number(a.outer) - Number(b.outer))) this.edge(sp, e, r, cursor)
    const [x0, z0, x1, z1] = sp.rect
    const w = x1 - x0
    const d = z1 - z0
    s.g.with({ room: sp.zone, base: sp.y, mode: 'probe' }, () => {
      const wide = w >= d
      const n = Math.max(1, Math.round(Math.max(w, d) / 5.5))
      const m = Math.max(1, Math.round(Math.min(w, d) / 7))
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          if (r.light === 'none') continue
          const fa = (i + 0.5) / n
          const fc = (j + 0.5) / m
          let x = x0 + w * (wide ? fa : fc) + 0.37
          let z = z0 + d * (wide ? fc : fa) + 0.21
          if ((i + j) % 3 === 2 && n * m >= 4) continue
          const o = s.g.world([0, 0, 0])
          let best = 2.6
          let over: Box | undefined
          for (const t of this.isles) {
            const gapTo = Math.hypot((t[0] + t[3]) / 2 - o[0] - x, (t[2] + t[5]) / 2 - o[2] - z)
            if (gapTo < best && t[4] - t[1] < 1.3 && t[3] - t[0] > 0.7) {
              best = gapTo
              over = t
            }
          }
          if (over) {
            const pick = over
            x = (pick[0] + pick[3]) / 2 - o[0]
            z = (pick[2] + pick[5]) / 2 - o[2]
            this.isles = this.isles.filter((t) => t !== pick)
          }
          const power = r.power ?? 1
          if (r.light === 'tube') tubeLight(s, x, sp.y + sp.h, z, power, wide ? 0 : Math.PI / 2)
          else pendant(s, x, sp.y + sp.h, z, power, sp.h > 4 ? 1.5 : 0.8, s.dice.pick([L.teal, L.enamel, L.olive]))
        }
      for (let k = 0; k < (w * d) / 14; k++) {
        const x = s.dice.range(x0 + 1, x1 - 1)
        const z = s.dice.range(z0 + 1, z1 - 1)
        const name =
          sp.kind === 'works'
            ? s.dice.pick(['oil', 'oil', 'stain'])
            : s.dice.pick(['stain', 'stain', 'papers', 'grime'])
        const sz = name === 'papers' ? 0.9 : s.dice.range(1.2, 2.4)
        const a = s.dice.range(0, 6.28)
        const b = s.bounds([x - 0.5, sp.y - 0.1, z - 0.5], [x + 0.5, sp.y + 0.5, z + 0.5])
        if (s.keep.some((t) => hits(t, b) && t[4] - t[1] > 3)) continue
        s.decal(
          cell(name),
          [x, sp.y + 0.012, z],
          [Math.cos(a), 0, Math.sin(a)],
          sz,
          sz * aspect(name),
          name === 'papers' ? 1 : 0.55,
          [Math.sin(a), 0, -Math.cos(a)],
        )
      }
      if (['works', 'bunker', 'lab', 'store'].includes(sp.kind)) {
        const y = sp.y + sp.h - 0.4
        if (wide) {
          pipeRun(
            s,
            [
              [x0, y, z0 + 0.15],
              [x1, y, z0 + 0.15],
            ],
            0.06,
          )
          pipeRun(
            s,
            [
              [x0, y - 0.18, z0 + 0.12],
              [x1 - 1, y - 0.18, z0 + 0.12],
              [x1 - 1, sp.y, z0 + 0.12],
            ],
            0.035,
            L.grey,
          )
        } else
          pipeRun(
            s,
            [
              [x0 + 0.15, y, z0],
              [x0 + 0.15, y, z1],
            ],
            0.06,
          )
      }
    })
  }
}

export function dress(site: Site, b: Built): void {
  const dr = new Dresser(site)
  b.run(() => {
    for (const sp of b.spaces) dr.room(sp)
  })
}
