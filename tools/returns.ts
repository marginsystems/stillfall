import { createArena, enter, stepArena } from '../src/sim/arena.ts'
import type { Order } from '../src/sim/arena.ts'
import { personOf } from '../src/sim/person.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import type { Pilot } from '../src/sim/pilot.ts'
import type { Actor, World } from '../src/sim/types.ts'
import { STEP } from '../src/sim/world.ts'
import { loadGround } from './net-rig.ts'

interface Life {
  at: string
  human: boolean
  lasted: number
}

const SOON = [3, 5, 8]
const LATE = 7
const RARE = 15

const minutes = Number(process.argv[2] ?? 60)
const seed = Number(process.argv[3] ?? 1)
const crowd = Number(process.argv[4] ?? 5)

const w = createArena(loadGround(), seed * 97 + 3)
const flyers = new Map<Actor, Pilot>()
for (let i = 0; i < crowd; i++) flyers.set(enter(w, `Guest ${i}`, seed * 31 + i), createPilot(seed * 1000 + i))

function orders(a: Actor): Order[] {
  const flyer = flyers.get(a)
  if (!flyer) return []
  const others = w.actors.filter((o) => o !== a)
  const own: World = { ...w, ...personOf(w, a), player: a, actors: others, events: [] }
  const c = a.alive ? pilot(own, flyer, STEP) : { ...flyer.c, fire: false, jump: a.deadFor > 1.6 && w.tick % 9 === 0 }
  return [{ ...c, view: w.tick - LATE }]
}

const begun = new Map<Actor, { at: string; tick: number }>()
const lives: Life[] = []
for (let i = 0; i < (minutes * 60) / STEP; i++)
  for (const e of stepArena(w, orders)) {
    if (e.type !== 'spawn' && e.type !== 'death') continue
    const a = w.actors.find((o) => o.id === e.id)
    if (!a) continue
    const from = begun.get(a)
    if (e.type === 'death' && from) lives.push({ at: from.at, human: a.human, lasted: (w.tick - from.tick) * STEP })
    begun.delete(a)
    if (e.type === 'death') continue
    begun.set(a, { at: a.pos.map((v) => v.toFixed(0)).join(' '), tick: w.tick })
    const flyer = flyers.get(a)
    if (flyer) Object.assign(flyer.c, { yaw: a.yaw, pitch: 0 })
  }

const share = (list: readonly Life[], soon: number): string =>
  `${((list.filter((l) => l.lasted < soon).length / Math.max(1, list.length)) * 100).toFixed(1)} %`
const shares = (list: readonly Life[]): string => SOON.map((s) => `${s} s ${share(list, s)}`).join(', ')

const mine = lives.filter((l) => l.human)
const bots = lives.filter((l) => !l.human)
console.log(`${minutes} min, seed ${seed}, ${crowd} people. Fell again within`)
console.log(`people, ${mine.length} falls: ${shares(mine)}`)
console.log(`bots, ${bots.length} falls: ${shares(bots)}`)
const places = new Map<string, Life[]>()
for (const l of mine) places.set(l.at, [...(places.get(l.at) ?? []), l])
const sorted = [...places].filter(([, list]) => list.length >= RARE).sort((a, b) => b[1].length - a[1].length)
for (const [at, list] of sorted)
  console.log(`${at.padStart(12)} used ${String(list.length).padStart(4)}: ${shares(list)}`)
