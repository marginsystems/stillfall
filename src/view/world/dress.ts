import { Group, Mesh } from 'three'
import type { BufferGeometry, IUniform, Material, Texture } from 'three'
import type { Pane, Vec3 } from '../../sim/level.ts'
import { UNMIRRORED_LAYER } from '../assets.ts'
import { Forge } from './clock-forge.ts'
import type { Finish, Point } from './clock-forge.ts'
import { roll } from './dress-dice.ts'
import type { Roll } from './dress-dice.ts'
import { flapCase, flapPrint } from './dress-flaps.ts'
import { DEAD, leaf, notice, paper, stains, tuft } from './dress-litter.ts'
import { looseRoof } from './dress-roof.ts'
import { crumbs, heap, HEAPS, kerbs, pebble } from './dress-stone.ts'
import type { Stones } from './dress-stone.ts'
import { show, strip, twin } from './dress-window.ts'
import type { Piece } from './dress-window.ts'
import { decalMaterial } from './surfaces.ts'

interface DressParts {
  shared: Record<string, IUniform>
  body: Material
  leaves: Material
  decals: Material
  litter: Texture
  layer: (name: string) => number
  panes: readonly Pane[]
  stones: ReadonlyMap<string, Point>
  zoneAt: (x: number, y: number, z: number) => number
}

interface Dress {
  group: Group
  board: Group
  update(z: number, reach: number): void
}

interface Foot {
  from: Point
  to: Point
  away: Point
}

const KERB = 5.2
const SOUTH: Point = [8, 62]
const NORTH: Point = [-62, -22]
const FEET: readonly Foot[] = [
  { from: [-10.93, 10.2], to: [-10.93, 19.2], away: [1, 0] },
  { from: [-10.93, 20.9], to: [-10.93, 29.9], away: [1, 0] },
  { from: [9.93, 20.6], to: [9.93, 28], away: [-1, 0] },
  { from: [9.93, 30], to: [9.93, 35.4], away: [-1, 0] },
  { from: [-8.93, 38], to: [-8.93, 44], away: [1, 0] },
  { from: [-14.93, -19.8], to: [-14.93, -9], away: [1, 0] },
  { from: [16.93, -15.8], to: [16.93, 3.8], away: [-1, 0] },
  { from: [-22.9, 30.07], to: [-11.1, 30.07], away: [0, 1] },
  { from: [9.93, -44.8], to: [9.93, -29.2], away: [-1, 0] },
]
const NOTICES: readonly { at: Vec3; yaw: number; kind: number; high: number }[] = [
  { at: [-10.995, 1.62, 21.75], yaw: Math.PI / 2, kind: 0, high: 0.5 },
  { at: [-10.995, 1.5, 22.16], yaw: Math.PI / 2, kind: 1, high: 0.3 },
  { at: [9.995, 1.62, 30.4], yaw: -Math.PI / 2, kind: 0, high: 0.5 },
  { at: [-8.995, 1.6, 42.3], yaw: Math.PI / 2, kind: 0, high: 0.5 },
]

const DROPPED: readonly Point[] = [
  [-5.7, 24.5],
  [-7.1, 28.3],
  [-4.6, 28.6],
  [-4.75, 28.2],
  [-8.1, 22.2],
  [-9.3, 21.3],
  [-4.9, 20.4],
  [-4.7, 33.1],
  [3.9, 25.4],
  [4.6, 30.8],
  [-9.8, 16.4],
  [-6.2, 14.1],
  [-12.6, -7.2],
  [-11.9, -6.1],
  [-4.4, 4.6],
]

const SHIFTS = { at: [19.5, 3.235, 28.45] as Vec3, yaw: -Math.PI / 2 }

const SHARP = { kerb: 14, pebble: 24 }
const PLATES = { low: 0.8045, high: 0.8255, lift: 0.014, until: 34 }

export function liftPlates(g: BufferGeometry): void {
  const at = g.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i)
    if (y > PLATES.low && y < PLATES.high && at.getZ(i) < PLATES.until) at.setY(i, y + PLATES.lift)
  }
}

const between = (d: Roll, [a, b]: Point): number => a + (b - a) * d()

const finish = (layer: number, metres: number, tint: Vec3, grime: number): Finish => ({ layer, metres, tint, grime })

const along = (f: Foot, t: number, off: number): Point => [
  f.from[0] + (f.to[0] - f.from[0]) * t + f.away[0] * off,
  f.from[1] + (f.to[1] - f.from[1]) * t + f.away[1] * off,
]

function gravel(g: Forge, looks: readonly Finish[], reach: Point, count: number, dice: Roll): Piece[] {
  return Array.from({ length: count }, () => {
    const side = dice() < 0.5 ? -1 : 1
    const outer = dice() < 0.68
    const off = outer ? 0.13 + dice() ** 2.4 * 2.2 : -0.13 - dice() ** 2.2 * 0.5
    const s = 0.009 + dice() ** 3 * (outer ? 0.04 : 0.02)
    const look = looks[Math.floor(dice() * looks.length)]
    const at: Point = [side * (KERB + off), between(dice, reach)]
    return { z: at[1], build: () => pebble(g, look, at, s, dice) }
  })
}

function casing(g: Forge, f: Finish, [x, z]: Point, dice: Roll): void {
  g.within([x, 0.0052, z], dice() * 6.283, () =>
    g.lathe(
      f,
      'z',
      [
        [0.003, 0.0195],
        [0.0034, 0.0195],
        [0.0036, 0.012],
        [0.0052, 0.008],
        [0.0055, -0.0185],
        [0.0044, -0.019],
        [0.0056, -0.0205],
        [0.0001, -0.0206],
      ],
      8,
    ),
  )
}

export function createDress(p: DressParts): Dress {
  const look = (name: string, metres: number, tint: Vec3, grime = 0.4): Finish =>
    finish(p.layer(name), metres, tint, grime)
  const stones: Stones = {
    kerb: look('slab', 1.6, [0.98, 0.95, 0.88], 0.5),
    torn: look('rubble', 0.6, [0.72, 0.69, 0.62]),
    concrete: look('concrete', 1.3, [0.62, 0.6, 0.55]),
    trim: look('trim', 1.2, [0.5, 0.48, 0.44]),
    rubble: look('rubble', 1.1, [0.55, 0.51, 0.46]),
    brick: look('concrete', 0.9, [0.62, 0.27, 0.17]),
    rust: look('rust', 0.5, [0.9, 0.8, 0.7]),
    brass: look('brass', 0.5, [0.86, 0.8, 0.72], 0.2),
  }
  const grit = [
    look('concrete', 0.7, [0.5, 0.46, 0.4], 0),
    look('trim', 0.7, [0.34, 0.31, 0.27], 0),
    look('rubble', 0.7, [0.7, 0.6, 0.5], 0),
    look('trim', 0.7, [0.2, 0.195, 0.19], 0),
  ]
  const zinc = look('steel', 1.1, [1.55, 1.6, 1.66], 0.2)
  const rusty = look('rust', 1.3, [0.85, 0.78, 0.72], 0.3)
  const group = new Group()
  group.name = 'dress'
  const board = new Group()
  const add = (g: BufferGeometry, m: Material, flat: boolean, name: string, to = group): void => {
    const mesh = new Mesh(g, m)
    mesh.name = name
    mesh.matrixAutoUpdate = false
    mesh.receiveShadow = true
    mesh.castShadow = m === p.body && !flat
    if (flat) mesh.layers.set(UNMIRRORED_LAYER)
    if (m === p.decals || m.transparent) mesh.renderOrder = 1
    to.add(mesh)
  }

  const rows = [...p.stones.values()]
  const chipped = new Forge()
  const near = strip(chipped, kerbs(chipped, stones.kerb, rows, 30))
  const plain = new Forge()
  const before = strip(plain, kerbs(plain, stones.kerb, rows, 1))
  const after = twin(before)
  add(near.geometry, p.body, false, 'dress-kerb')
  add(before.geometry, p.body, false, 'dress-kerb-before')
  add(after.geometry, p.body, false, 'dress-kerb-after')

  const loose = new Forge()
  const grains = roll(550)
  const small = strip(loose, [
    ...gravel(loose, grit, SOUTH, 760, grains),
    ...gravel(loose, grit, NORTH, 200, grains),
    ...FEET.flatMap((f) => {
      const long = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1])
      return Array.from({ length: Math.ceil(long * 9) }, (_, i): Piece => {
        const at = along(f, grains(), grains() ** 2 * 0.7)
        const size = 0.008 + grains() ** 3 * 0.03
        return { z: at[1], build: () => pebble(loose, grit[i % grit.length], at, size, grains) }
      })
    }),
    ...HEAPS.map((h) => crumbs(loose, [stones.concrete, stones.trim, stones.kerb], h)),
    ...Array.from({ length: 46 }, (): Piece => {
      const side = grains() < 0.5 ? -1 : 1
      const at: Point = [side * (KERB - 0.16 - grains() ** 2 * 0.9), 12 + grains() * 28]
      return { z: at[1], build: () => casing(loose, stones.brass, at, grains) }
    }),
  ])
  add(small.geometry, p.body, true, 'dress-pebbles')
  for (const strip of group.children) strip.userData.changes = true

  const big = new Forge()
  for (const h of HEAPS) heap(big, stones, h)
  looseRoof(big, [rusty, zinc, zinc])
  add(big.build(), p.body, false, 'dress-heaps')

  const dice = roll(77)
  const weeds = new Forge()
  for (const [side, z] of p.stones.values())
    for (const half of [0, 1]) {
      if (dice() < 0.34) tuft(weeds, [side * (KERB + 0.12), z + half], 0.07 + dice() ** 1.6 * 0.2, dice)
      if (dice() < 0.14) tuft(weeds, [side * (KERB - 0.11), z + half], 0.05 + dice() * 0.08, dice)
    }
  for (const f of FEET) {
    const long = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1])
    for (let i = 0; i < long * 2.2; i++)
      tuft(
        weeds,
        along(f, dice(), 0.03 + dice() ** 2 * 0.3),
        0.08 + dice() ** 1.8 * 0.34,
        dice,
        dice() < 0.14 ? DEAD : undefined,
      )
  }
  for (const [x, z, r] of HEAPS)
    for (let i = 0; i < 7; i++) {
      const a = dice() * 6.283
      const d = r * (0.95 + dice() * 0.35)
      tuft(weeds, [x + Math.cos(a) * d, z + Math.sin(a) * d], 0.1 + dice() * 0.22, dice)
    }
  add(weeds.build(), p.leaves, true, 'dress-weeds')

  const litter = new Forge()
  const drift = (n: number, at: () => Point): void => {
    for (let i = 0; i < n; i++) leaf(litter, at(), dice)
  }
  for (let c = 0; c < 52; c++) {
    const side = dice() < 0.5 ? -1 : 1
    const z = between(dice, dice() < 0.8 ? [9, 50] : NORTH)
    const inner = dice() < 0.62
    drift(4 + Math.floor(dice() * 8), () => [
      side * (KERB + (inner ? -0.15 - dice() ** 2 * 0.45 : 0.15 + dice() ** 2 * 0.5)),
      z + (dice() + dice() - 1) * 0.9,
    ])
  }
  for (const f of FEET)
    for (let c = 0; c < 4; c++) {
      const t = dice()
      drift(3 + Math.floor(dice() * 7), () =>
        along(f, Math.min(1, Math.max(0, t + (dice() + dice() - 1) * 0.07)), 0.04 + dice() ** 2 * 0.5),
      )
    }
  drift(90, () => [between(dice, [-10, 9]), between(dice, [-18, 46])])
  for (let i = 0; i < 30; i++) {
    const side = dice() < 0.6 ? -1 : 1
    const near = dice() < 0.6
    paper(litter, [side * (near ? KERB - 0.3 - dice() * 0.6 : 6 + dice() * 3.6), between(dice, [-16, 44])], dice)
  }
  for (const at of DROPPED) paper(litter, at, dice)
  for (const n of NOTICES) notice(litter, n.at, n.yaw, n.kind, n.high)
  p.litter.anisotropy = 8
  const print = decalMaterial(p.shared, p.litter)
  add(litter.build(), print, true, 'dress-litter')

  const frame = new Forge()
  const flaps = new Forge()
  const [bx, by, bz] = SHIFTS.at
  frame.zone = flaps.zone = p.zoneAt(bx - 0.3, by - 0.4, bz)
  frame.within(SHIFTS.at, SHIFTS.yaw, () =>
    flapCase(frame, look('enamel', 1, [0.1, 0.118, 0.115], 0.3), look('brass', 0.5, [0.6, 0.72, 1.35], 0.35)),
  )
  flaps.within(SHIFTS.at, SHIFTS.yaw, () => flapPrint(flaps, finish(0, 1, [1, 1, 1], 1)))
  add(frame.build(), p.body, true, 'dress-board', board)
  add(flaps.build(), print, true, 'dress-flaps', board)

  const marks = new Forge()
  stains(marks, p.panes, (x, y, z) => p.zoneAt(x, y, z) >= 0)
  add(marks.build(), p.decals, true, 'dress-stains')
  return {
    group,
    board,
    update(z, reach) {
      show(near, z - SHARP.kerb * reach, z + SHARP.kerb * reach)
      show(before, -Infinity, z - SHARP.kerb * reach)
      show(after, z + SHARP.kerb * reach, Infinity)
      show(small, z - SHARP.pebble * reach, z + SHARP.pebble * reach)
    },
  }
}
