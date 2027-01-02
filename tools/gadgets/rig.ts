import { existsSync, readFileSync } from 'node:fs'
import type { BladeId, GadgetId } from '../../src/sim/kinds.ts'
import type { Baked } from '../../src/view/arms/reach.ts'
import type { GadgetState } from '../../src/view/contract.ts'
import { FILES } from '../../src/view/gadgets/kit.ts'
import type { Scenes } from '../../src/view/gadgets/models.ts'
import { createGadgetRig } from '../../src/view/gadgets/rig.ts'
import type { GadgetRig } from '../../src/view/gadgets/rig.ts'
import { bare } from '../arms/glb.ts'

export const BAKED = 'public/gadgets/grips.json'

export async function loadScenes(): Promise<Scenes> {
  const scenes: Scenes = {}
  for (const f of FILES) scenes[f] = await bare(`public/gadgets/${f}.glb`)
  return scenes
}

export async function loadGadgetRig(fresh = false): Promise<GadgetRig> {
  const baked = !fresh && existsSync(BAKED) ? (JSON.parse(readFileSync(BAKED, 'utf8')) as Baked) : undefined
  return createGadgetRig(await bare('public/arms/arms.glb'), await loadScenes(), baked)
}

export const carrying = (weapon: GadgetId | BladeId | null, more: Partial<GadgetState> = {}): GadgetState => ({
  weapon,
  variant: 0,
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
  ammo: 6,
  hidden: false,
  ...more,
})
