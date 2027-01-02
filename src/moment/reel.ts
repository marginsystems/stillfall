import type { Entry } from '../net/messages.ts'
import { TAPE } from './script.ts'

export const RATE = 60
export const ROOM = 192 * 1024

interface Shot {
  tick: number
  bytes: Uint8Array<ArrayBuffer>
}

export interface Tape {
  shots: Shot[]
  roster: Entry[]
}

interface Piece {
  tick: number
  at: number
  size: number
}

interface Known {
  entry: Entry
  left: number
}

interface Reel {
  readonly size: number
  readonly first: number
  readonly last: number
  take(tick: number, bytes: Uint8Array): void
  who(list: readonly Entry[]): void
  nameOf(id: number): string | null
  cut(from: number, to: number): Tape | null
  clear(): void
}

export function createReel(room = ROOM): Reel {
  const ring = new Uint8Array(room)
  const known = new Map<number, Known>()
  let pieces: Piece[] = []
  let head = 0
  let used = 0

  const first = (): number => pieces.at(0)?.tick ?? Infinity
  const last = (): number => pieces.at(-1)?.tick ?? -Infinity
  const drop = (): void => void (used -= pieces.shift()?.size ?? 0)

  function read({ at, size }: Piece): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(size)
    const straight = Math.min(size, room - at)
    out.set(ring.subarray(at, at + straight))
    out.set(ring.subarray(0, size - straight), straight)
    return out
  }

  return {
    get size() {
      return used
    },
    get first() {
      return first()
    },
    get last() {
      return last()
    },
    take(tick, bytes) {
      const size = bytes.length
      if (size > room) return
      while (pieces.length && (used + size > room || tick - first() > TAPE.kept * RATE)) drop()
      const straight = Math.min(size, room - head)
      ring.set(bytes.subarray(0, straight), head)
      ring.set(bytes.subarray(straight), 0)
      pieces.push({ tick, at: head, size })
      head = (head + size) % room
      used += size
    },
    who(list) {
      for (const k of known.values()) k.left = Math.min(k.left, last())
      for (const entry of list) known.set(entry.id, { entry, left: Infinity })
      for (const [id, { left }] of known) if (left < first()) known.delete(id)
    },
    nameOf: (id) => known.get(id)?.entry.name ?? null,
    cut(from, to) {
      if (from < first() || to > last()) return null
      const begin = pieces.findLastIndex((p) => p.tick <= from)
      const end = pieces.findIndex((p) => p.tick >= to)
      return {
        shots: pieces.slice(begin, end + 1).map((p) => ({ tick: p.tick, bytes: read(p) })),
        roster: [...known.values()].map(({ entry }) => entry),
      }
    },
    clear() {
      pieces = []
      head = used = 0
      known.clear()
    },
  }
}
