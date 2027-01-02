import type { Level, Vec3 } from './level.ts'

type Bag = Record<string, unknown>
const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v)
const isVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n))

const SHAPES: Record<string, [string[], string[]]> = {
  solids: [['c', 'h'], ['yaw']],
  panes: [['c'], ['w', 'h', 'yaw']],
  hazards: [['at'], ['r', 'h']],
  rooms: [['min', 'max'], []],
  spawns: [['at'], ['yaw', 'team']],
  spots: [['at'], ['yaw']],
  puddles: [[], ['x', 'z', 'rx', 'rz']],
  lamps: [
    ['at', 'color'],
    ['power', 'range'],
  ],
}

function check(v: unknown, name: string, vecs: string[], nums: string[]): void {
  if (!isBag(v)) throw Error(`level: ${name} is not an object`)
  for (const k of vecs) if (!isVec(v[k])) throw Error(`level: ${name}.${k} is not a point`)
  for (const k of nums) if (!Number.isFinite(v[k])) throw Error(`level: ${name}.${k} is not a number`)
}

function isLevel(v: unknown): v is Level {
  check(v, 'root', ['sun'], ['half'])
  if (!isBag(v)) return false
  if (v.blackbriar !== undefined && typeof v.blackbriar !== 'boolean') return false
  if (v.oaks !== undefined && (!Array.isArray(v.oaks) || !v.oaks.every(isVec))) return false
  for (const [key, [vecs, nums]] of Object.entries(SHAPES)) {
    const list = v[key]
    if (!Array.isArray(list)) throw Error(`level: ${key} is missing`)
    list.forEach((item, i) => check(item, `${key}[${i}]`, vecs, nums))
  }
  check(v.opening, 'opening', ['at'], ['yaw'])
  check(v.boss, 'boss', ['at'], ['yaw'])
  return true
}

export function parseLevel(v: unknown): Level {
  if (!isLevel(v)) throw Error('level: unreadable')
  return v
}
