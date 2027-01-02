import { personOf } from '../sim/person.ts'
import type { Actor, Halt, Stall, WolfPose, World } from '../sim/types.ts'
import { openYaw, packYaw } from './wire.ts'
import type { Reader, Writer } from './wire.ts'

const STOP = 1
const PACK = 2
const RUNS = 16
const MINE = 32

export interface Tail {
  full: number
  halt?: Halt
  stall?: Stall
  wolves?: WolfPose[]
}

const writeStall = (out: Writer, [begin, end]: Stall): void => {
  out.i16(begin)
  out.i16(end)
}

export function writeTail(out: Writer, w: World, a: Actor | null): void {
  if (w.wolves.length) {
    out.u8(PACK)
    out.boxed(1, () => {
      out.u8(w.wolves.length)
      for (const wolf of w.wolves) {
        out.place(wolf.pos)
        out.u16(packYaw(wolf.yaw))
        out.u8(Math.ceil(wolf.health))
        out.u8(Math.round(wolf.speed * 40))
        out.u8(wolf.bite < 0 ? 0 : 1 + Math.round(wolf.bite * 240))
        out.f32(wolf.time)
        out.f32(wolf.stride)
      }
    })
  }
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
    if (kind === PACK) {
      tail.wolves = Array.from({ length: part.u8() }, () => {
        const pos = part.place()
        const yaw = openYaw(part.u16())
        const health = part.u8()
        const speed = part.u8() / 40
        const bite = part.u8()
        return { pos, yaw, health, speed, bite: bite ? (bite - 1) / 240 : -1, time: part.f32(), stride: part.f32() }
      })
    }
    if (kind !== STOP) continue
    const flags = part.u8()
    tail.full = Math.min(2, flags & 15)
    if (flags & RUNS) tail.halt = { by: part.u8(), begin: tick + part.i16(), end: tick + part.i16() }
    if (flags & MINE) tail.stall = [part.i16(), part.i16()]
  }
  return tail
}
