import type { Arena } from '../sim/arena.ts'
import { gunOf } from '../sim/body.ts'
import { nextTool } from '../sim/gadgets.ts'
import type { ArmId, Blow } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { BLOWS } from '../sim/melee.ts'
import { personOf } from '../sim/person.ts'
import { upright } from '../sim/slide.ts'
import type { Actor, Gun, Halt, Sliding, WolfPose } from '../sim/types.ts'
import { ARMS, BLOW_IDS, readNews, writeNews } from './news.ts'
import type { Fresh } from './news.ts'
import { BODY, MIND, SLID } from './own.ts'
import type { Body, Mind, Own } from './own.ts'
import { createReader, createWriter, openPitch, openYaw, packPitch, packYaw } from './wire.ts'
import type { Reader, Writer } from './wire.ts'
import { readTail, writeTail } from './tail.ts'
import type { Tail } from './tail.ts'

const SNAPSHOT = 2
export const EVERY = 2
const PACE = 12
const CLOCK = 100
const LATER = 2
const STROKE = 31

export interface Fighter {
  id: number
  life: number
  alive: boolean
  human: boolean
  away: boolean
  sharp: boolean
  grounded: boolean
  sprint: boolean
  shield: boolean
  pos: Vec3
  vel: Vec3
  yaw: number
  pitch: number
  crouch: number
  low: number
  aim: number
  slow: number
  reload: number
  weapon: ArmId
  strike: number
  blow: Blow
}

export interface Scene {
  tick: number
  round: number
  blackbriar: boolean
  over: boolean
  since: number
  panes: boolean[]
  hazards: boolean[]
  fighters: Fighter[]
  wolves?: WolfPose[]
  news: Fresh[]
  halt?: Halt | undefined
}

export interface Self extends Own {
  full: number
  ack: number
  id: number
  life: number
  alive: boolean
  away: boolean
  yaw: number
  health: number
  shield: number
  deadFor: number
  points: number
  streak: number
  kills: number
  deaths: number
  news: Fresh[]
}

interface Snapshot {
  self: Self | null
  scene: Scene
}

const bit = (on: boolean, i: number): number => (on ? 1 << i : 0)
const has = (flags: number, i: number): boolean => (flags & (1 << i)) !== 0
const nib = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 15)

function writeMask(out: Writer, list: readonly boolean[]): void {
  out.u8(list.length)
  for (let i = 0; i < list.length; i += 8) {
    let byte = 0
    for (let k = 0; k < 8; k++) if (list[i + k]) byte |= 1 << k
    out.u8(byte)
  }
}

function readMask(r: Reader): boolean[] {
  const n = r.u8()
  const out: boolean[] = []
  for (let i = 0; i < n; i += 8) {
    const byte = r.u8()
    for (let k = 0; k < 8 && i + k < n; k++) out.push(has(byte, k))
  }
  return out
}

function writeFighter(out: Writer, w: Arena, a: Actor): void {
  const me = a.human ? personOf(w, a) : null
  out.u8(a.id)
  out.u8(a.life & 255)
  out.u8(
    bit(a.alive, 0) |
      bit(a.human, 1) |
      bit(!!me?.away, 2) |
      bit(a.kind === 'marksman', 3) |
      bit(a.grounded, 4) |
      bit(a.sprint > 0.5, 5) |
      bit(a.shield > 0, 6),
  )
  if (!a.alive) return
  out.place(a.pos)
  out.i8(Math.round(a.vel[0] * PACE))
  out.i8(Math.round(a.vel[2] * PACE))
  out.u16(packYaw(a.yaw))
  out.i16(packPitch(a.pitch))
  out.u8(nib(a.crouch) | (nib(a.aim) << 4))
  out.u8(ARMS.indexOf(gunOf(a).id) | (nib(me?.slow ?? 0) << 4))
  out.u8(a.reload < 0 ? 0 : 1 + Math.round(a.reload * 254))
  out.u8(strokeOf(a))
  out.share(a.low)
}

function strokeOf(a: Actor): number {
  if (a.strike < 0) return 0
  const share = Math.min(1, a.strike / BLOWS[a.blow].time)
  return ((BLOW_IDS.indexOf(a.blow) + 1) << 5) | Math.round(share * STROKE)
}

function readStroke(f: Fighter, r: Reader): void {
  const byte = r.left > 0 ? r.u8() : 0
  const blow: Blow | undefined = BLOW_IDS[(byte >> 5) - 1]
  if (!blow) return
  f.blow = blow
  f.strike = ((byte & STROKE) / STROKE) * BLOWS[blow].time
}

const still = (): Omit<
  Fighter,
  'id' | 'life' | 'alive' | 'human' | 'away' | 'sharp' | 'grounded' | 'sprint' | 'shield'
> => ({
  pos: [0, 0, 0],
  vel: [0, 0, 0],
  yaw: 0,
  pitch: 0,
  crouch: 0,
  low: 0,
  aim: 0,
  slow: 0,
  reload: -1,
  weapon: 'carbine',
  strike: -1,
  blow: 'slash',
})

function readFighter(r: Reader): Fighter {
  const id = r.u8()
  const life = r.u8()
  const flags = r.u8()
  const f: Fighter = {
    id,
    life,
    alive: has(flags, 0),
    human: has(flags, 1),
    away: has(flags, 2),
    sharp: has(flags, 3),
    grounded: has(flags, 4),
    sprint: has(flags, 5),
    shield: has(flags, 6),
    ...still(),
  }
  if (!f.alive) return f
  f.pos = r.place()
  f.vel = [r.i8() / PACE, 0, r.i8() / PACE]
  f.yaw = openYaw(r.u16())
  f.pitch = openPitch(r.i16())
  const pose = r.u8()
  f.crouch = (pose & 15) / 15
  f.aim = (pose >> 4) / 15
  const held = r.u8()
  f.weapon = ARMS[held & 15] ?? 'carbine'
  f.slow = (held >> 4) / 15
  const reload = r.u8()
  f.reload = reload ? (reload - 1) / 254 : -1
  return f
}

export function writeScene(w: Arena, news: readonly Fresh[]): Uint8Array<ArrayBuffer> {
  const out = createWriter(512)
  out.u32(w.tick)
  out.u8(w.round & 255)
  out.u8(bit(w.over, 0) | bit(!!w.level.blackbriar, 1))
  out.u16(Math.min(65535, Math.round((w.over ? w.overFor : w.clock) * CLOCK)))
  writeMask(
    out,
    w.panes.map((p) => p === 0),
  )
  writeMask(
    out,
    w.hazards.map((h) => h.health > 0),
  )
  out.u8(w.actors.length)
  out.u8(LATER)
  for (const a of w.actors) writeFighter(out, w, a)
  writeNews(out, w.tick, news)
  return out.done()
}

function readScene(r: Reader): Scene {
  const tick = r.u32()
  const round = r.u8()
  const flags = r.u8()
  const over = has(flags, 0)
  const blackbriar = has(flags, 1)
  const since = r.u16() / CLOCK
  const panes = readMask(r)
  const hazards = readMask(r)
  const count = r.u8()
  const later = r.u8()
  const fighters = Array.from({ length: count }, () => {
    const f = readFighter(r)
    if (!f.alive) return f
    const more = r.box(later)
    readStroke(f, more)
    f.low = more.left > 0 ? more.share() : 0
    return f
  })
  return { tick, round, blackbriar, over, since, panes, hazards, fighters, news: readNews(r, tick) }
}

function writeSelf(out: Writer, w: Arena, a: Actor, ack: number, news: readonly Fresh[]): void {
  const me = personOf(w, a)
  out.u32(ack)
  out.u8(a.id)
  out.u8(a.life & 255)
  out.u8(bit(a.alive, 0) | bit(!!me.away, 1) | bit(a.grounded, 2) | bit(me.slowing, 3) | bit(a.trigger, 4))
  out.f32(a.yaw)
  for (const v of a.pos) out.f32(v)
  for (const v of a.vel) out.f32(v)
  for (const k of BODY) out.f32(a[k])
  for (const k of MIND) out.f32(me[k])
  out.u8(a.slot)
  out.u8(a.guns.length)
  for (const g of a.guns) {
    out.u8(ARMS.indexOf(g.id))
    out.u8(g.ammo)
    out.u16(g.reserve)
  }
  out.u8(Math.ceil(a.health))
  out.f32(a.shield)
  out.f32(a.deadFor)
  out.u32(me.seed)
  out.u8(nextTool(me))
  out.u32(me.points)
  for (const n of [a.streak, a.kills, a.deaths]) out.u8(Math.min(255, n))
  writeNews(out, w.tick, news)
  out.f32(a.strike)
  out.u8(BLOW_IDS.indexOf(a.blow))
  out.u8(a.queued ? BLOW_IDS.indexOf(a.queued) + 1 : 0)
  for (const k of SLID) out.f32(a[k])
  out.u8(Number(a.ducked))
}

function readSlid(r: Reader): Sliding {
  if (r.left < 13) return upright()
  return { slide: r.f32(), low: r.f32(), tired: r.f32(), ducked: r.u8() === 1 }
}

function readBlade(r: Reader): Pick<Own, 'strike' | 'blow' | 'queued'> {
  if (r.left < 6) return { strike: -1, blow: 'slash', queued: null }
  const strike = r.f32()
  const blow = BLOW_IDS[r.u8()] ?? 'slash'
  return { strike, blow, queued: BLOW_IDS[r.u8() - 1] ?? null }
}

function readSelf(r: Reader): (tick: number, tail: Tail) => Self {
  const ack = r.u32()
  const id = r.u8()
  const life = r.u8()
  const flags = r.u8()
  const yaw = r.f32()
  const pos: Vec3 = [r.f32(), r.f32(), r.f32()]
  const vel: Vec3 = [r.f32(), r.f32(), r.f32()]
  const body = Object.fromEntries(BODY.map((k) => [k, r.f32()])) as Body
  const mind = Object.fromEntries(MIND.map((k) => [k, r.f32()])) as Mind
  const slot = r.u8()
  const guns: Gun[] = []
  for (let left = r.u8(); left > 0; left--) {
    const id: ArmId | undefined = ARMS[r.u8() & 15]
    const [ammo, reserve] = [r.u8(), r.u16()]
    if (id) guns.push({ id, ammo, reserve })
  }
  if (has(flags, 0) ? slot >= guns.length : slot >= Math.max(1, guns.length))
    throw RangeError('The message names a slot outside its weapons')
  const health = r.u8()
  const shield = r.f32()
  const deadFor = r.f32()
  const seed = r.u32()
  const tosses = r.u8()
  const points = r.u32()
  const [streak, kills, deaths] = [r.u8(), r.u8(), r.u8()]
  const fresh = readNews(r, 0)
  const blade = readBlade(r)
  const slid = readSlid(r)
  return (tick, { full, stall }) => ({
    full,
    stall,
    ack,
    id,
    life,
    alive: has(flags, 0),
    away: has(flags, 1),
    grounded: has(flags, 2),
    slowing: has(flags, 3),
    trigger: has(flags, 4),
    yaw,
    pos,
    vel,
    ...body,
    ...mind,
    slot,
    guns,
    health,
    shield,
    deadFor,
    seed,
    tosses,
    ...blade,
    ...slid,
    points,
    streak,
    kills,
    deaths,
    news: fresh.map((n) => ({ tick: tick + n.tick, event: n.event })),
  })
}

export function writeSnapshot(
  w: Arena,
  scene: Uint8Array,
  a: Actor | null,
  ack: number,
  own: readonly Fresh[],
): Uint8Array<ArrayBuffer> {
  const out = createWriter(256 + scene.length)
  out.u8(SNAPSHOT)
  out.u8(a ? 1 : 0)
  if (a) out.boxed(2, () => writeSelf(out, w, a, ack, own))
  out.bytes(scene)
  writeTail(out, w, a)
  return out.done()
}

export function readSnapshot(bytes: Uint8Array): Snapshot | null {
  if (bytes[0] !== SNAPSHOT) return null
  try {
    const r = createReader(bytes)
    r.u8()
    const self = r.u8() ? readSelf(r.box(r.u16())) : null
    const scene = readScene(r)
    const tail = readTail(r, scene.tick)
    scene.halt = tail.halt
    if (tail.wolves && scene.blackbriar) scene.wolves = tail.wolves
    return { self: self ? self(scene.tick, tail) : null, scene }
  } catch {
    return null
  }
}
