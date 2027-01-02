import type { ArmId } from '../sim/kinds.ts'
import type { Arrival } from '../view/contract.ts'
import { inTurn } from '../view/exchange.ts'

export type Asked = ArmId | 'lob'

export interface Holster {
  has(id: Asked): boolean
  want(id: Asked): void
}

export interface Piece {
  name: string
  folder: string
  arms: readonly Asked[]
  spare?: boolean
  fetch(): Promise<unknown>
  build(): Promise<Arrival>
}

export interface Late extends Holster {
  readonly done: boolean
  begin(): void
  close(): Promise<void>
  open(introduce: (arrival: Arrival) => Promise<void>): void
  settle(ms: number): Promise<void>
}

interface Times {
  wait(ms: number): Promise<void>
  again: readonly number[]
}

const AT_ONCE = 2
const PLAIN: Times = { wait: (ms) => new Promise((go) => setTimeout(go, ms)), again: [1000, 3000, 8000] }

export const EMPTY: Holster = { has: () => true, want() {} }

export function createLate(pieces: readonly Piece[], changed: (piece: Piece) => void, times = PLAIN): Late {
  const here = new Set<Piece>()
  const asked = new Set<Piece>()
  const coming = new Map<Piece, Promise<void>>()
  const building = new Set<Promise<unknown>>()
  const fetching = inTurn(AT_ONCE)
  const showing = inTurn(1)
  let introduce: ((arrival: Arrival) => Promise<void>) | null = null
  let begun = false
  let pass = (): void => undefined
  let gate: Promise<void> | null = null

  const fetched = async (piece: Piece): Promise<void> => {
    for (const ms of times.again) {
      try {
        await piece.fetch()
        return
      } catch (e) {
        console.warn(`The ${piece.name} did not arrive, one more try`, e)
        await times.wait(ms)
      }
    }
    await piece.fetch()
  }
  const show = async (piece: Piece): Promise<void> => {
    if (gate) await gate
    const late = introduce
    const built = piece.build()
    building.add(built)
    try {
      const arrival = await built
      if (late) await late(arrival)
      arrival.seen?.()
    } finally {
      building.delete(built)
    }
  }
  const bring = async (piece: Piece): Promise<void> => {
    try {
      await fetching(() => fetched(piece))
      await showing(() => show(piece))
      here.add(piece)
      changed(piece)
    } catch (e) {
      console.warn(`The ${piece.name} will not come`, e)
    } finally {
      coming.delete(piece)
    }
  }
  const start = (piece: Piece): void => {
    if (!here.has(piece) && !coming.has(piece)) coming.set(piece, bring(piece))
  }
  const pieceOf = (id: Asked): Piece | undefined => pieces.find((p) => p.arms.includes(id))

  return {
    get done() {
      return begun && coming.size === 0
    },
    begin() {
      begun = true
      pieces.filter((p) => !p.spare || asked.has(p)).forEach(start)
    },
    async close() {
      gate = new Promise((go) => (pass = go))
      await Promise.allSettled(building)
    },
    open(how) {
      introduce = how
      gate = null
      pass()
    },
    async settle(ms) {
      await Promise.race([Promise.all(coming.values()), times.wait(ms)])
    },
    has(id) {
      const piece = pieceOf(id)
      return !piece || here.has(piece)
    },
    want(id) {
      const piece = pieceOf(id)
      if (piece && begun) start(piece)
      else if (piece) asked.add(piece)
    },
  }
}
