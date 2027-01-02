import { Matrix4, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { B } from './skeleton.ts'
import { block, makeSolid, turn, weld } from './solids.ts'
import type { Ring, Solid } from './solids.ts'
import { hug } from './hug.ts'
import { facing, hullFrom, pipe, plate, stud, wrapHull } from './plates.ts'
import type { Hull, Plate } from './plates.ts'

const METAL = { steel: 0, brass: 1, hide: 2, rubber: 3, bolt: 4, iron: 5, enamel: 6 } as const
export const BELL = { x: 0.008, y: 1.962, z: 0.075, wide: 0.172, deep: 0.19, high: 0.165, rise: 2.055, slit: 0.0175 }
export const TANK = { x: 0.15, z: -0.3, radius: 0.094, low: 1.449, high: 1.795, level: 1.735 }
export const NOZZLE = new Vector3(-0.15, 2.004, -0.345)

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)
const UPRIGHT = new Matrix4().makeRotationX(-Math.PI / 2)

type Parts = [Solid, number][]
function lathe(seed: number): Solid {
  const s = makeSolid()
  s.seed = seed
  return s
}

type Spec = Omit<Plate, 'seed' | 'part'> & { part?: number }

type Forge = (bone: number, hull: Hull, p: Spec) => void

interface Anvil {
  parts: Parts
  body: BufferGeometry
  light: boolean
  trunk: Hull
  arms: readonly Hull[]
  legs: readonly Hull[]
}

const CORE = [B.hips, B.spine, B.spine1, B.chest]
const SIDES = [
  { side: 1, shoulder: B.lShoulder, upper: B.lArm, fore: B.lFore, thigh: B.lThigh, shin: B.lShin },
  { side: -1, shoulder: B.rShoulder, upper: B.rArm, fore: B.rFore, thigh: B.rThigh, shin: B.rShin },
]

function makeForge({ parts, body, light }: Anvil, bones: readonly number[] = []): Forge {
  let seed = 0
  return (bone, hull, p) => {
    const s = makeSolid()
    plate(s, hull, { part: METAL.steel, light, ...p, seed: seed++ })
    if (bones.length && p.part === METAL.hide) s.grip = hug(s, body, bones)
    parts.push([s, bone])
  }
}

const upright = (x: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, 0, z).multiply(UPRIGHT)

function bell(anvil: Anvil): void {
  const { parts } = anvil
  const forge = makeForge(anvil)
  const s = lathe(2)
  parts.push([s, B.head])
  const { x, z, wide, deep, high, rise, y, slit } = BELL
  const round = (angle: number): number => 1 / Math.hypot(Math.sin(angle) / wide, Math.cos(angle) / deep)
  const barrel = hullFrom({ at: at(x, 0, z), axis: Y, front: Z }, round)
  const ring = (run: readonly [number, number], lift: number, thick: number, more: Partial<Spec> = {}): void =>
    forge(B.head, barrel, { arc: [-180, 180], run, lift, thick, ...more })
  const shell = (sx: number, sy: number, sz: number) => (angle: number, along: number) =>
    Math.sqrt(Math.max(0.02, 1 - (along / sx) ** 2)) / Math.hypot(Math.sin(angle) / sy, Math.cos(angle) / sz)
  ring([1.812, y - slit], -0.016, 0.017)
  ring([y + slit, rise + 0.004], -0.016, 0.017)
  for (const side of [-1, 1])
    forge(B.head, barrel, {
      arc: [side * 122 - 58, side * 122 + 58],
      run: [y - 0.05, y + 0.05],
      lift: 0,
      thick: 0.0085,
      rivets: 0.036,
      round: 0.06,
    })
  for (const side of [-1, 1])
    forge(B.head, barrel, {
      arc: [-65, 65],
      run: side < 0 ? [y - slit - 0.015, y - slit] : [y + slit, y + slit + 0.015],
      lift: 0,
      thick: 0.012,
      part: METAL.brass,
      round: 0,
    })
  forge(B.head, barrel, {
    arc: [-58, 58],
    run: [y + slit + 0.014, y + slit + 0.034],
    lift: 0,
    thick: 0.021,
    bow: 0.004,
    round: 0.2,
  })
  const spoke = (angle: number, lift: number): Vector3 => {
    const r = round(angle) + lift
    return at(x + Math.sin(angle) * r, 0, z + Math.cos(angle) * r)
  }
  for (const a of [-0.36, 0.36]) {
    const p = spoke(a, 0.0015).setY(y)
    block(
      s,
      { size: at(0.0075, slit * 2 + 0.026, 0.02), bevel: 0.002, part: METAL.brass },
      new Matrix4().makeRotationY(a).setPosition(p),
    )
    for (const k of [-1, 1])
      stud(s, spoke(a, 0.0115).setY(y + k * (slit + 0.0075)), at(Math.sin(a), 0, Math.cos(a)), 0.0038, 4)
  }
  for (const a of [-1.13, 1.13]) {
    const way = at(Math.sin(a), 0, Math.cos(a))
    const spot = facing(spoke(a, 0.006).setY(y), way)
    turn(s, HINGE, { part: METAL.brass, around: 30 }, spot)
    block(
      s,
      { size: at(0.026, 0.0042, 0.003), bevel: 0.0008, part: METAL.iron },
      spot.clone().multiply(new Matrix4().makeTranslation(0, 0, 0.0176)),
    )
  }
  ring([rise - 0.016, rise + 0.018], 0, 0.009, { part: METAL.brass, rivets: 0.042, stud: 0.0052 })
  ring([1.8, 1.842], -0.004, 0.015)
  ring([1.795, 1.812], -0.002, 0.03, { part: METAL.brass })
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2
    const foot = spoke(a, 0.015).setY(1.812)
    turn(s, NUT, { part: METAL.bolt, around: 6 }, facing(foot, Y))
  }
  const dome: Ring[] = Array.from({ length: 13 }, (_, i) => {
    const t = (i / 12) * (Math.PI / 2)
    return [Math.cos(t), rise + Math.sin(t) * high, 0] as const
  })
  const cap = lathe(5)
  turn(cap, dome, { part: METAL.enamel, around: 56 }, upright(x, z).multiply(new Matrix4().makeScale(wide, deep, 1)))
  for (let i = 0; i < cap.up.length; i += 3) {
    const n = at(
      (cap.at[i] - x) / wide ** 2,
      (cap.at[i + 1] - rise) / high ** 2,
      (cap.at[i + 2] - z) / deep ** 2,
    ).normalize()
    n.toArray(cap.up, i)
    cap.tag[(i / 3) * 4 + 1] = 0
  }
  parts.push([cap, B.head])
  const crest = hullFrom({ at: at(x, rise, z), axis: X, front: Z }, (a, t) => shell(wide, high, deep)(a, t))
  const cross = hullFrom({ at: at(x, rise, z), axis: Z, front: X }, (a, t) => shell(deep, high, wide)(a, t))
  forge(B.head, crest, {
    arc: [-174, -6],
    run: [-0.024, 0.024],
    lift: 0,
    thick: 0.0075,
    rivets: 0.034,
    round: 0,
    stud: 0.0052,
  })
  for (const arc of [
    [6, 78],
    [102, 174],
  ] as const)
    forge(B.head, cross, { arc, run: [-0.02, 0.02], lift: 0, thick: 0.0065, rivets: 0.034, round: 0, stud: 0.0052 })
  turn(s, BOSS, { part: METAL.brass, around: 32 }, upright(x, z))
  const eye: Ring[] = Array.from({ length: 9 }, (_, i) => {
    const t = (i / 8) * Math.PI * 2
    return [0.019 + 0.0046 * Math.cos(t), 0.0046 * Math.sin(t), 0.4] as const
  })
  turn(
    s,
    eye,
    { part: METAL.brass, around: 28 },
    new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, rise + high + 0.035, z),
  )
  const vent = facing(spoke(0.52, -0.001).setY(1.882), at(Math.sin(0.52), -0.12, Math.cos(0.52)).normalize())
  turn(s, VENT, { part: METAL.brass, around: 36 }, vent)
  turn(s, GRILLE, { part: METAL.iron, around: 36 }, vent)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI
    block(
      s,
      { size: at(0.05, 0.0032, 0.0035), bevel: 0.0008, part: METAL.brass },
      vent.clone().multiply(new Matrix4().makeRotationZ(a).setPosition(0, 0, 0.0095)),
    )
  }
  const port = facing(spoke(-0.55, -0.001).setY(1.868), at(Math.sin(-0.55), -0.35, Math.cos(-0.55)).normalize())
  turn(s, SOCKET, { part: METAL.brass, around: 28 }, port)
}

const HINGE: readonly Ring[] = [
  [0.0235, 0, 0],
  [0.0235, 0.0085, 1],
  [0.0215, 0.0105, 1],
  [0.0165, 0.011, 0],
  [0.016, 0.0165, 1],
  [0.0135, 0.0185, 1],
  [0, 0.0188, 0],
]
const NUT: readonly Ring[] = [
  [0.0098, -0.002, 0],
  [0.0098, 0.0082, 0.6],
  [0.0082, 0.0105, 1],
  [0.0058, 0.0106, 0.6],
  [0.0055, 0.0148, 0.8],
  [0, 0.0156, 0.8],
]
const BOSS: readonly Ring[] = [
  [0.046, BELL.rise + BELL.high - 0.007, 0],
  [0.046, BELL.rise + BELL.high + 0.003, 1],
  [0.041, BELL.rise + BELL.high + 0.006, 1],
  [0.025, BELL.rise + BELL.high + 0.008, 0],
  [0.016, BELL.rise + BELL.high + 0.014, 0],
  [0.0135, BELL.rise + BELL.high + 0.02, 1],
  [0, BELL.rise + BELL.high + 0.021, 0],
]
const VENT: readonly Ring[] = [
  [0.034, -0.006, 0],
  [0.034, 0.009, 1],
  [0.0305, 0.0125, 1],
  [0.0265, 0.0125, 1],
  [0.0245, 0.009, 1],
  [0.0245, 0.003, 0],
]
const GRILLE: readonly Ring[] = [
  [0.0246, 0.0035, 0],
  [0, 0.0035, 0],
]
const SOCKET: readonly Ring[] = [
  [0.027, -0.008, 0],
  [0.027, 0.006, 1],
  [0.0245, 0.0085, 1],
  [0.0175, 0.009, 0],
  [0.0165, 0.022, 0],
  [0.0195, 0.024, 1],
  [0.0195, 0.032, 1],
  [0.0165, 0.034, 1],
  [0, 0.034, 0],
]

function torso(anvil: Anvil): void {
  const { parts, trunk } = anvil
  const forge = makeForge(anvil, CORE)
  const gear = lathe(3)
  const low = lathe(4)
  parts.push([gear, B.chest], [low, B.hips])
  forge(B.chest, trunk, {
    arc: [-66, 66],
    run: [1.462, 1.772],
    lift: 0.01,
    thick: 0.014,
    bow: 0.012,
    scoop: 0.04,
    part: METAL.enamel,
    rivets: 0.052,
    round: 0.16,
    stud: 0.0066,
  })
  forge(B.spine1, trunk, {
    arc: [-65, 65],
    run: [1.455, 1.476],
    lift: 0.016,
    thick: 0.007,
    part: METAL.brass,
    round: 0,
  })
  forge(B.spine1, trunk, { arc: [-64, 64], run: [1.378, 1.47], lift: 0.004, thick: 0.01, flare: 0.01, rivets: 0.075 })
  forge(B.spine, trunk, { arc: [-63, 63], run: [1.292, 1.392], lift: 0.008, thick: 0.01, flare: 0.009, rivets: 0.075 })
  forge(B.hips, trunk, { arc: [-60, 60], run: [1.208, 1.306], lift: 0.006, thick: 0.01, flare: 0.012, rivets: 0.075 })
  forge(B.hips, trunk, { arc: [-180, 180], run: [1.158, 1.212], lift: 0.003, thick: 0.008, part: METAL.hide })
  for (const side of [-1, 1]) {
    for (const [y, bone] of [
      [1.56, B.chest],
      [1.425, B.spine1],
    ] as const)
      forge(bone, trunk, {
        arc: side > 0 ? [60, 178] : [-178, -60],
        run: [y - 0.018, y + 0.018],
        lift: 0.001,
        thick: 0.006,
        part: METAL.hide,
        round: 0,
      })
    const a = side * 1.36
    const r = trunk.reach(a, 1.56) + 0.014
    const way = at(Math.sin(a), 0, Math.cos(a))
    const spot = facing(at(0.004 + way.x * r, 1.56, way.z * r), way)
    block(gear, { size: at(0.05, 0.048, 0.008), bevel: 0.0022, part: METAL.brass }, spot)
    block(gear, { size: at(0.03, 0.03, 0.0105), bevel: 0.002, part: METAL.hide }, spot)
  }
  const front = trunk.reach(0, 1.185) + 0.02
  block(
    low,
    { size: at(0.086, 0.062, 0.012), bevel: 0.003, part: METAL.brass },
    new Matrix4().makeTranslation(0.004, 1.185, front),
  )
  block(
    low,
    { size: at(0.056, 0.034, 0.0165), bevel: 0.0025, part: METAL.iron },
    new Matrix4().makeTranslation(0.004, 1.185, front),
  )
  turn(gear, CORSELET, { part: METAL.brass, around: 56 }, upright(0.006, 0.045))
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    turn(
      gear,
      NUT,
      { part: METAL.bolt, around: 6 },
      facing(at(0.006 + Math.sin(a) * 0.2, 1.772, 0.045 + Math.cos(a) * 0.2), Y),
    )
  }
  const neck = lathe(6)
  const folds: Ring[] = Array.from(
    { length: 29 },
    (_, i) => [0.146 + 0.007 * Math.cos(i * 1.571), 1.735 + i * 0.0045, 0.5 + 0.5 * Math.cos(i * 1.571)] as const,
  )
  turn(neck, folds, { part: METAL.rubber, around: 40 }, upright(0.006, 0.05))
  parts.push([neck, B.neck])
}

const CORSELET: readonly Ring[] = [
  [0.232, 1.735, 0],
  [0.226, 1.758, 0],
  [0.217, 1.766, 1],
  [0.217, 1.77, 1],
  [0.214, 1.774, 1],
  [0.184, 1.775, 0],
  [0.18, 1.779, 1],
  [0.172, 1.786, 1],
  [0.163, 1.786, 1],
  [0.16, 1.77, 0],
]

function limbs(anvil: Anvil): void {
  SIDES.forEach(({ side, upper, fore, thigh, shin }, k) => {
    const mirror = ([a, b]: readonly [number, number]): readonly [number, number] => (side > 0 ? [a, b] : [-b, -a])
    const forge = makeForge(anvil, [upper, fore, thigh, shin])
    const arm = anvil.arms[k]
    const leg = anvil.legs[k]
    const wear = (bone: number, hull: Hull, p: Spec): void => forge(bone, hull, { ...p, arc: mirror(p.arc) })
    wear(upper, arm, {
      arc: [-112, 112],
      run: [0.196, 0.362],
      lift: 0.058,
      thick: 0.015,
      bow: 0.03,
      part: METAL.enamel,
      rivets: 0.05,
      round: 0.3,
      stud: 0.0066,
    })
    wear(upper, arm, { arc: [-112, 112], run: [0.353, 0.372], lift: 0.062, thick: 0.009, part: METAL.brass, round: 0 })
    wear(upper, arm, { arc: [-98, 100], run: [0.34, 0.436], lift: 0.042, thick: 0.01, rivets: 0.07, round: 0.14 })
    wear(upper, arm, { arc: [-90, 92], run: [0.416, 0.494], lift: 0.024, thick: 0.01, rivets: 0.07, round: 0.14 })
    wear(fore, arm, {
      arc: [-142, -38],
      run: [0.497, 0.582],
      lift: 0.005,
      thick: 0.01,
      bow: 0.012,
      round: 0.34,
      rivets: 0.08,
    })
    wear(fore, arm, {
      arc: [-128, 128],
      run: [0.604, 0.79],
      lift: 0.007,
      thick: 0.01,
      flare: 0.008,
      rivets: 0.055,
      round: 0.1,
    })
    for (const x of [0.636, 0.748])
      wear(fore, arm, {
        arc: [122, 238],
        run: [x - 0.013, x + 0.013],
        lift: 0,
        thick: 0.005,
        part: METAL.hide,
        round: 0,
      })
    wear(thigh, leg, {
      arc: [-72, 98],
      run: [0.9, 1.055],
      lift: 0.02,
      thick: 0.011,
      flare: 0.006,
      rivets: 0.055,
      round: 0.14,
    })
    wear(thigh, leg, {
      arc: [-66, 92],
      run: [0.772, 0.915],
      lift: 0.008,
      thick: 0.011,
      flare: 0.008,
      rivets: 0.055,
      round: 0.2,
    })
    wear(thigh, leg, { arc: [88, 298], run: [0.83, 0.858], lift: 0, thick: 0.005, part: METAL.hide, round: 0 })
    wear(shin, leg, {
      arc: [-50, 50],
      run: [0.528, 0.618],
      lift: 0.003,
      thick: 0.012,
      bow: 0.018,
      rivets: 0.06,
      round: 0.42,
    })
    wear(shin, leg, {
      arc: [-104, 104],
      run: [0.182, 0.525],
      lift: 0.007,
      thick: 0.011,
      part: METAL.enamel,
      flare: 0.006,
      rivets: 0.065,
      round: 0.16,
    })
    wear(shin, leg, { arc: [-9, 9], run: [0.205, 0.505], lift: 0.018, thick: 0.006, round: 0.2 })
    for (const y of [0.25, 0.43])
      wear(shin, leg, {
        arc: [98, 262],
        run: [y - 0.014, y + 0.014],
        lift: 0,
        thick: 0.005,
        part: METAL.hide,
        round: 0,
      })
  })
}

const LOW_CAP: readonly Ring[] = [
  [0, 1.322, 0],
  [0.05, 1.325, 0],
  [0.085, 1.342, 0],
  [0.101, 1.37, 0],
  [0.104, 1.4, 0],
  [0.104, 1.43, 0.3],
]
const LOW_RING: readonly Ring[] = [
  [0.104, 1.428, 0],
  [0.1135, 1.43, 1],
  [0.115, 1.433, 1],
  [0.115, 1.445, 1],
  [0.1135, 1.448, 1],
  [0.0955, 1.45, 0.6],
  [0.092, 1.452, 0.4],
]
const HIGH_RING: readonly Ring[] = [
  [0.092, 1.792, 0.4],
  [0.0955, 1.794, 0.6],
  [0.1135, 1.796, 1],
  [0.115, 1.799, 1],
  [0.115, 1.811, 1],
  [0.1135, 1.814, 1],
  [0.104, 1.816, 0],
]
const HIGH_CAP: readonly Ring[] = [
  [0.104, 1.815, 0.3],
  [0.104, 1.845, 0],
  [0.099, 1.876, 0],
  [0.08, 1.904, 0],
  [0.05, 1.921, 0],
  [0.028, 1.925, 0],
]
const STEM: readonly Ring[] = [
  [0.034, 1.921, 0],
  [0.034, 1.931, 1],
  [0.03, 1.935, 1],
  [0.02, 1.936, 0],
  [0.02, 1.96, 0],
  [0.027, 1.963, 1],
  [0.027, 1.976, 1],
  [0.022, 1.98, 1],
  [0.008, 1.981, 0],
  [0.008, 1.996, 0],
  [0.0125, 1.997, 1],
  [0.0125, 2.004, 1],
  [0, 2.005, 0],
]
const HOOP: readonly Ring[] = [
  [0.097, 1.611, 0.2],
  [0.1085, 1.612, 1],
  [0.1095, 1.615, 0.6],
  [0.1095, 1.631, 0.6],
  [0.1085, 1.634, 1],
  [0.097, 1.635, 0.2],
]

function pack(parts: Parts): void {
  const s = lathe(7)
  parts.push([s, B.chest])
  for (const side of [1, -1]) {
    const x = side * TANK.x
    const stand = upright(x, TANK.z)
    turn(s, LOW_CAP, { part: METAL.enamel, around: 44 }, stand)
    turn(s, LOW_RING, { part: METAL.brass, around: 48 }, stand)
    turn(s, HIGH_RING, { part: METAL.brass, around: 48 }, stand)
    turn(s, HIGH_CAP, { part: METAL.enamel, around: 44 }, stand)
    turn(s, HOOP, { part: METAL.iron, around: 44 }, stand)
    turn(s, STEM, { part: METAL.brass, around: 24 }, stand)
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2
      const [dx, dz] = [Math.sin(a), Math.cos(a)]
      turn(s, NUT, { part: METAL.bolt, around: 6 }, facing(at(x + dx * 0.1045, 1.813, TANK.z + dz * 0.1045), Y, 0.62))
      if (i % 2)
        pipe(s, [at(x + dx * 0.103, 1.44, TANK.z + dz * 0.103), at(x + dx * 0.103, 1.8, TANK.z + dz * 0.103)], {
          radius: 0.0062,
          part: METAL.iron,
          sides: 8,
        })
    }
    const wheel: Ring[] = Array.from({ length: 9 }, (_, i) => {
      const t = (i / 8) * Math.PI * 2
      return [0.036 + 0.0045 * Math.cos(t), 1.99 + 0.0045 * Math.sin(t), 0.5] as const
    })
    turn(s, wheel, { part: METAL.iron, around: 32 }, stand)
    for (const a of [0, Math.PI / 2])
      block(
        s,
        { size: at(0.072, 0.0055, 0.0055), bevel: 0.001, part: METAL.iron },
        new Matrix4().makeRotationY(a + 0.4).setPosition(x, 1.99, TANK.z),
      )
    const feed = [
      at(x, 1.948, TANK.z),
      at(x * 0.93, 1.958, -0.255),
      at(x * 0.86, 1.93, -0.205),
      at(x * 0.78, 1.85, -0.175),
      at(x * 0.72, 1.765, -0.145),
    ]
    pipe(s, feed, { radius: 0.0105, part: METAL.brass })
    turn(s, CUFF, { part: METAL.brass, around: 6 }, facing(at(x, 1.948, TANK.z + 0.018), Z))
    const drain = [
      at(x, 1.33, TANK.z),
      at(side * 0.225, 1.285, -0.255),
      at(side * 0.3, 1.3, -0.11),
      at(side * 0.305, 1.4, 0.05),
      at(side * 0.245, 1.505, 0.165),
    ]
    pipe(s, drain, { radius: 0.0155, part: METAL.rubber, ribs: 34, sides: 14 })
    turn(
      s,
      CUFF,
      { part: METAL.brass, around: 20 },
      facing(at(side * 0.245, 1.505, 0.165), at(-side * 0.55, 0.45, 0.6).normalize(), 1.5),
    )
  }
  for (const y of [1.475, 1.735])
    block(s, { size: at(0.3, 0.04, 0.03), bevel: 0.005, part: METAL.iron }, new Matrix4().makeTranslation(0, y, -0.215))
  for (const y of [1.475, 1.735])
    for (const side of [1, -1])
      block(
        s,
        { size: at(0.05, 0.034, 0.1), bevel: 0.004, part: METAL.iron },
        new Matrix4().makeTranslation(side * 0.085, y, -0.255),
      )
  block(
    s,
    { size: at(0.07, 0.34, 0.022), bevel: 0.004, part: METAL.iron },
    new Matrix4().makeTranslation(0, 1.6, -0.205),
  )
  turn(
    s,
    NOZZLE_RINGS,
    { part: METAL.brass, around: 16 },
    facing(at(NOZZLE.x, 1.965, TANK.z - 0.018), at(0, 0.65, -0.76).normalize()),
  )
}

const CUFF: readonly Ring[] = [
  [0.0145, -0.008, 0.4],
  [0.0165, -0.006, 1],
  [0.0165, 0.006, 1],
  [0.0145, 0.008, 1],
  [0.0105, 0.0085, 0],
]
const NOZZLE_RINGS: readonly Ring[] = [
  [0.0085, 0, 0],
  [0.0085, 0.02, 0],
  [0.0115, 0.022, 1],
  [0.0115, 0.03, 1],
  [0.007, 0.046, 0],
  [0.009, 0.05, 1],
  [0.0055, 0.0505, 1],
]

export function armourGeometry(body: BufferGeometry): [BufferGeometry, BufferGeometry] {
  const limb = (bones: number[], spot: Vector3, axis: Vector3, front: Vector3, run: [number, number]): Hull =>
    wrapHull(body, bones, { at: spot, axis, front }, run)
  const trunk = limb(CORE, at(0.004, 0, 0), Y, Z, [1.1, 1.84])
  const arms = SIDES.map(({ side, shoulder, upper, fore }) =>
    limb([shoulder, upper, fore], at(0, 1.735, 0.015), at(side, 0, 0), Y, [0.2, 0.84]),
  )
  const legs = SIDES.map(({ side, thigh, shin }) => limb([thigh, shin], at(side * 0.125, 0, 0), Y, Z, [0.14, 1.08]))
  const forged = (light: boolean): BufferGeometry => {
    const anvil: Anvil = { parts: [], body, light, trunk, arms, legs }
    bell(anvil)
    torso(anvil)
    limbs(anvil)
    pack(anvil.parts)
    return weld(anvil.parts)
  }
  return [forged(false), forged(true)]
}

export function tankGeometry(): BufferGeometry {
  const s = makeSolid()
  const rows = 6
  const wall: Ring[] = Array.from(
    { length: rows + 1 },
    (_, i) => [TANK.radius, TANK.low + ((TANK.high - TANK.low) * i) / rows, 0] as const,
  )
  for (const side of [1, -1]) turn(s, wall, { part: 0, around: 48 }, upright(side * TANK.x, TANK.z))
  return weld([[s, B.chest]])
}

export function visorGeometry(): BufferGeometry {
  const s = makeSolid()
  const { x, z, wide, deep, y, slit } = BELL
  const glass = hullFrom(
    { at: at(x, 0, z), axis: Y, front: Z },
    (a) => 1 / Math.hypot(Math.sin(a) / wide, Math.cos(a) / deep),
  )
  plate(s, glass, {
    arc: [-64, 64],
    run: [y - slit - 0.006, y + slit + 0.006],
    lift: -0.017,
    thick: 0.004,
    part: 0,
    seed: 0,
    round: 0,
  })
  return weld([[s, B.head]])
}
