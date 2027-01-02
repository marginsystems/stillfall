import type { BufferGeometry } from 'three'
import { Shape } from 'three'
import type { AwardId } from '../../sim/awards.ts'
import { bullet, card, disc, hole, joined, orb, outline, polar, spokes, stamp, TAU, toothed } from './forms.ts'
import type { Point } from './forms.ts'
import { EYES, helmet, plainSkull, sawnSkull, shotSkull, WOUND } from './skull.ts'

export type Metal = 'steel' | 'silver' | 'gold' | 'copper' | 'ruby' | 'ember' | 'cold' | 'blued' | 'shine' | 'chill'
type Emblem = Partial<Record<Metal, BufferGeometry>>

const bone = (s: Shape | Shape[]): BufferGeometry => stamp(s, { depth: 0.05, bevel: 0.085, rounds: 5, crease: 1 })
const plate = (s: Shape | Shape[], depth = 0.06): BufferGeometry => stamp(s, { depth, bevel: 0.03, rounds: 2 })

const at = (g: BufferGeometry, x: number, y: number, k = 1, turn = 0, z = 0): BufferGeometry =>
  g.scale(k, k, k).rotateZ(turn).translate(x, y, z)

const pair = (make: () => BufferGeometry): BufferGeometry =>
  joined([make().translate(-EYES.x, 0, 0), make().translate(EYES.x, 0, 0)])

const eyes = (): BufferGeometry => pair(() => orb(0.075).translate(0, EYES.y, EYES.z))
const glare = (size: number): BufferGeometry => pair(() => card(size).translate(0, EYES.y, EYES.z + 0.34))
const gem = (): BufferGeometry =>
  orb(0.085)
    .scale(1, 1, 0.8)
    .translate(WOUND.x, WOUND.y, WOUND.z + 0.015)

function once(make: () => BufferGeometry): () => BufferGeometry {
  let kept: BufferGeometry | undefined
  return () => (kept ??= make()).clone()
}

const calm = once(plainSkull)
const struck = once(() => shotSkull(0.036))

const plain = (): Emblem => ({ silver: calm(), ember: eyes(), shine: glare(0.62) })
const head = (): Emblem => ({ silver: shotSkull(), ember: eyes(), shine: glare(0.62), ruby: gem() })
const frozen = (): Emblem => ({ silver: calm(), cold: eyes(), chill: glare(0.85) })

function row(n: number): Emblem {
  const k = n === 2 ? 0.68 : 0.55
  const gap = n === 2 ? 1.14 : 0.9
  const spots = Array.from({ length: n }, (_, i): Point => [(i - (n - 1) / 2) * gap, n === 3 && i === 1 ? 0.16 : 0])
  const each = (make: () => BufferGeometry): BufferGeometry => joined(spots.map(([x, y]) => at(make(), x, y, k)))
  return {
    silver: each(struck),
    ember: each(eyes),
    shine: each(() => glare(0.62)),
    ruby: each(gem),
    copper: at(bullet(0.62, 0.11), n === 2 ? 1.28 : 1.44, 0.36, 1, 0, 0.3),
  }
}

function cut(): Emblem {
  const { base, cap } = sawnSkull(0.36)
  const wound = outline([
    [-1.16, 0.3],
    [1.2, 0.5],
    [1.16, 0.56],
    [-1.12, 0.36],
  ])
  return {
    silver: joined([base.translate(0, -0.08, 0), at(cap, 0.24, 0.14, 1, -0.24)]),
    ember: eyes().translate(0, -0.08, 0),
    shine: glare(0.62).translate(0, -0.08, 0),
    ruby: at(plate(wound, 0.02), 0, -0.02, 1, 0, 0.12),
  }
}

function pan(): Emblem {
  const grip = outline([
    [-0.075, -0.5],
    [0.075, -0.5],
    [0.1, -1.32],
    [0.05, -1.42],
    [-0.05, -1.42],
    [-0.1, -1.32],
  ])
  const turn = 0.78
  const star: Point[] = []
  for (let i = 0; i < 16; i++) star.push(polar(i % 2 ? 0.17 : 0.4 - (i % 4) * 0.05, (i / 16) * TAU))
  return {
    steel: joined([
      at(plate(disc(0.68, 0.56), 0.16), -0.2, 0.22),
      at(plate(disc(0.58), 0.02), -0.2, 0.22, 1, 0, -0.02),
      at(plate(hole(grip, 0, -1.28, 0.045), 0.05), -0.2, 0.22, 1, turn, 0.04),
    ]),
    gold: at(plate(outline(star), 0.05), -0.2, 0.22, 1, 0, 0.05),
    ember: at(plate(disc(0.1), 0.05), -0.2, 0.22, 1, 0, 0.1),
  }
}

function dagger(): Record<'blued' | 'gold' | 'copper', BufferGeometry> {
  const blade = outline([
    [-0.13, 0.28],
    [0.13, 0.28],
    [0.13, -1.02],
    [0.07, -1.24],
    [-0.02, -1.4],
    [-0.13, -1.12],
  ])
  const fuller = outline([
    [0.01, 0.2],
    [0.06, 0.2],
    [0.06, -0.86],
    [0.035, -0.94],
    [0.01, -0.86],
  ])
  const guard = outline([
    [-0.36, 0.27],
    [0.36, 0.27],
    [0.38, 0.33],
    [0.34, 0.39],
    [-0.34, 0.39],
    [-0.38, 0.33],
  ])
  const grip = outline([
    [-0.1, 0.38],
    [0.1, 0.38],
    [0.125, 0.62],
    [0.1, 0.96],
    [-0.1, 0.96],
    [-0.125, 0.62],
  ])
  const pins = [0.5, 0.67, 0.84].map((y) => disc(0.026, 0, 0, y))
  return {
    blued: joined([plate(blade, 0.03), at(plate(fuller, 0.01), 0, 0, 1, 0, 0.05)]),
    gold: joined([
      plate(guard, 0.12),
      at(plate(toothed({ count: 14, root: 0.12, tip: 0.15, inner: 0 }), 0.1), 0, 1.06),
      at(plate(pins, 0.03), 0, 0, 1, 0, 0.1),
    ]),
    copper: plate(grip, 0.1),
  }
}

const thrust = (g: BufferGeometry, turn: number, x: number, y: number, z: number): BufferGeometry =>
  at(g, x, y, 0.92, turn, z)

function stuck(): Emblem {
  const d = dagger()
  const k = 0.8
  return {
    silver: at(calm(), -0.1, -0.12, k),
    ember: at(eyes(), -0.1, -0.12, k),
    shine: at(glare(0.62), -0.1, -0.12, k),
    blued: thrust(d.blued, -0.86, 0.3, 0.34, -0.12),
    gold: thrust(d.gold, -0.86, 0.3, 0.34, -0.12),
    copper: thrust(d.copper, -0.86, 0.3, 0.34, -0.12),
  }
}

function late(): Emblem {
  const d = dagger()
  const marks: Shape[] = [disc(1.08, 1.0)]
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    const [x, y] = polar(0.93, a)
    const [u, v] = [Math.sin(a), Math.cos(a)]
    const long = i % 3 ? 0.06 : 0.11
    const wide = i % 3 ? 0.018 : 0.034
    marks.push(
      outline([
        [x - u * long - v * wide, y - v * long + u * wide],
        [x + u * 0.07 - v * wide, y + v * 0.07 + u * wide],
        [x + u * 0.07 + v * wide, y + v * 0.07 - u * wide],
        [x - u * long + v * wide, y - v * long - u * wide],
      ]),
    )
  }
  const k = 0.62
  return {
    silver: at(calm(), 0, -0.1, k),
    ember: at(eyes(), 0, -0.1, k),
    shine: at(glare(0.7), 0, -0.1, k),
    blued: thrust(d.blued, 0, 0, 0.32, -0.1),
    gold: joined([thrust(d.gold, 0, 0, 0.32, -0.1), at(plate(marks, 0.04), 0, 0, 1, 0, -0.3)]),
    copper: thrust(d.copper, 0, 0, 0.32, -0.1),
    ruby: at(
      plate(
        outline([
          [0, 0.16],
          [0.07, 0.01],
          [0.055, -0.05],
          [0, -0.08],
          [-0.055, -0.05],
          [-0.07, 0.01],
        ]),
        0.04,
      ),
      0.01,
      -1.16,
    ),
  }
}

function bomb(): Emblem {
  const shell = disc(0.72, 0.47, 0, -0.16)
  const rays: Shape[] = []
  for (let i = 0; i < 7; i++) {
    const a = -1.25 + i * 0.42
    const [x, y] = polar(0.3, a)
    const [u, v] = polar(0.16, a)
    rays.push(
      outline([
        [0.52 + u * 0.8, 0.84 + v * 0.8],
        [0.52 + x + Math.cos(a) * 0.02, 0.84 + y - Math.sin(a) * 0.02],
        [0.52 + x - Math.cos(a) * 0.02, 0.84 + y + Math.sin(a) * 0.02],
      ]),
    )
  }
  const cap = outline([
    [0.14, 0.46],
    [0.42, 0.34],
    [0.52, 0.56],
    [0.24, 0.7],
  ])
  const marks: Shape[] = []
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    const [x, y] = polar(0.38, a)
    marks.push(disc(i % 3 ? 0.022 : 0.04, 0, x, y - 0.16))
  }
  return {
    steel: joined([bone(shell), plate(cap, 0.1)]),
    gold: joined([
      plate(marks, 0.02),
      plate(
        outline([
          [-0.03, -0.18],
          [-0.02, 0.14],
          [0.02, 0.14],
          [0.03, -0.18],
        ]),
        0.03,
      ),
      plate(
        outline([
          [-0.02, -0.14],
          [0.2, -0.28],
          [0.22, -0.24],
          [0.01, -0.1],
        ]),
        0.03,
      ),
    ]),
    ember: joined([stamp(rays, { depth: 0.02, bevel: 0 }), at(plate(disc(0.12), 0.03), 0.52, 0.84)]),
  }
}

function pendulum(): Emblem {
  const swing = 0.5
  const rod = outline([
    [-0.03, 0.95],
    [0.03, 0.95],
    [0.03, -0.3],
    [-0.03, -0.3],
  ])
  const ghosts: Shape[] = []
  for (let i = 0; i < 4; i++) {
    const a = Math.PI - 0.42 + i * 0.24 + swing * 0.4
    const [x, y] = polar(1.42, a)
    ghosts.push(disc(0.035 + i * 0.012, 0, x, y + 0.95))
  }
  const tilt = (g: BufferGeometry): BufferGeometry => g.translate(0, -0.95, 0).rotateZ(swing).translate(0, 0.95, 0)
  return {
    steel: tilt(joined([plate(rod, 0.04), at(bone(disc(0.36)), 0, -0.52)])),
    gold: joined([tilt(at(plate(disc(0.43, 0.34), 0.07), 0, -0.52)), at(plate(disc(0.1), 0.08), 0, 0.95)]),
    ember: plate(ghosts, 0.01),
  }
}

function reticle(): Emblem {
  const ring = disc(0.94, 0.86)
  const bars: Shape[] = []
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4
    const [x, y] = polar(0.78, a)
    const long = i === 0 ? 0.36 : 0.22
    bars.push(
      i % 2
        ? outline([
            [x - long / 2, -0.03],
            [x + long / 2, -0.03],
            [x + long / 2, 0.03],
            [x - long / 2, 0.03],
          ])
        : outline([
            [-0.03, y - long / 2],
            [0.03, y - long / 2],
            [0.03, y + long / 2],
            [-0.03, y + long / 2],
          ]),
    )
  }
  const k = 0.56
  return {
    gold: plate([ring, ...bars], 0.05),
    silver: at(calm(), 0, 0.02, k),
    ember: at(eyes(), 0, 0.02, k),
    shine: at(glare(0.62), 0, 0.02, k),
  }
}

function meeting(): Emblem {
  const star: Point[] = []
  for (let i = 0; i < 20; i++) star.push(polar(i % 2 ? 0.1 : i % 4 ? 0.62 : 0.36, (i / 20) * TAU))
  return {
    copper: joined([
      at(bullet(0.86, 0.17), -0.58, 0, 1, 0, 0.1),
      at(bullet(0.86, 0.17).rotateZ(Math.PI), 0.58, 0, 1, 0, 0.1),
    ]),
    ember: at(plate(outline(star), 0.02), 0, 0, 1, 0, 0.02),
  }
}

const warden = (): Emblem => ({
  silver: helmet(),
  ember: joined(
    [-1, 1].map((k) =>
      orb(0.06)
        .scale(2.4, 0.62, 1)
        .rotateY(k * 0.42)
        .translate(k * 0.2, 0.13, 0.47),
    ),
  ),
  shine: card(1.3).scale(1, 0.5, 1).translate(0, 0.13, 0.86),
})

function bell(): Emblem {
  const s = new Shape()
  s.moveTo(0, 0.72)
  s.bezierCurveTo(0.34, 0.72, 0.42, 0.44, 0.44, 0.1)
  s.bezierCurveTo(0.46, -0.2, 0.6, -0.34, 0.74, -0.5)
  s.lineTo(0.74, -0.62)
  s.lineTo(-0.74, -0.62)
  s.lineTo(-0.74, -0.5)
  s.bezierCurveTo(-0.6, -0.34, -0.46, -0.2, -0.44, 0.1)
  s.bezierCurveTo(-0.42, 0.44, -0.34, 0.72, 0, 0.72)
  return {
    gold: joined([bone(s), at(plate(disc(0.17, 0.09), 0.06), 0, 0.84)]),
    steel: at(bone(disc(0.17)), 0, -0.76, 1, 0, -0.02),
    ember: plate(
      [-1, 1].flatMap((k) => [0.9, 1.06].map((r) => arc(r, k))),
      0.01,
    ),
  }
}

function arc(r: number, side: number): Shape {
  const points: Point[] = []
  const a0 = (side * Math.PI) / 2
  for (let i = 0; i <= 8; i++) points.push(polar(r, a0 - 0.34 + (i / 8) * 0.68))
  for (let i = 8; i >= 0; i--) points.push(polar(r - 0.055, a0 - 0.3 + (i / 8) * 0.6))
  return outline(points)
}

const train = (): Emblem => ({
  gold: joined([
    at(
      plate([toothed({ count: 18, root: 0.46, tip: 0.56, inner: 0.36 }), ...spokes(0.38, 0.13, 4)], 0.07),
      -0.3,
      -0.22,
    ),
    at(plate([toothed({ count: 12, root: 0.3, tip: 0.4, inner: 0.2 }), disc(0.1, 0.04)], 0.07), 0.48, 0.32, 1, 0.2),
  ]),
  steel: at(plate([toothed({ count: 10, root: 0.2, tip: 0.29, inner: 0.07 })], 0.1), 0.42, -0.52, 1, 0.1),
  ruby: joined([at(plate(disc(0.06), 0.1), -0.3, -0.22), at(plate(disc(0.06), 0.1), 0.48, 0.32)]),
})

function hourglass(): Emblem {
  const glass = new Shape()
  glass.moveTo(-0.42, 0.72)
  glass.bezierCurveTo(-0.42, 0.28, -0.07, 0.2, -0.07, 0)
  glass.bezierCurveTo(-0.07, -0.2, -0.42, -0.28, -0.42, -0.72)
  glass.lineTo(0.42, -0.72)
  glass.bezierCurveTo(0.42, -0.28, 0.07, -0.2, 0.07, 0)
  glass.bezierCurveTo(0.07, 0.2, 0.42, 0.28, 0.42, 0.72)
  glass.closePath()
  const bar = (y: number): Shape =>
    outline([
      [-0.62, y - 0.08],
      [0.62, y - 0.08],
      [0.62, y + 0.08],
      [-0.62, y + 0.08],
    ])
  const post = (x: number): Shape =>
    outline([
      [x - 0.045, -0.74],
      [x + 0.045, -0.74],
      [x + 0.045, 0.74],
      [x - 0.045, 0.74],
    ])
  return {
    gold: joined([plate([bar(0.82), bar(-0.82)], 0.12), plate([post(-0.53), post(0.53)], 0.05)]),
    steel: bone(glass),
    ember: at(
      plate(
        outline([
          [-0.28, -0.64],
          [0.28, -0.64],
          [0, -0.3],
        ]),
        0.02,
      ),
      0,
      0,
      1,
      0,
      0.15,
    ),
  }
}

const MAKERS: Partial<Record<AwardId, () => Emblem>> = {
  head,
  split: () => row(2),
  hands: () => row(3),
  saw: cut,
  tools: pan,
  blast: bomb,
  slowed: frozen,
  bank: pendulum,
  long: reticle,
  clash: meeting,
  boss: warden,
  first: bell,
  knife: stuck,
  behind: late,
  clockwork: train,
  timeless: hourglass,
}

export const EMBLEMS: readonly AwardId[] = ['kill', ...(Object.keys(MAKERS) as AwardId[])]

const made = new Map<AwardId, Emblem>()
export const makeEmblem = (id: AwardId): Emblem => {
  const emblem = made.get(id) ?? (MAKERS[id] ?? plain)()
  made.set(id, emblem)
  return emblem
}

export async function carveEmblems(): Promise<void> {
  for (const id of EMBLEMS) {
    makeEmblem(id)
    await new Promise((next) => setTimeout(next, 0))
  }
}
