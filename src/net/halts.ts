import { FALL, levelOf } from '../sim/fullstop.ts'
import type { Halt, SimEvent, Stall, World } from '../sim/types.ts'
import { copy } from '../sim/vec.ts'
import { STEP } from '../sim/world.ts'

type Told = Extract<SimEvent, { type: 'halt' }>

interface Halts {
  take(w: World, halt: Halt | undefined, tick: number): void
  step(w: World, at: number, nameOf: (id: number) => string): void
}

export function createHalts(): Halts {
  let phase: Told['what'] | 'none' = 'none'
  let owner: Pick<Told, 'by' | 'own' | 'at'> = { by: '', own: false, at: [0, 0, 0] }

  function tell(w: World, what: Told['what'], steps: number): void {
    phase = what
    w.events.push({ type: 'halt', what, ...owner, at: copy(owner.at), seconds: Math.max(0, steps) * STEP })
  }

  return {
    take(w, halt, tick) {
      const before = w.halt
      if (halt && halt.begin !== before?.begin) phase = 'none'
      if (halt || (before && tick < before.end)) w.halt = halt
    },
    step(w, at, nameOf) {
      const h = w.halt
      w.beat = at
      if (!h) {
        if (phase === 'called' || phase === 'begun') tell(w, 'ended', 0)
        w.hush = w.left = 0
        return
      }
      const who = w.actors.find((a) => a.side === h.by)
      if (who?.alive || phase === 'none')
        owner = { by: nameOf(h.by), own: h.by === w.player.side, at: copy((who ?? w.player).pos) }
      const now: Stall = w.stall ?? [h.begin - at, h.end - at]
      w.hush = levelOf(now)
      w.left = Math.min(1, Math.max(0, now[1] / (h.end - h.begin)))
      if (phase === 'none' && now[1] > 0) tell(w, 'called', now[0])
      if (phase === 'called' && now[0] <= 0) tell(w, 'begun', now[1])
      if (phase === 'begun' && now[1] <= 0) tell(w, 'ended', 0)
      if (now[1] < -FALL && at > h.end + FALL) w.halt = undefined
    },
  }
}
