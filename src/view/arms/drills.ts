import type { HeldId } from '../../sim/kinds.ts'
import type { Drill } from './drill.ts'
import { CARBINE_RELOAD } from './drills/carbine.ts'
import { REPEATER_RELOAD } from './drills/repeater.ts'
import { PISTOL_RELOAD } from './drills/pistol.ts'
import { SNIPER_CYCLE, SNIPER_RELOAD } from './drills/sniper.ts'

export const RELOADS: Record<HeldId, Drill> = {
  sniper: SNIPER_RELOAD,
  carbine: CARBINE_RELOAD,
  repeater: REPEATER_RELOAD,
  pistol: PISTOL_RELOAD,
}
export const CYCLES: Partial<Record<HeldId, Drill>> = { sniper: SNIPER_CYCLE }
