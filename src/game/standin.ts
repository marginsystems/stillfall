import { ISSUED } from '../sim/kinds.ts'
import type { SoldierKind } from '../sim/kinds.ts'
import type { Team, Vec3 } from '../sim/level.ts'
import { add, sub, up, yawOf } from '../sim/vec.ts'
import type { SoldierPose } from '../view/contract.ts'

export const LOBBY = { allies: 5, foes: 6 }

const ABSENT: readonly (readonly [SoldierKind, Team])[] = [['warden', 1]]
const AWAY = [5, 16, 45]
const EYES = 1.9

export const standIns = (eye: Vec3, ahead: Vec3): SoldierPose[] =>
  ABSENT.flatMap(([kind, team]) => AWAY.map((away) => ({ kind, team, at: up(add(eye, ahead, away), -EYES) }))).map(
    ({ kind, team, at }, i) => ({
      id: -1 - i,
      team,
      kind,
      weapon: ISSUED[kind],
      pos: at,
      vel: [0, 0, 0],
      yaw: yawOf(sub(eye, at)),
      pitch: 0,
      crouch: 0,
      aim: 0,
      sprint: false,
      reload: -1,
      alive: true,
    }),
  )
