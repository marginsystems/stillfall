import type { GadgetId } from '../sim/kinds.ts'
import { clamp } from '../sim/vec.ts'

type Hands = 'gun' | GadgetId

const PUT_AWAY: Record<Hands, number> = { gun: 0.34, saw: 0.34, tools: 0.2 }

interface Part {
  hidden: boolean
  draw: number
  leave: number | undefined
}

interface Held {
  gun: Part
  gadget: Part & { weapon: GadgetId | null }
}

interface Swap {
  step(gadget: GadgetId | null, draw: number, hidden: boolean): Held
  reset(): void
}

export function createSwap(): Swap {
  let now: Hands = 'gun'
  let going: Hands | null = null
  let late = 0

  return {
    step(gadget, draw, hidden) {
      const next: Hands = gadget ?? 'gun'
      if ((next === 'gun') !== (now === 'gun')) {
        going = going || hidden ? null : now
        late = going ? PUT_AWAY[going] : 0
      }
      now = next
      if (hidden || (going && draw >= PUT_AWAY[going])) going = null
      if (hidden || draw >= 1) late = 0
      const rise = clamp((draw - late) / (1 - late), 0, 1)
      const leave = going ? draw / PUT_AWAY[going] : undefined
      const side = going ?? next
      const armed = side === 'gun'
      return {
        gun: { hidden: hidden || !armed, draw: rise, leave: armed ? leave : undefined },
        gadget: {
          weapon: armed ? gadget : side,
          hidden: hidden || armed,
          draw: rise,
          leave: armed ? undefined : leave,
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
