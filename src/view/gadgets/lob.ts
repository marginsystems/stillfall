import { Euler, Group, Matrix4, Quaternion, Vector3 } from 'three'
import type { LobId } from '../../sim/kinds.ts'
import { PULL, RELEASE } from '../../sim/grenades.ts'
import type { PartName, Take, Takes } from '../arms/grips.ts'
import type { Model, Part } from '../arms/model.ts'
import { FEEL } from '../arms/feel.ts'
import { createMotion } from '../arms/motion.ts'
import type { Stance } from '../arms/reach.ts'
import { clamp, lerp, smooth } from '../arms/spring.ts'
import type { Key } from '../arms/track.ts'
import type { Toss } from '../contract.ts'
import { along, place, track } from './cuts.ts'
import type { Track } from './cuts.ts'
import { copyOf } from './models.ts'
import type { Scenes, Shape } from './models.ts'
import type { Carry } from './motion.ts'

const LOB_FILE = 'grenades'
const LOBS: readonly LobId[] = ['frag', 'flash', 'smoke']
const PARTS: Record<LobId, PartName> = { frag: 'body', flash: 'shroud', smoke: 'mag' }
const TAKES: Record<LobId, string> = { frag: 'gun', flash: 'flash', smoke: 'smoke' }

const round = (kind: LobId): Take => ({
  pose: 'mag_hold',
  at: [0.004, -0.004, 0],
  hand: [
    [0, 0.12, -1],
    [-1, 0, 0],
  ],
  solid: [PARTS[kind]],
  around: [0, 1, 2, 3, 4],
})

export const LOB_GRIPS: Takes = {
  right: Object.fromEntries(LOBS.map((k) => [TAKES[k], round(k)])),
  left: {
    gun: { pose: 'knife', at: [-0.5, -0.6, 0.3], fit: false },
    ring: {
      pose: 'bolt',
      at: [0, 0.074, 0],
      hand: [
        [0, -1, 0.1],
        [0, 0, 1],
      ],
      on: 'bolt',
      solid: ['bolt'],
      seat: false,
    },
  },
}

const FLAT = 84
const COCKED = {
  at: [0.185, -0.1, -0.4],
  arm: [-0.1, 0.8, -0.58],
  thumb: [-0.55, 0.45, 0.6],
  lean: FLAT,
} as const

const PULLS = track([
  { t: 0, at: [0.3, -0.42, -0.34], arm: [-0.4, 0.5, -0.75], thumb: [-0.8, 0.55, 0], lean: FLAT },
  { t: 0.09, at: [0.11, -0.19, -0.42], arm: [-0.45, 0.4, -0.8], thumb: [-0.85, 0.5, 0.1], lean: FLAT },
  { t: 0.16, at: [0.075, -0.14, -0.43], arm: [-0.45, 0.36, -0.8], thumb: [-0.88, 0.46, 0.1], lean: FLAT },
  { t: 0.23, at: [0.11, -0.145, -0.42], arm: [-0.4, 0.42, -0.8], thumb: [-0.86, 0.5, 0.15], lean: FLAT },
  { t: PULL, ...COCKED },
])

const SWINGS = track([
  { t: 0, ...COCKED },
  { t: 0.05, at: [0.27, -0.01, -0.31], arm: [-0.05, 0.92, -0.35], thumb: [-0.5, 0.3, 0.8], lean: FLAT },
  { t: RELEASE, at: [0.11, 0.005, -0.6], arm: [-0.25, 0.42, -0.87], thumb: [-0.6, 0.7, 0.3], lean: FLAT },
  { t: 0.2, at: [0.01, -0.11, -0.62], arm: [-0.45, 0.05, -0.9], thumb: [-0.55, 0.8, -0.1], lean: FLAT },
  { t: 0.3, at: [-0.03, -0.34, -0.48], arm: [-0.5, -0.05, -0.86], thumb: [-0.4, 0.9, -0.1], lean: FLAT },
  { t: 0.38, at: [0.05, -0.6, -0.34], arm: [-0.4, 0.1, -0.9], thumb: [-0.4, 0.9, 0], lean: FLAT },
])

const HOOKED = 0.15
const DRAWN = 0.225
const DRAW = 0.085
const DROPS = new Vector3(-0.3, -0.42, 0.1)
const RINGS: readonly Key[] = [
  { t: 0, take: 'ring', off: [0, 0.24, 0.12], open: 0.5 },
  { t: 0.08, take: 'ring', off: [0, 0.06, 0.03], open: 0.45 },
  { t: 0.135, take: 'ring' },
  { t: PULL, take: 'ring' },
]
const opens = (kind: LobId): readonly Key[] => [
  { t: 0, take: TAKES[kind] },
  { t: RELEASE - 0.015, take: TAKES[kind] },
  { t: RELEASE + 0.03, take: TAKES[kind], open: 0.95 },
  { t: 0.34, take: TAKES[kind], open: 0.7 },
]
const grips = (kind: LobId): readonly Key[] => [{ t: 0, take: TAKES[kind] }]

const LOB_CARRY: Stance['carry'] = {
  left: [-0.22, -0.34, -0.1],
  right: [0.27, -0.33, 0.02],
  out: { left: 0.5, right: 0.9 },
}

export interface LobHands {
  readonly model: Model
  readonly shapes: Readonly<Record<LobId, Shape>>
  step(toss: Toss, c: Carry): Omit<Stance, 'fresh'>
  reset(): void
}

export function createLobHands(scenes: Scenes): LobHands {
  const file = scenes[LOB_FILE]
  const root = new Group()
  root.name = 'grenades'
  const named = (name: string): Shape => {
    const found = file.getObjectByName(name)
    if (!found) throw Error(`${LOB_FILE}.glb has no ${name}`)
    return found as Shape
  }
  const shapes = { frag: named('frag'), flash: named('flash'), smoke: named('smoke') }
  const held = LOBS.map((k) => copyOf(shapes[k]))
  const ring = copyOf(named('ring'))
  root.add(...held, ring)
  const parts = new Map<PartName, Part>([['bolt', { node: ring, home: new Vector3() }]])
  LOBS.forEach((k, i) => parts.set(PARTS[k], { node: held[i], home: new Vector3() }))

  const right = Object.fromEntries(LOBS.map((k) => [k, { grip: grips(k), open: opens(k) }])) as Record<
    LobId,
    Record<'grip' | 'open', readonly Key[]>
  >
  const base = createMotion()
  const now = place()
  const pulled = along(PULLS, DRAWN, place())
  const from = new Vector3(0, DRAW, 0).applyQuaternion(pulled.turn).add(pulled.at)
  const seen = new Vector3()
  const back = new Matrix4()
  const turn = new Quaternion()
  const lean = new Euler()

  function slide(t: number): void {
    if (t <= DRAWN) {
      const k = clamp((t - HOOKED) / (DRAWN - HOOKED), 0, 1)
      ring.position.set(0, DRAW * k * k, 0)
      ring.quaternion.identity()
      return
    }
    const k = clamp((t - DRAWN) / (PULL - DRAWN), 0, 1)
    seen.copy(from).addScaledVector(DROPS, k * (0.6 + 0.4 * k))
    ring.position.copy(seen.applyMatrix4(back.copy(root.matrix).invert()))
    ring.quaternion.copy(turn.copy(root.quaternion).invert()).multiply(pulled.turn)
  }

  return {
    model: {
      id: 'repeater',
      root,
      parts,
      mark: () => new Vector3(),
      line: { x: 0, y: 0, z: 0, tip: 0 },
      apply() {},
    },
    shapes,
    step(toss, { state, dt, rise, side, aspect }) {
      const thrown = toss.swing >= 0
      const t = toss.pull * PULL
      const keys: Track = thrown ? SWINGS : PULLS
      along(keys, thrown ? toss.swing : t, now)
      base.step({
        state: { ...state, weapon: 'pistol', aim: 0, reload: -1, cycle: -1, ammo: 1, sprint: 0, draw: 1 },
        dt,
        yaw: state.turnX || 0,
        pitch: state.turnY || 0,
        rise,
        side,
        aspect,
      })
      const wide = lerp(1, clamp(aspect / (16 / 9), 0.72, 1.12), 0.6)
      const calm = thrown ? 0.3 : smooth(t / PULL)
      root.position.copy(now.at)
      root.position.x *= wide
      const off = (i: number): number => (base.at[i] - FEEL.pistol.hip[i] * (i === 0 ? wide : 1)) * calm
      root.position.add(seen.set(off(0), off(1), off(2)))
      root.quaternion.copy(now.turn).premultiply(turn.setFromEuler(lean.set(off(3), off(4), off(5))))
      root.updateMatrix()
      LOBS.forEach((k, i) => (held[i].visible = k === toss.kind && toss.swing < RELEASE))
      ring.visible = !thrown
      if (!thrown) slide(t)
      return {
        left: thrown ? null : RINGS,
        right: thrown ? right[toss.kind].open : right[toss.kind].grip,
        t: thrown ? toss.swing : t,
        pull: 0,
        aim: 0,
        busy: 0,
        carry: LOB_CARRY,
      }
    },
    reset: () => base.reset(),
  }
}
