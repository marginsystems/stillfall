import { existsSync, readFileSync } from 'node:fs'
import { PerspectiveCamera } from 'three'
import type { HeldId } from '../../src/sim/kinds.ts'
import { HELD } from '../../src/view/arms/feel.ts'
import { createFittings, seatFrontGrip } from '../../src/view/arms/fittings.ts'
import type { Baked } from '../../src/view/arms/reach.ts'
import { createRig } from '../../src/view/arms/rig.ts'
import type { Rig } from '../../src/view/arms/rig.ts'
import type { ArmsState } from '../../src/view/contract.ts'
import { bare } from './glb.ts'

export const BAKED = 'public/arms/grips.json'

export async function loadRig(fresh = false): Promise<Rig> {
  const [skin, ...guns] = await Promise.all(['arms', ...HELD].map((n) => bare(`public/arms/${n}.glb`)))
  const fittings = await bare('public/arms/fittings.glb')
  HELD.forEach((id, i) => seatFrontGrip(fittings, id, guns[i]))
  const baked = !fresh && existsSync(BAKED) ? (JSON.parse(readFileSync(BAKED, 'utf8')) as Baked) : undefined
  const rig = createRig(skin, guns, baked)
  rig.dress(createFittings(fittings))
  return rig
}

export const holding = (weapon: HeldId, more: Partial<ArmsState> = {}): ArmsState => ({
  weapon,
  aim: 0,
  speed: 0,
  sprint: 0,
  crouch: 0,
  grounded: true,
  turnX: 0,
  turnY: 0,
  reload: -1,
  cycle: -1,
  draw: 1,
  ammo: 5,
  hidden: false,
  ...more,
})

export function* poses(weapon: HeldId): Generator<[string, ArmsState]> {
  yield ['hip', holding(weapon)]
  yield ['aim', holding(weapon, { aim: weapon === 'sniper' ? 0.8 : 1 })]
  yield ['half aim', holding(weapon, { aim: 0.5 })]
  yield ['sprint', holding(weapon, { sprint: 1, speed: 6.5 })]
  yield ['crouch', holding(weapon, { crouch: 1 })]
  for (const draw of [0.2, 0.4, 0.6, 0.8]) yield [`draw ${draw}`, holding(weapon, { draw })]
  for (let i = 0; i <= 40; i++) yield [`reload ${i / 40}`, holding(weapon, { reload: i / 40 })]
  if (weapon === 'sniper') for (let i = 0; i <= 20; i++) yield [`cycle ${i / 20}`, holding(weapon, { cycle: i / 20 })]
}

export function hold(rig: Rig, state: ArmsState, aspect = 16 / 9): void {
  const eye = new PerspectiveCamera(62, aspect, 0.05, 3000)
  rig.reset()
  rig.update(state, 1 / 60, eye)
}
