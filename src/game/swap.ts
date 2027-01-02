import type { BladeId, GadgetId } from '../sim/kinds.ts'
import { clamp } from '../sim/vec.ts'
import { QUICK_IN, QUICK_OUT } from '../view/gadgets/cuts.ts'

type Extra = GadgetId | BladeId
type Hands = 'gun' | Extra

const PUT_AWAY: Record<Hands, number> = { gun: 0.34, saw: 0.34, tools: 0.2, knife: 0.2 }
const RAISED = 0.66
const DIPS = 0.1

interface Part {
  hidden: boolean
  draw: number
  leave: number | undefined
}

interface Held {
  gun: Part
  gadget: Part & { weapon: Extra | null; quick: boolean }
}

interface Swap {
  step(gadget: Extra | null, draw: number, hidden: boolean, quick?: number): Held
  reset(): void
}

function dipOf(quick: number): number {
  if (quick < 0 || quick >= RAISED) return 1
  const down = clamp(1 - quick / DIPS, 0, 1)
  const up = clamp((quick - QUICK_OUT + 0.06) / (RAISED - QUICK_OUT + 0.06), 0, 1)
  return Math.max(down * down, up)
}

export function createSwap(): Swap {
  let now: Hands = 'gun'
  let going: Hands | null = null
  let late = 0

  return {
    step(gadget, draw, hidden, quick = -1) {
      const next: Hands = gadget ?? 'gun'
      if ((next === 'gun') !== (now === 'gun')) {
        going = going || hidden ? null : now
        late = going ? PUT_AWAY[going] : 0
      }
      now = next
      if (hidden || (going && draw >= PUT_AWAY[going])) going = null
      if (hidden || draw >= 1) late = 0
      const dip = dipOf(quick)
      const rise = Math.min(clamp((draw - late) / (1 - late), 0, 1), dip)
      const leave = going ? draw / PUT_AWAY[going] : undefined
      const side = going ?? next
      const armed = side === 'gun'
      const out = quick >= 0 && quick < QUICK_OUT
      const cuts = out && (armed || quick >= QUICK_IN)
      return {
        gun: { hidden: hidden || !armed, draw: rise, leave: armed ? leave : undefined },
        gadget: {
          weapon: cuts ? 'knife' : armed ? gadget : side,
          hidden: hidden || (armed && !cuts),
          draw: cuts ? 1 : rise,
          leave: armed || cuts ? undefined : leave,
          quick: cuts,
        },
      }
    },
    reset() {
      now = 'gun'
      going = null
      late = 0
    },
  }
}
