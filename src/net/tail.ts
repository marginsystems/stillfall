import type { LobId } from '../sim/kinds.ts'
import { personOf } from '../sim/person.ts'
import { CLOUD_LIFE } from '../sim/smoke.ts'
import type { Actor, Halt, Pouch, Stall, World } from '../sim/types.ts'
import type { Drifting, Flying } from './lobs.ts'
import { LOB_IDS } from './news.ts'
import type { Reader, Writer } from './wire.ts'

const STOP = 1
const POUCH = 2
const LOBS = 3
const CLOUDS = 4
const RUNS = 16
const MINE = 32
const LOBS_EVERY = 6
const CLOUDS_EVERY = 24
const MOST = 14
const AGE = 10_000
const BLIND = 80
const STILL = 16
const FREE = 32

export interface Tail {
  full: number
  halt?: Halt
  stall?: Stall
  pouch?: Pouch
  blind: number
  lobs: Flying[]
  clouds: Drifting[]
}

const writeStall = (out: Writer, [begin, end]: Stall): void => {
  out.i16(begin)
  out.i16(end)
}

const lobNumber = (kind: LobId | null): number => (kind ? LOB_IDS.indexOf(kind) + 1 : 0)
const lobOf = (n: number): LobId | null => LOB_IDS[(n & 3) - 1] ?? null

function writePouch(out: Writer, p: Pouch, blind: number): void {
  out.u8(p.frag | (p.second << 2) | (lobNumber(p.held) << 4))
  out.u8(lobNumber(p.next) | (lobNumber(p.down) << 2))
  out.u8(Math.min(255, Math.ceil(blind * BLIND)))
  if (!p.held) return
  out.f32(p.pull)
  out.f32(p.swing)
}

function readPouch(r: Reader, tail: Tail): void {
  const has = r.u8()
  const wants = r.u8()
  tail.blind = r.u8() / BLIND
  const held = lobOf(has >> 4)
  const arm = held ? { pull: r.f32(), swing: r.f32() } : { pull: 0, swing: -1 }
  tail.pouch = { frag: has & 3, second: (has >> 2) & 3, held, next: lobOf(wants), down: lobOf(wants >> 2), ...arm }
}

function writeLobs(out: Writer, w: World): void {
  for (const t of w.lobs.slice(-MOST)) {
    out.u16(t.id & 0xffff)
    out.u8(LOB_IDS.indexOf(t.kind) | (t.still ? STILL : 0) | (t.free ? FREE : 0))
    out.u8(t.owner)
    out.place(t.pos)
    out.place(t.vel)
    out.u16(Math.min(65535, Math.round(t.age * AGE)))
  }
}

function readLobs(r: Reader): Flying[] {
  const out: Flying[] = []
  while (r.left > 17) {
    const id = r.u16()
    const flags = r.u8()
    const how = { owner: r.u8(), pos: r.place(), vel: r.place(), age: r.u16() / AGE }
    const kind = LOB_IDS[flags & 15]
    if (kind) out.push({ id, kind, still: (flags & STILL) !== 0, free: (flags & FREE) !== 0, ...how })
  }
  return out
}

function writeClouds(out: Writer, w: World): void {
  for (const c of w.clouds) {
    out.u16(c.id & 0xffff)
    out.place(c.at)
    out.share(c.age / CLOUD_LIFE)
  }
}

function readClouds(r: Reader): Drifting[] {
  const out: Drifting[] = []
  while (r.left > 8) out.push({ id: r.u16(), at: r.place(), age: r.share() * CLOUD_LIFE })
  return out
}

function part(out: Writer, kind: number, fill: () => void): void {
  out.u8(kind)
  out.boxed(1, fill)
}

export function writeTail(out: Writer, w: World, a: Actor | null): void {
  writeStop(out, w, a)
  const pouch = a?.pouch
  if (pouch) part(out, POUCH, () => writePouch(out, pouch, a.blind ?? 0))
  if (w.lobs.length && w.tick % LOBS_EVERY === 0) part(out, LOBS, () => writeLobs(out, w))
  if (w.clouds.length && w.tick % CLOUDS_EVERY === 0) part(out, CLOUDS, () => writeClouds(out, w))
}

function writeStop(out: Writer, w: World, a: Actor | null): void {
  const h = w.halt
  const full = a?.full ?? 0
  const stall = h && a ? personOf(w, a).stall : undefined
  if (!h && !full) return
  part(out, STOP, () => {
    out.u8(full | (h ? RUNS : 0) | (stall ? MINE : 0))
    if (h) {
      out.u8(h.by)
      writeStall(out, [h.begin - w.tick, h.end - w.tick])
    }
    if (stall) writeStall(out, stall)
  })
}

export function readTail(r: Reader, tick: number): Tail {
  const tail: Tail = { full: 0, blind: 0, lobs: [], clouds: [] }
  while (r.left > 1) {
    const kind = r.u8()
    const size = r.u8()
    if (size > r.left) break
    const box = r.box(size)
    if (kind === STOP) readStop(box, tick, tail)
    if (kind === POUCH) readPouch(box, tail)
    if (kind === LOBS) tail.lobs = readLobs(box)
    if (kind === CLOUDS) tail.clouds = readClouds(box)
  }
  return tail
}

function readStop(r: Reader, tick: number, tail: Tail): void {
  const flags = r.u8()
  tail.full = Math.min(2, flags & 15)
  if (flags & RUNS) tail.halt = { by: r.u8(), begin: tick + r.i16(), end: tick + r.i16() }
  if (flags & MINE) tail.stall = [r.i16(), r.i16()]
}
