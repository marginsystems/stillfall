import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import type { SoldierKind } from '../../sim/kinds.ts'
import { block, makeSolid, relief, strap, toGeometry, turn, vertex } from './solids.ts'
import type { Ring, Solid } from './solids.ts'

export const PART = {
  brass: 0,
  glass: 1,
  strap: 2,
  hose: 3,
  enamel: 4,
  steel: 5,
  ferrule: 6,
  knurl: 7,
  pad: 8,
} as const

export const DIAL = { radius: 0.0395, floor: 0.0135, hand: 0.0178, lip: 0.0245, rim: 0.0415, dome: 0.0085 }

export interface Mount {
  at: Vector3
  turn: Quaternion
  size: number
  mouth: Vector3
  way: Vector3
}

type Path = readonly (readonly [number, number])[]

interface Fit {
  at: [number, number, number]
  tilt: [number, number]
  size: number
  mouth: [number, number, number]
  way: [number, number, number]
  straps: Path[]
}

const HUNG: Fit = {
  at: [-0.046, 1.322, 0.1455],
  tilt: [-0.08, -0.09],
  size: 1,
  mouth: [-0.041, 1.545, 0.15],
  way: [-0.9, -0.55, 0.35],
  straps: [
    [
      [-0.082, 1.345],
      [-0.1, 1.4],
      [-0.108, 1.46],
    ],
    [
      [-0.01, 1.35],
      [0.022, 1.4],
      [0.04, 1.455],
    ],
    [
      [-0.05, 1.28],
      [-0.052, 1.245],
      [-0.054, 1.2],
    ],
  ],
}

const FITS: Record<SoldierKind, Fit> = {
  rifleman: HUNG,
  marksman: HUNG,
  warden: {
    at: [0.006, 1.65, 0.304],
    tilt: [-0.16, 0],
    size: 1.85,
    mouth: [-0.1047, 1.857, 0.2588],
    way: [-0.4934, -0.3304, 0.8046],
    straps: [],
  },
}

export function mountOf(kind: SoldierKind): Mount {
  const f = FITS[kind]
  return {
    at: new Vector3(...f.at),
    turn: new Quaternion().setFromEuler(new Euler(f.tilt[0], f.tilt[1], 0)),
    size: f.size,
    mouth: new Vector3(...f.mouth),
    way: new Vector3(...f.way).normalize(),
  }
}

const PORT_ANGLE = 2.25
const PORT_LENGTH = 0.071
const c = Math.cos(PORT_ANGLE)
const s = Math.sin(PORT_ANGLE)
export const PORT = new Vector3(c * PORT_LENGTH, s * PORT_LENGTH, 0.0105)
export const PORT_WAY = new Vector3(c, s, 0.42).normalize()

const BACK: readonly Ring[] = [
  [0.043, -0.002, 0],
  [0.0462, -0.0005, 1],
  [0.0474, 0.002, 0],
  [0.0479, 0.008, 0],
  [0.0474, 0.0112, 1],
  [0.0461, 0.0122, 0],
  [0.0461, 0.0138, 0],
  [0.0476, 0.0148, 1],
  [0.0497, 0.0158, 1],
]
const GRIP: readonly Ring[] = [
  [0.0497, 0.0158, 1],
  [0.0503, 0.0166, 0],
  [0.0503, 0.0228, 0],
  [0.0496, 0.0238, 1],
]
const FRONT: readonly Ring[] = [
  [0.0496, 0.0238, 1],
  [0.0484, 0.0248, 1],
  [0.0466, 0.0266, 0],
  [0.045, 0.0272, 1],
  [0.0432, 0.027, 1],
  [0.0421, 0.0258, 1],
  [0.0415, 0.024, 0],
]
const PAD: readonly Ring[] = [
  [0.0565, -0.03, 1],
  [0.0605, -0.006, 1],
  [0.0608, -0.0028, 1],
  [0.0592, -0.0006, 1],
  [0.0565, 0.0003, 0],
  [0.044, 0.0008, 0],
]
const SCREW: readonly Ring[] = [
  [0.0036, 0.0015, 0],
  [0.0036, 0.003, 1],
  [0.0029, 0.0038, 1],
  [0, 0.0039, 0],
]
const CROWN_STEM: readonly Ring[] = [
  [0.0062, 0, 0],
  [0.0052, 0.0028, 0],
  [0.0042, 0.0036, 1],
  [0.0042, 0.0062, 0],
]
const CROWN_GRIP: readonly Ring[] = [
  [0.0042, 0.0062, 1],
  [0.0066, 0.0068, 1],
  [0.0071, 0.0078, 0],
  [0.0071, 0.0142, 0],
  [0.0062, 0.0156, 1],
  [0, 0.0162, 0],
]
const SOCKET: readonly Ring[] = [
  [0.0092, 0, 0],
  [0.0092, 0.004, 1],
  [0.0078, 0.0055, 1],
  [0.0078, 0.0215, 0],
  [0.0094, 0.0225, 1],
  [0.0094, 0.0262, 1],
  [0.0082, 0.0272, 0],
]

const along = (out: Vector3, at: Vector3): Matrix4 =>
  new Matrix4().compose(
    at,
    new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), out.clone().normalize()),
    new Vector3(1, 1, 1),
  )

function dome(): Ring[] {
  const { rim, lip, dome: h } = DIAL
  const sphere = (rim * rim + h * h) / (2 * h)
  return Array.from({ length: 9 }, (_, i) => {
    const r = rim * (1 - (i / 8) ** 1.3)
    return [r, lip + h - sphere + Math.sqrt(sphere * sphere - r * r), 0] as const
  })
}

function hose(out: Solid): void {
  const ribs = 30
  const steps = ribs * 4
  const sides = 10
  const rows: number[][] = []
  const at = new Vector3()
  const up = new Vector3()
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const cuff = t > 0.93 ? 1 : 0
    const wave = Math.cos(t * ribs * Math.PI * 2)
    const r = cuff ? (t > 0.975 ? 0.0088 : 0.0102) : 0.0071 + 0.0011 * wave
    const slope = cuff ? 0 : Math.sin(t * ribs * Math.PI * 2) * 0.8
    const row: number[] = []
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2
      at.set(Math.cos(a) * r, Math.sin(a) * r, t)
      up.set(Math.cos(a), Math.sin(a), slope)
      row.push(vertex(out, at, up, [cuff ? PART.ferrule : PART.hose, cuff ? 0.3 : 0.5 + 0.5 * wave, t, a]))
    }
    rows.push(row)
  }
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < sides; k++)
      out.index.push(rows[i][k], rows[i][k + 1], rows[i + 1][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k])
}

export function regulatorGeometry(kind: SoldierKind, body: readonly BufferGeometry[]): BufferGeometry {
  const out = makeSolid()
  turn(out, BACK, { part: PART.brass, around: 64 })
  turn(out, GRIP, { part: PART.knurl, around: 96 })
  turn(out, FRONT, { part: PART.brass, around: 64 })
  turn(out, dome(), { part: PART.glass, around: 64 })
  if (kind !== 'warden') turn(out, PAD, { part: PART.pad, around: 64 })
  for (const a of [0.42, 1.18, Math.PI - 0.42, -0.62, -Math.PI + 0.62]) {
    const x = Math.cos(a)
    const y = Math.sin(a)
    const spot = new Matrix4().makeRotationZ(a).setPosition(x * 0.0505, y * 0.0505, 0.0016)
    block(out, { size: new Vector3(0.017, 0.011, 0.0042), bevel: 0.0011, part: PART.brass }, spot)
    const head = new Matrix4().makeRotationZ(a * 3.1).setPosition(x * 0.0545, y * 0.0545, 0.0024)
    turn(out, SCREW, { part: PART.steel, around: 14 }, head)
  }
  const top = along(new Vector3(0, 1, 0), new Vector3(0, 0.0468, 0.0115))
  turn(out, CROWN_STEM, { part: PART.brass, around: 18 }, top)
  turn(out, CROWN_GRIP, { part: PART.knurl, around: 26 }, top)
  const bow: Ring[] = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2
    return [0.0125 + 0.0015 * Math.cos(a), 0.0015 * Math.sin(a), 0.6] as const
  })
  turn(
    out,
    bow,
    { part: PART.brass, around: 26, from: -0.5, sweep: Math.PI + 1 },
    new Matrix4().makeTranslation(0, 0.0555, 0.0115),
  )
  const base = new Vector3(c * 0.0445, s * 0.0445, 0.0105 - 0.42 * 0.0265 * 0.6)
  turn(out, SOCKET, { part: PART.brass, around: 20 }, along(new Vector3().subVectors(PORT, base), base))
  hose(out)
  const fit = FITS[kind]
  if (fit.straps.length) {
    const mount = mountOf(kind)
    const back = new Matrix4().compose(mount.at, mount.turn, new Vector3(1, 1, 1)).invert()
    const chest = relief(body, [-0.2, 0.2, 1.12, 1.58], 0.006)
    for (const path of fit.straps) strap(out, chest, { path, width: 0.027, lift: 0.0032, part: PART.strap }, back)
  }
  return toGeometry(out)
}
