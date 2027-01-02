import { setSlow } from '../sim/bubble.ts'
import type { LobId } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import type { Actor, World } from '../sim/types.ts'
import { up } from '../sim/vec.ts'
import { STEP } from '../sim/world.ts'
import { drive, enter, L, quiet } from './direct.ts'
import type { Take } from './direct.ts'
import { aimLead, banish, foes, lane, open, send, stand } from './staging.ts'
import type { Lane } from './staging.ts'

interface Plan {
  kind: LobId
  seconds: number
  press: number
  let: number
  lift: number
  range: number
  after?: number
  hold?: readonly [from: number, to: number]
  shoot?: number
  nobody?: boolean
  walk?: readonly [from: number, to: number]
}

function meet(w: World, { range, nobody }: Plan): { l: Lane; them: Actor[] } {
  quiet(w, false)
  w.rules.cinema = false
  const l = lane(w, 22, L(-0.8, 36, -2, 14))
  const them = nobody ? [] : foes(w).slice(0, 3)
  banish(w, them)
  enter(w, l, 1)
  them.forEach((f, i) => {
    const at = open(w, l, range + [0, 1.6, -1.2][i], [0.2, -1.9, 2.1][i])
    stand(w, f, at, l.from, 1)
    send(f, open(w, l, range + [0.6, 1, -0.6][i], [0.6, -1.5, 1.7][i]), 0.5, false)
  })
  return { l, them }
}

function thrown(plan: Plan): Take {
  return {
    seconds: plan.seconds,
    setup(game, w) {
      const { l, them } = meet(w, plan)
      const a = drive(game, w)
      let held = false
      return (t) => {
        const walks = plan.walk !== undefined && t > plan.walk[0]
        const aim: Vec3 = walks ? up(open(w, l, 60, 0), 2) : up(open(w, l, plan.range, 0), plan.lift)
        const frag = plan.shoot !== undefined && t > plan.shoot ? w.lobs[0] : undefined
        const after = plan.after !== undefined && t > plan.after ? them.find((f) => f.alive) : undefined
        const at = frag ? frag.pos : after ? aimLead(w, after, 'chest') : aim
        const err = a.at(w, at, frag || after ? 9 : 6, STEP)
        a.c.lob = t >= plan.press && t < plan.let ? plan.kind : null
        const [go, halt] = plan.walk ?? [99, 99]
        a.c.forward = t < plan.press ? 0.5 : t >= go && t < halt ? 1 : 0
        a.c.aim = !!frag || !!after
        a.c.fire = (!!frag && t > (plan.shoot ?? 0) + 0.45 && err < 0.01) || (!!after && err < 0.03)
        const [from, to] = plan.hold ?? [99, 99]
        const on = t >= from && t < to
        if (on !== held) {
          held = on
          setSlow(w, on)
        }
      }
    },
  }
}

export const THROWS: Record<string, Take> = {
  'lob-frag': thrown({ kind: 'frag', seconds: 5.5, press: 0.5, let: 1.5, lift: 1.5, range: 13 }),
  'lob-tap': thrown({ kind: 'frag', seconds: 2, press: 0.3, let: 0.35, lift: 1.5, range: 13 }),
  'lob-hung': thrown({
    kind: 'frag',
    seconds: 5.5,
    press: 0.3,
    let: 0.9,
    lift: 2.4,
    range: 11,
    hold: [1.85, 4],
    shoot: 2.1,
  }),
  'lob-flash': thrown({ kind: 'flash', seconds: 6, press: 0.4, let: 0.9, lift: 2.6, range: 10 }),
  'lob-smoke': thrown({ kind: 'smoke', seconds: 16, press: 0.4, let: 1, lift: 0.8, range: 9, nobody: true }),
  'lob-inside': thrown({
    kind: 'smoke',
    seconds: 8,
    press: 0.4,
    let: 1,
    lift: 0.8,
    range: 9,
    nobody: true,
    walk: [2.5, 6],
  }),
  'lob-cover': thrown({ kind: 'smoke', seconds: 8, press: 0.4, let: 1, lift: 0.8, range: 9 }),
}
