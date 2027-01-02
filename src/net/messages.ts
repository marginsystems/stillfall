export const PROTOCOL = 2
const WORLD = 'stillfall'

export interface Entry {
  id: number
  name: string
  human: boolean
  away: boolean
  kills: number
  deaths: number
  points: number
}

export type Told =
  | { t: 'welcome'; people: number }
  | { t: 'refused'; code: string }
  | { t: 'people'; people: number }
  | { t: 'who'; list: Entry[] }
  | { t: 'pong'; at: number }
  | { t: 'rest' }

type Row = [id: number, name: string, flags: number, kills: number, deaths: number, points: number]
type Fields = Partial<Record<string, unknown>>

const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export const hello = (ticket: string): string =>
  JSON.stringify({ t: 'hello', v: 1, ticket, world: WORLD, profile: { protocol: PROTOCOL } })

export const rowOf = (e: Entry): Row => [
  e.id,
  e.name,
  Number(e.human) | (Number(e.away) << 1),
  e.kills,
  e.deaths,
  e.points,
]

function entryOf(row: unknown): Entry | null {
  if (!Array.isArray(row)) return null
  const [id, name, flags, kills, deaths, points] = row as unknown[]
  if (typeof id !== 'number' || typeof name !== 'string') return null
  const bits = count(flags)
  return {
    id,
    name: name.slice(0, 32),
    human: (bits & 1) !== 0,
    away: (bits & 2) !== 0,
    kills: count(kills),
    deaths: count(deaths),
    points: count(points),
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
    case 'people':
      return { t: raw.t, people: count(raw.people) }
    case 'refused':
      return { t: 'refused', code: typeof raw.code === 'string' ? raw.code : '' }
    case 'pong':
      return { t: 'pong', at: count(raw.at) }
    case 'rest':
      return { t: 'rest' }
    case 'who':
      return {
        t: 'who',
        list: (Array.isArray(raw.list) ? raw.list : []).map(entryOf).filter((e): e is Entry => e !== null),
      }
    default:
      return null
  }
}
