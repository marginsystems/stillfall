import { PULL, RECOVER, RELEASE } from '../sim/grenades.ts'
import type { BladeId, GadgetId, LobId } from '../sim/kinds.ts'
import { clamp } from '../sim/vec.ts'
import type { Carried, Toss } from '../view/contract.ts'
import { QUICK_IN, QUICK_OUT } from '../view/gadgets/cuts.ts'

type Extra = GadgetId | BladeId
type Hands = 'gun' | Carried

const PUT_AWAY: Record<Hands, number> = { gun: 0.34, saw: 0.34, tools: 0.2, knife: 0.2, lob: 0.2 }
const RAISED = 0.66
const DIPS = 0.1

interface Part {
  hidden: boolean
  draw: number
  leave: number | undefined
}

interface Held {
  gun: Part
  gadget: Part & { weapon: Carried | null; quick: boolean; toss?: Toss }
}

interface Swap {
  step(gadget: Extra | null, draw: number, hidden: boolean, quick?: number, toss?: Toss | null): Held
  reset(): void
}

function dipOf(quick: number): number {
  if (quick < 0 || quick >= RAISED) return 1
  const down = clamp(1 - quick / DIPS, 0, 1)
  const up = clamp((quick - QUICK_OUT + 0.06) / (RAISED - QUICK_OUT + 0.06), 0, 1)
  return Math.max(down * down, up)
}

const LOBBED = RELEASE + 0.15

function tossDip({ pull, swing }: Toss): number {
  const down = clamp(1 - (pull * PULL) / DIPS, 0, 1)
  const up = clamp((swing - LOBBED) / (RECOVER - LOBBED), 0, 1)
  return Math.max(down * down, up * up * (3 - 2 * up))
}

export function createSwap(): Swap {
  let now: Hands = 'gun'
  let going: Hands | null = null
  let late = 0
  let last: Toss | null = null
  let kind: LobId = 'frag'

  return {
    step(gadget, draw, hidden, quick = -1, toss = null) {
      if (toss && !hidden) {
        last = toss
        kind = toss.kind
        going = null
        const dip = tossDip(toss)
        const armed = gadget === null
        return {
          gun: { hidden: !armed, draw: dip, leave: undefined },
          gadget: { weapon: 'lob', hidden: toss.swing >= LOBBED + 0.1, draw: 1, leave: undefined, quick: true, toss },
        }
      }
      if (last) {
        if (last.swing < RELEASE && !hidden) {
          going = 'lob'
          late = PUT_AWAY.lob
        }
        last = null
      }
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
          ...(side === 'lob' && { toss: { kind, pull: 1, swing: -1 } }),
        },
      }
    },
    reset() {
      now = 'gun'
      going = null
      late = 0
      last = null
    },
  }
}
