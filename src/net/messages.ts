import { FIRST_LOOK, lookOf } from '../sim/cast.ts'
import type { LookId } from '../sim/cast.ts'
import { FITTINGS, fittingsFor, MOUNTS, rifleOf } from '../sim/fittings.ts'
import type { Fit, Kit, Outfit } from '../sim/fittings.ts'

export const PROTOCOL = 3
const WORLD = 'stillfall'

export interface Entry {
  id: number
  name: string
  human: boolean
  away: boolean
  kills: number
  deaths: number
  points: number
  level: number
  look: LookId | null
  ping?: number
}

export interface Ranked {
  place: number
  name: string
  points: number
  kills: number
  deaths: number
}

export const FILLS = ['bots', 'anyone', 'nobody'] as const
export type Fill = (typeof FILLS)[number]

export interface Friends {
  code: string
  gone: boolean
  of: string
  own: boolean
  here: string[]
  coming: string[]
  full: boolean
  fill: Fill
}

export interface Ranking {
  list: Ranked[]
  mine: Ranked | null
  of: number
}

export type Told =
  | { t: 'welcome'; people: number; friends: boolean }
  | { t: 'refused'; code: string }
  | { t: 'people'; people: number }
  | { t: 'who'; list: Entry[] }
  | { t: 'pong'; at: number }
  | { t: 'rest' }
  | { t: 'place' }
  | { t: 'me'; points: number; guest: boolean }
  | { t: 'progress'; points: number }
  | ({ t: 'wear' } & Kit)
  | ({ t: 'friends' } & Friends)
  | ({ t: 'ranking' } & Ranking)

type Row = [
  id: number,
  name: string,
  flags: number,
  kills: number,
  deaths: number,
  points: number,
  level: number,
  look?: LookId | null,
  ping?: number,
]
type RankedRow = [name: string, points: number, kills: number, deaths: number, place: number]
type Fields = Partial<Record<string, unknown>>

const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const pointsOf = (v: unknown): number => Math.max(0, count(v))
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const textOf = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 32) : '')
const there = <T>(v: T | null): v is T => v !== null
const FITTED = [...new Set(Object.values(FITTINGS).flatMap(({ fits }) => fits))]

const LETTERS = '23456789abcdefghijkmnpqrstuvwxyz'
const CODE_LENGTH = 8
const CODE = new RegExp(`^[${LETTERS}]{${CODE_LENGTH}}$`)

export const isCode = (v: unknown): v is string => typeof v === 'string' && CODE.test(v)
const fillOf = (v: unknown): Fill => FILLS.find((fill) => fill === v) ?? 'bots'

export function createCode(random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>): string {
  return Array.from(random(new Uint8Array(CODE_LENGTH)), (byte) => LETTERS[byte % LETTERS.length]).join('')
}

export const hello = (ticket: string): string =>
  JSON.stringify({ t: 'hello', v: 1, ticket, world: WORLD, profile: { protocol: PROTOCOL } })

export function readOutfit(v: unknown): Outfit {
  const outfit: Outfit = {}
  if (!isFields(v)) return outfit
  for (const arm of FITTED) {
    const wanted = v[arm]
    if (!isFields(wanted)) continue
    const fit: Fit = {}
    for (const mount of MOUNTS) {
      const id = fittingsFor(arm, mount).find((known) => known === wanted[mount])
      if (id) fit[mount] = id
    }
    if (Object.keys(fit).length) outfit[arm] = fit
  }
  return outfit
}

export const readKit = ({ outfit, rifle }: { outfit?: unknown; rifle?: unknown }): Kit => ({
  outfit: readOutfit(outfit),
  rifle: rifleOf(rifle),
})

export function rowOf(e: Entry): Row {
  const row: Row = [e.id, e.name, Number(e.human) | (Number(e.away) << 1), e.kills, e.deaths, e.points, e.level]
  if (e.look && e.look !== FIRST_LOOK) row[7] = e.look
  if (e.ping) {
    row[7] ??= null
    row[8] = e.ping
  }
  return row
}

export const rankedRow = (e: Ranked): RankedRow => [e.name, e.points, e.kills, e.deaths, e.place]

function rankedOf(row: unknown): Ranked | null {
  const [name, points, kills, deaths, place] = listOf(row)
  if (typeof name !== 'string') return null
  return {
    place: count(place),
    name: name.slice(0, 32),
    points: count(points),
    kills: count(kills),
    deaths: count(deaths),
  }
}

function entryOf(row: unknown): Entry | null {
  if (!Array.isArray(row)) return null
  const [id, name, flags, kills, deaths, points, level, look, ping] = row as unknown[]
  if (typeof id !== 'number' || typeof name !== 'string') return null
  const bits = count(flags)
  const human = (bits & 1) !== 0
  return {
    id,
    name: name.slice(0, 32),
    human,
    away: (bits & 2) !== 0,
    kills: count(kills),
    deaths: count(deaths),
    points: count(points),
    level: count(level),
    look: lookOf(look) ?? (human ? FIRST_LOOK : null),
    ping: count(ping),
  }
}

export function readText(text: string): Told | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isFields(raw)) return null
  switch (raw.t) {
    case 'welcome':
      return { t: 'welcome', people: count(raw.people), friends: raw.friends === true }
    case 'people':
      return { t: 'people', people: count(raw.people) }
    case 'refused':
      return { t: 'refused', code: typeof raw.code === 'string' ? raw.code : '' }
    case 'pong':
      return { t: 'pong', at: count(raw.at) }
    case 'rest':
      return { t: 'rest' }
    case 'place':
      return { t: 'place' }
    case 'me':
      return { t: 'me', points: pointsOf(raw.points), guest: raw.guest === true }
    case 'progress':
      return { t: 'progress', points: pointsOf(raw.points) }
    case 'wear':
      return { t: 'wear', ...readKit(raw) }
    case 'who':
      return { t: 'who', list: listOf(raw.list).map(entryOf).filter(there) }
    case 'friends':
      return {
        t: 'friends',
        code: textOf(raw.code),
        gone: raw.gone === true,
        of: textOf(raw.of),
        own: raw.own === true,
        here: listOf(raw.here).map(textOf).filter(Boolean),
        coming: listOf(raw.coming).map(textOf).filter(Boolean),
        full: raw.full === true,
        fill: fillOf(raw.fill),
      }
    case 'ranking':
      return {
        t: 'ranking',
        list: listOf(raw.list).map(rankedOf).filter(there),
        mine: rankedOf(raw.mine),
        of: count(raw.of),
      }
    default:
      return null
  }
}
