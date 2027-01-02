import { sees, stepBot } from './bots.ts'
import { bodyRate } from './bubble.ts'
import { cast, clear } from './collide.ts'
import type { Field } from './collide.ts'
import { stepBullets, stepHazards } from './combat.ts'
import { PLAIN } from './fittings.ts'
import type { Kit } from './fittings.ts'
import { callHalt, earn, haltedBody, haltedTown, keepHalt, passed } from './fullstop.ts'
import { stepThrown } from './gadgets.ts'
import { handling, stepLobs } from './grenades.ts'
import type { Spawn, Vec3 } from './level.ts'
import { FARTHEST, forget, remember } from './past.ts'
import { createPerson, dress, personOf } from './person.ts'
import { setSlow, stepHold, stepPlayer } from './player.ts'
import { rand } from './random.ts'
import type { Actor, Controls, Rules, SimEvent, World } from './types.ts'
import { clamp, copy, dist, heading, sub, up, yawOf } from './vec.ts'
import { actor, createWorld, groundState, place, STEP } from './world.ts'
import type { Ground } from './world.ts'
import { spawnWolves, stepWolves } from './wolves.ts'

export const PLACES = 12
export const CROWD = 10
export const BOARD = 8
export const REDEPLOY = 3
export const PATIENCE = 6.5
const BOT_BACK = 4
const CALM = 3
const STARVED = 15
const MARKSMEN = 2
const NEAREST = 18
const WAYS = 24
const OPEN = 8
const ENOUGH = 16

export const ARENA: Rules = {
  allies: 0,
  foes: 0,
  goal: 25,
  length: 240,
  bossAt: 999,
  cinema: false,
  cinemaGap: 999,
  god: false,
  free: true,
  crowd: CROWD,
}

const BOTS = [
  'Kessler',
  'Marsh',
  'Dorn',
  'Sable',
  'Rook',
  'Voss',
  'Crane',
  'Hale',
  'Stroud',
  'Ferro',
  'Quill',
  'Ashe',
  'Varga',
  'Osei',
  'Moreau',
  'Ilic',
]

export interface Order extends Controls {
  view: number
}

export interface Arena extends World {
  first: Ground
  round: number
  cursor: number
  lent: boolean
}

export function createArena(ground: Ground, seed: number, rules: Partial<Rules> = {}): Arena {
  const w: Arena = {
    ...createWorld(ground, seed, { ...ARENA, ...rules }),
    first: ground,
    round: 1,
    cursor: 0,
    lent: false,
  }
  w.actors = []
  w.player.life = 1
  crowd(w)
  return w
}

function seat(w: Arena): number {
  do w.cursor = (w.cursor % 250) + 1
  while (w.actors.some((a) => a.id === w.cursor))
  return w.cursor
}

const isAway = (w: World, a: Actor): boolean => a.human && !!personOf(w, a).away
export const people = (w: World): Actor[] => w.actors.filter((a) => a.human)
export const ranking = (w: World): Actor[] =>
  [...w.actors].sort(
    (a, b) => b.kills - a.kills || a.deaths - b.deaths || Number(b.human) - Number(a.human) || a.side - b.side,
  )
export function outcome(w: World): 'won' | 'draw' | 'lost' {
  const [first, second] = ranking(w)
  if (second?.kills === first.kills && second.deaths === first.deaths) return 'draw'
  return first === w.player ? 'won' : 'lost'
}
const fighting = (w: World): Actor[] => w.actors.filter((a) => !isAway(w, a))
export const waits = (w: World): boolean => fighting(w).length < 2

function openView(f: Field, at: Vec3, toward: number): number | null {
  const sight = (yaw: number): number => cast(f, up(at, 1.6), heading(yaw), ENOUGH)?.t ?? ENOUGH
  let best: number | null = null
  let top = -Infinity
  for (let i = 0; i < WAYS; i++) {
    const turn = (i / WAYS) * Math.PI * 2
    const yaw = toward + turn
    const open = Math.min(sight(yaw - 0.15), sight(yaw), sight(yaw + 0.15))
    const v = open + Math.cos(turn) * 6
    if (open < OPEN || v <= top) continue
    top = v
    best = Math.atan2(Math.sin(yaw), Math.cos(yaw))
  }
  return best
}

const nooks = new WeakMap<Field, ReadonlySet<Vec3>>()

function nooksOf(f: Field, places: readonly Vec3[]): ReadonlySet<Vec3> {
  const known = nooks.get(f)
  if (known) return known
  const found = new Set(places.filter((at) => openView(f, at, 0) === null))
  nooks.set(f, found)
  return found
}

function quietSpawn(w: World, a: Actor): Spawn {
  const foes = w.actors.filter((o) => o.alive && o !== a)
  const { opening, spawns, spots } = w.level
  const options: Vec3[] = [opening.at, ...spawns.map((s) => s.at)]
  for (const s of spots) if (s.kind === 'roam') options.push(s.at)
  const shut = nooksOf(w.field, options)
  let best: Spawn = { at: options[0], yaw: opening.yaw, team: a.team }
  let top = -Infinity
  for (const at of options) {
    let near: Actor | null = null
    let gap = Infinity
    for (const o of foes) {
      const d = dist(o.pos, at)
      if (d < gap) {
        gap = d
        near = o
      }
    }
    let v = near ? -Math.abs(gap - 34) : 0
    v +=
      rand(w) * 12 - (dist(at, a.pos) < 20 ? 12 : 0) - (gap < NEAREST ? 200 : 0) - (a.human && shut.has(at) ? 500 : 0)
    if (v <= top) continue
    for (const o of foes)
      if (dist(o.pos, at) < 80 && clear(w.field, up(at, 1.6), up(o.pos, 1.6))) v -= o.human ? 40 : 25
    if (v <= top) continue
    top = v
    best = { at, yaw: near ? yawOf(sub(near.pos, at)) : 0, team: a.team }
  }
  if (a.human) best.yaw = openView(w.field, best.at, best.yaw) ?? openView(w.field, best.at, 0) ?? best.yaw
  return best
}

function deploy(w: World, a: Actor): void {
  forget(w, a.id)
  place(w, a, quietSpawn(w, a))
}

export function enter(w: Arena, name: string, seed: number, { outfit, rifle }: Kit = PLAIN): Actor {
  const a = actor({ nextId: seat(w) }, name, 1, 'rifleman', true)
  a.side = a.id
  a.person = createPerson(seed >>> 0)
  dress(a, outfit, rifle)
  w.actors.push(a)
  if (w.over) {
    const { at, yaw } = quietSpawn(w, a)
    Object.assign(a, { pos: copy(at), prev: copy(at), yaw, prevYaw: yaw })
  } else deploy(w, a)
  return a
}

export function leave(w: Arena, a: Actor): void {
  w.actors = w.actors.filter((o) => o !== a)
  forget(w, a.id)
}

export function setAway(w: World, a: Actor, away: boolean): void {
  const me = personOf(w, a)
  me.away = away
  if (away) a.hurtAgo = 0
  else if (!a.alive) a.deadFor = Math.max(a.deadFor, PATIENCE)
}

const unseen = (w: World, a: Actor): boolean => !w.actors.some((o) => o.human && o.alive && sees(w, o, a))

function crowd(w: Arena): void {
  const bots = w.actors.filter((a) => !a.human)
  const extra = fighting(w).length - (w.rules.crowd ?? CROWD)
  if (extra > 0 && bots.length) {
    const out = bots.find((a) => a.alive && unseen(w, a))
    if (out) leave(w, out)
  }
  for (let i = extra; i < 0; i++) {
    const taken = new Set(w.actors.map((a) => a.name))
    const sharp = w.actors.filter((a) => a.kind === 'marksman').length < MARKSMEN
    const name = BOTS.map((n) => `Bot ${n}`).find((n) => !taken.has(n)) ?? 'Bot'
    const a = actor({ nextId: seat(w) }, name, 1, sharp ? 'marksman' : 'rifleman', false)
    a.side = a.id
    w.actors.push(a)
    deploy(w, a)
  }
}

const unarmed = (c: Controls): Controls => ({
  ...c,
  fire: false,
  aim: false,
  reload: false,
  melee: false,
  slow: false,
  stop: false,
  lob: null,
})

export function obey(w: World, a: Actor, c: Controls): void {
  if (!w.over) stepHold(w, a, c, STEP)
  if (a.alive) stepPlayer(w, a, w.over ? unarmed(c) : c, STEP * bodyRate(w, a))
  else a.trigger = c.fire
  const me = personOf(w, a)
  me.stall = passed(me.stall)
}

function serve(w: World, a: Actor, orders: readonly Order[]): void {
  const me = personOf(w, a)
  me.idle = orders.length ? 0 : (me.idle ?? 0) + 1
  if (me.idle > STARVED) setSlow(w, false, a)
  for (const c of orders) {
    me.late = clamp(w.tick - c.view, 0, FARTHEST)
    const { shots } = me.stats
    const waits = !w.over && !a.alive && !me.away && a.deadFor > REDEPLOY
    const pressed = c.jump || (c.fire && !a.trigger)
    obey(w, a, c)
    if (c.stop) callHalt(w, a)
    if (me.stats.shots > shots || a.strike >= 0 || handling(a)) a.shield = 0
    if (waits && pressed) deploy(w, a)
  }
}

function fight(w: World, dt: number): void {
  w.time += dt
  for (const a of w.actors) {
    const own = dt * haltedBody(w, a)
    a.hurtAgo += own
    a.shield -= own
    if (!a.alive) {
      a.deadFor += STEP
      if (!w.over && !isAway(w, a) && a.deadFor > (a.human ? PATIENCE : BOT_BACK)) deploy(w, a)
      continue
    }
    if (!a.human) {
      stepBot(w, a, dt * bodyRate(w, a))
      continue
    }
    if (a.hurtAgo > 4.5) a.health = Math.min(a.maxHealth, a.health + 22 * own)
    if (isAway(w, a) && a.hurtAgo > CALM) {
      setSlow(w, false, a)
      a.alive = false
      a.deadFor = 0
    }
  }
  remember(w)
  stepLobs(w, dt)
  stepBullets(w, dt)
  stepThrown(w, dt)
  stepHazards(w, dt * haltedTown(w))
  stepWolves(w, dt)
}

function lend(w: Arena): void {
  if (w.lent || !people(w).some((a) => a.alive)) return
  const bot = w.actors.find((a) => !a.human && a.full && a.brain.target >= 0)
  if (bot) w.lent = callHalt(w, bot)
}

function nextRound(w: Arena): void {
  w.round++
  w.over = false
  w.overFor = w.clock = 0
  w.score = [0, 0]
  w.feed = []
  w.bullets = []
  w.thrown = []
  w.lobs = []
  w.clouds = []
  w.halt = undefined
  w.lent = false
  w.past?.clear()
  Object.assign(w, groundState(w.round % 2 === 0 && w.first.alternate ? w.first.alternate : w.first))
  w.wolves = spawnWolves(w)
  for (const a of w.actors) {
    a.kills = a.deaths = a.streak = a.full = 0
    a.alive = false
    if (a.person) Object.assign(a.person, { ...createPerson(a.person.seed), away: a.person.away })
  }
  for (const a of fighting(w)) deploy(w, a)
}

export function stepArena(w: Arena, orders: (a: Actor) => readonly Order[]): SimEvent[] {
  w.tick++
  w.real += STEP
  for (const a of w.actors) {
    a.prev = copy(a.pos)
    a.prevYaw = a.yaw
  }
  keepHalt(w)
  for (const a of people(w)) serve(w, a, orders(a))
  if (!w.over) crowd(w)
  fight(w, STEP)
  earn(w)
  lend(w)
  if (w.over) {
    w.overFor += STEP
    if (w.overFor >= BOARD) nextRound(w)
  } else {
    if (!waits(w)) w.clock += STEP * haltedTown(w)
    if (w.clock >= w.rules.length || w.actors.some((a) => a.kills >= w.rules.goal)) {
      w.over = true
      w.overFor = 0
      for (const a of people(w)) setSlow(w, false, a)
      w.events.push({ type: 'over', won: false })
    }
  }
  const out = w.events
  w.events = []
  return out
}
