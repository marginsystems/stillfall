import { personOf } from '../sim/person.ts'
import type { Actor, Halt, Stall, World } from '../sim/types.ts'
import type { Reader, Writer } from './wire.ts'

const STOP = 1
const RUNS = 16
const MINE = 32

export interface Tail {
  full: number
  halt?: Halt
  stall?: Stall
}

const writeStall = (out: Writer, [begin, end]: Stall): void => {
  out.i16(begin)
  out.i16(end)
}

export function writeTail(out: Writer, w: World, a: Actor | null): void {
  const h = w.halt
  const full = a?.full ?? 0
  const stall = h && a ? personOf(w, a).stall : undefined
  if (!h && !full) return
  out.u8(STOP)
  out.boxed(1, () => {
    out.u8(full | (h ? RUNS : 0) | (stall ? MINE : 0))
    if (h) {
      out.u8(h.by)
      writeStall(out, [h.begin - w.tick, h.end - w.tick])
    }
    if (stall) writeStall(out, stall)
  })
}

export function readTail(r: Reader, tick: number): Tail {
  const tail: Tail = { full: 0 }
  while (r.left > 1) {
    const kind = r.u8()
    const size = r.u8()
    if (size > r.left) break
    const part = r.box(size)
    if (kind !== STOP) continue
    const flags = part.u8()
    tail.full = Math.min(2, flags & 15)
    if (flags & RUNS) tail.halt = { by: part.u8(), begin: tick + part.i16(), end: tick + part.i16() }
    if (flags & MINE) tail.stall = [part.i16(), part.i16()]
  }
  return tail
}
