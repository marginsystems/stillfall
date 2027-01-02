import { AWARDS } from '../sim/awards.ts'
import type { AwardId } from '../sim/awards.ts'
import { isBlade, isGadget } from '../sim/kinds.ts'
import type { ArmId, Blow, GadgetId, LobId, Part, WeaponId } from '../sim/kinds.ts'
import type { Surface } from '../sim/level.ts'
import type { Cause, Kill, SimEvent } from '../sim/types.ts'
import type { Reader, Writer } from './wire.ts'

export const ARMS: readonly ArmId[] = ['sniper', 'carbine', 'pistol', 'heavy', 'saw', 'tools', 'knife', 'repeater']
export const BLOW_IDS: readonly Blow[] = ['quick', 'slash', 'return', 'stab', 'hack']
export const LOB_IDS: readonly LobId[] = ['frag', 'flash', 'smoke']
const CAUSES: readonly Cause[] = ['blast', ...ARMS, 'frag']
const PARTS: readonly Part[] = ['head', 'chest', 'gut', 'arm', 'leg', 'pack']
const SURFACES: readonly Surface[] = [
  'concrete',
  'plaster',
  'stone',
  'brick',
  'wood',
  'metal',
  'dirt',
  'sand',
  'cloth',
  'glass',
  'water',
  'flesh',
  'armor',
]
const KINDS = [
  'shot',
  'throw',
  'clank',
  'hit',
  'death',
  'kill',
  'shatter',
  'explode',
  'clash',
  'score',
  'chain',
  'strike',
  'cut',
  'lob',
] as const
type Told = (typeof KINDS)[number]
export type LobNews = Extract<SimEvent, { type: 'lob'; what: 'throw' | 'burst' }>
type News = Extract<SimEvent, { type: Exclude<Told, 'lob'> }> | LobNews

const AWARD_IDS = Object.keys(AWARDS) as AwardId[]
const FORCE = 20
const NOTHING = 15
const MOST_POWER = 2

export interface Fresh {
  tick: number
  event: SimEvent
}

const told = (e: SimEvent): e is News =>
  e.type === 'lob' ? e.what === 'throw' || e.what === 'burst' : (KINDS as readonly string[]).includes(e.type)
export const ownerOf = (e: SimEvent): number | null =>
  e.type === 'score' ? e.id : e.type === 'chain' ? e.kill.by : null
export const isNews = (e: SimEvent): boolean => told(e)

const at = <T>(list: readonly T[], i: number): T => {
  if (i >= list.length) throw RangeError('The message names something unknown')
  return list[i]
}

const gunAt = (i: number): WeaponId => {
  const arm = at(ARMS, i)
  if (isGadget(arm) || isBlade(arm)) throw RangeError('The message shoots with a tool')
  return arm
}

const gadgetAt = (i: number): GadgetId => {
  const arm = at(ARMS, i)
  if (!isGadget(arm)) throw RangeError('The message throws a gun')
  return arm
}

function writeKill(out: Writer, k: Kill): void {
  out.u8(k.by)
  out.u8(k.victim)
  const how = (Number(k.head) << 4) | (Number(k.glass) << 5) | (Number(k.slowed) << 6) | (Number(!!k.behind) << 7)
  out.u8(CAUSES.indexOf(k.cause) | how)
  out.u8(Math.min(255, k.distance))
}

function readKill(r: Reader): Kill {
  const by = r.u8()
  const victim = r.u8()
  const flags = r.u8()
  return {
    by,
    victim,
    byName: '',
    victimName: '',
    byTeam: 1,
    victimTeam: 1,
    cause: CAUSES[flags & 15] ?? 'blast',
    head: (flags & 16) !== 0,
    glass: (flags & 32) !== 0,
    slowed: (flags & 64) !== 0,
    ...((flags & 128) !== 0 && { behind: true }),
    distance: r.u8(),
  }
}

export function writeNews(out: Writer, now: number, news: readonly Fresh[]): void {
  const list = news.slice(0, 255)
  out.u8(list.length)
  for (const { tick, event } of list) {
    const known = told(event) ? event : null
    out.u8((known ? KINDS.indexOf(known.type) : NOTHING) | (Math.min(15, now - tick) << 4))
    out.boxed(1, () => known && writeEvent(out, known))
  }
}

function writeEvent(out: Writer, e: News): void {
  switch (e.type) {
    case 'shot':
      out.u8(e.id)
      out.u8(ARMS.indexOf(e.weapon) | (Number(!!e.quiet) << 4))
      out.u16(e.bullet & 0xffff)
      out.place(e.at)
      out.way(e.dir)
      break
    case 'throw':
      out.u8(e.id)
      out.u8(ARMS.indexOf(e.kind) | (e.variant << 4))
      out.u16(e.thrown & 0xffff)
      out.place(e.at)
      out.place(e.vel ?? e.dir)
      break
    case 'clank':
      out.u16((e.thrown ?? 0) & 0xffff)
      out.u8(ARMS.indexOf(e.kind) | (e.variant << 4) | (Number(!!e.live) << 7))
      out.u8(SURFACES.indexOf(e.surface))
      out.share(e.power)
      out.place(e.at)
      out.way(e.normal)
      out.way(e.dir)
      out.place(e.vel ?? [0, 0, 0])
      break
    case 'hit':
      out.u8(e.id)
      out.u8(Math.max(0, e.by))
      out.u8(PARTS.indexOf(e.part) | (Number(e.killed) << 4) | (Number(!!e.blade) << 5))
      out.u8(Math.min(255, Math.round(e.damage)))
      out.place(e.at)
      out.way(e.dir)
      break
    case 'death':
      out.u8(e.id)
      out.u8(PARTS.indexOf(e.part) | (CAUSES.indexOf(e.cause ?? 'blast') << 4))
      out.u8(Math.min(255, Math.round(e.force * FORCE)))
      out.way(e.dir)
      break
    case 'kill':
      writeKill(out, e.kill)
      break
    case 'shatter':
      out.u8(e.pane)
      out.place(e.at)
      out.way(e.dir)
      break
    case 'explode':
      out.u8(e.hazard)
      out.place(e.at)
      out.share(e.radius / 25.5)
      break
    case 'clash':
      out.place(e.at)
      break
    case 'score':
      out.u8(e.id)
      out.u8(AWARD_IDS.indexOf(e.award))
      out.u16(e.points)
      break
    case 'chain':
      out.u8(Math.min(255, e.count))
      out.u8(Math.min(255, e.streak))
      out.u8(Math.min(15, e.felled) | (Number(e.first) << 4) | (Number(e.bank) << 5))
      writeKill(out, e.kill)
      break
    case 'strike':
      out.u8(e.id)
      out.u8(BLOW_IDS.indexOf(e.blow))
      break
    case 'cut':
      out.u8(e.id)
      out.u8(SURFACES.indexOf(e.surface))
      out.share(e.power / MOST_POWER)
      out.place(e.at)
      out.way(e.normal)
      out.way(e.dir)
      break
    case 'lob': {
      const burst = e.what === 'burst'
      out.u8(LOB_IDS.indexOf(e.kind) | (Number(burst) << 4) | (Number(burst ? e.shot : e.free) << 5))
      out.u16(e.lob & 0xffff)
      out.place(e.at)
      if (burst) break
      out.u8(e.id)
      out.place(e.vel)
      break
    }
  }
}

export function readNews(r: Reader, now: number): Fresh[] {
  const out: Fresh[] = []
  for (let left = r.u8(); left > 0; left--) {
    const head = r.u8()
    const event = readKnown(r.box(r.u8()), head & 15)
    if (event) out.push({ tick: now - (head >> 4), event })
  }
  return out
}

function readKnown(r: Reader, kind: number): News | null {
  try {
    return readEvent(r, at(KINDS, kind))
  } catch {
    return null
  }
}

function readEvent(r: Reader, type: Told): News {
  switch (type) {
    case 'shot': {
      const id = r.u8()
      const how = r.u8()
      const weapon = gunAt(how & 15)
      const quiet = (how & 16) !== 0
      return { type, id, weapon, bullet: r.u16(), at: r.place(), dir: r.way(), ...(quiet && { quiet }) }
    }
    case 'throw': {
      const id = r.u8()
      const what = r.u8()
      const thrown = r.u16()
      const from = r.place()
      const vel = r.place()
      const kind = gadgetAt(what & 15)
      return { type, id, kind, variant: what >> 4, thrown, at: from, dir: vel, vel }
    }
    case 'clank': {
      const thrown = r.u16()
      const what = r.u8()
      const surface = at(SURFACES, r.u8())
      const kind = gadgetAt(what & 15)
      const power = r.share()
      const where = r.place()
      const normal = r.way()
      const flight = { thrown, live: what >= 128, dir: r.way(), vel: r.place() }
      return { type, kind, variant: (what >> 4) & 7, surface, power, at: where, normal, ...flight }
    }
    case 'hit': {
      const id = r.u8()
      const by = r.u8()
      const flags = r.u8()
      const damage = r.u8()
      const part = at(PARTS, flags & 15)
      const how = { killed: (flags & 16) !== 0, ...((flags & 32) !== 0 && { blade: true }) }
      return { type, id, by, part, damage, ...how, at: r.place(), dir: r.way() }
    }
    case 'death': {
      const id = r.u8()
      const what = r.u8()
      const force = r.u8() / FORCE
      const part = at(PARTS, what & 15)
      const cause = CAUSES[what >> 4] ?? 'blast'
      return { type, id, part, cause, force, dir: r.way(), filmed: false, through: false }
    }
    case 'kill':
      return { type, kill: readKill(r) }
    case 'shatter':
      return { type, pane: r.u8(), at: r.place(), dir: r.way() }
    case 'explode':
      return { type, hazard: r.u8(), at: r.place(), radius: r.share() * 25.5 }
    case 'clash':
      return { type, at: r.place() }
    case 'score': {
      const id = r.u8()
      const award = at(AWARD_IDS, r.u8())
      return { type, id, award, points: r.u16(), label: AWARDS[award].title }
    }
    case 'chain': {
      const count = r.u8()
      const streak = r.u8()
      const flags = r.u8()
      const how = { felled: flags & 15, first: (flags & 16) !== 0, bank: (flags & 32) !== 0 }
      return { type, count, streak, boss: false, kill: readKill(r), ...how }
    }
    case 'strike':
      return { type, id: r.u8(), blow: at(BLOW_IDS, r.u8()) }
    case 'cut': {
      const id = r.u8()
      const surface = at(SURFACES, r.u8())
      const power = r.share() * MOST_POWER
      return { type, id, surface, power, at: r.place(), normal: r.way(), dir: r.way() }
    }
    case 'lob': {
      const flags = r.u8()
      const known = { type, kind: at(LOB_IDS, flags & 15), lob: r.u16(), at: r.place() }
      const sign = (flags & 32) !== 0
      if (flags & 16) return { ...known, what: 'burst', shot: sign }
      return { ...known, what: 'throw', free: sign, id: r.u8(), vel: r.place() }
    }
  }
}
