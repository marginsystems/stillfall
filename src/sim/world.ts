import { eyeOf } from './body.ts'
import { createBrain, stepBot } from './bots.ts'
import { clear, createField } from './collide.ts'
import type { Field } from './collide.ts'
import { stepBullets, stepHazards } from './combat.ts'
import { stepThrown } from './gadgets.ts'
import { fill, stepLobs } from './grenades.ts'
import { ISSUED } from './kinds.ts'
import type { ArmId, SoldierKind } from './kinds.ts'
import type { Level, Spawn, Team, Vec3 } from './level.ts'
import { createNav, locate, pointOf, reachable } from './nav.ts'
import type { Nav } from './nav.ts'
import { armsOf, createPerson } from './person.ts'
import { SLOW_SELF, stepPlayer, stepTime } from './player.ts'
import { between, rand } from './random.ts'
import { upright } from './slide.ts'
import type { Actor, Controls, Gun, Rules, SimEvent, World } from './types.ts'
import { add, copy, dist, mix, rightOf, sub, up, yawOf } from './vec.ts'
import { specOf } from './weapons.ts'
import { spawnWolves, stepWolves } from './wolves.ts'

export const STEP = 1 / 60
export const RESPAWN = 4

export const RULES: Rules = {
  allies: 4,
  foes: 7,
  goal: 40,
  length: 600,
  bossAt: 12,
  cinema: true,
  cinemaGap: 22,
  god: false,
}

const BULK = [-0.8, 0, 0.8].flatMap((aside) => [0.3, 1.3, 2.3].map((high) => [aside, high]))

const NAMES: [string[], string[]] = [
  ['Varga', 'Osei', 'Lindqvist', 'Moreau', 'Tanaka', 'Haddad', 'Brandt', 'Ilic'],
  ['Kessler', 'Marsh', 'Dorn', 'Sable', 'Rook', 'Voss', 'Crane', 'Hale', 'Stroud', 'Ferro', 'Quill', 'Ashe'],
]

export const lastMinute = (w: World): boolean => !w.over && w.rules.length > 60 && w.rules.length - w.clock <= 60

export interface Ground {
  level: Level
  field: Field
  nav: Nav
  alternate?: Ground
}

export function groundState({
  level,
  field,
  nav,
}: Ground): Pick<World, 'level' | 'field' | 'nav' | 'panes' | 'hazards'> {
  return {
    level,
    field,
    nav,
    panes: level.panes.map(() => 0),
    hazards: level.hazards.map(() => ({ health: 40, fuse: -1, by: -1, back: 0 })),
  }
}

export function prepare(level: Level): Ground {
  const field = createField(level)
  const nav = createNav(field)
  const snap = (p: Vec3): Vec3 => {
    const n = locate(nav, p, 12)
    return n < 0 ? p : pointOf(nav, n)
  }
  const fixed: Level = {
    ...level,
    spots: level.spots.filter((s) => reachable(nav, s.at)).map((s) => ({ ...s, at: snap(s.at) })),
    spawns: level.spawns.map((s) => ({ ...s, at: snap(s.at) })),
    boss: { ...level.boss, at: snap(level.boss.at) },
  }
  field.level = fixed
  return { level: fixed, field, nav }
}

const gun = (a: Actor, id: ArmId): Gun => ({
  id,
  ammo: specOf(a, id).mag,
  reserve: a.human ? specOf(a, id).reserve : 9999,
})

export function actor(w: { nextId: number }, name: string, team: Team, kind: SoldierKind, human: boolean): Actor {
  const health = kind === 'warden' ? 1600 : 100
  return {
    id: w.nextId++,
    name,
    team,
    side: team,
    kind,
    human,
    pos: [0, 0, 0],
    prev: [0, 0, 0],
    vel: [0, 0, 0],
    yaw: 0,
    pitch: 0,
    prevYaw: 0,
    health,
    maxHealth: health,
    alive: false,
    deadFor: 0,
    grounded: true,
    crouch: 0,
    aim: 0,
    sprint: 0,
    guns: [],
    slot: 0,
    cool: 0,
    reload: -1,
    cycle: -1,
    draw: 1,
    strike: -1,
    blow: 'quick',
    queued: null,
    trigger: false,
    bloom: 0,
    recoil: 0,
    stride: 0,
    hurtAgo: 99,
    shield: 0,
    kills: 0,
    deaths: 0,
    streak: 0,
    life: 0,
    brain: createBrain(0.5),
    ...upright(),
  }
}

function spawnFor(w: World, a: Actor): Spawn {
  const list = w.level.spawns.filter((s) => s.team === a.team)
  if (!list.length) return w.level.opening
  let best = list[0]
  let top = -Infinity
  for (const s of list) {
    let v = rand(w) * 15
    for (const o of w.actors) {
      if (!o.alive || o === a) continue
      const d = dist(o.pos, s.at)
      if (o.side === a.side) v -= d < 1.5 ? 50 : 0
      else {
        v -= Math.max(0, 45 - d) * 2
        if (d < 90 && clear(w.field, up(s.at, 1.6), up(o.pos, 1.6))) v -= 40
      }
    }
    if (v > top) {
      top = v
      best = s
    }
  }
  return best
}

export function place(w: World, a: Actor, s: Spawn): void {
  a.pos = copy(s.at)
  a.prev = copy(s.at)
  a.vel = [0, 0, 0]
  a.yaw = a.prevYaw = s.yaw
  a.pitch = 0
  a.health = a.maxHealth
  a.alive = true
  a.grounded = true
  a.crouch = a.aim = a.sprint = a.recoil = a.bloom = 0
  a.reload = a.cycle = a.strike = -1
  Object.assign(a, upright())
  a.queued = null
  a.cool = 0.3
  a.draw = 0
  a.hurtAgo = 99
  a.life++
  a.shield = a.human ? 2.5 : 1
  a.blind = 0
  a.pouch = fill()
  if (a.human) {
    a.guns = armsOf(a).map((id) => gun(a, id))
  } else {
    a.guns = [gun(a, ISSUED[a.kind])]
    a.slot = 0
    a.brain = createBrain(between(w, 0.3, 0.8))
    a.brain.anchor = copy(s.at)
    a.brain.stay = rand(w)
    a.brain.think = rand(w) * 0.3
  }
  w.events.push({ type: 'spawn', id: a.id })
}

export function createWorld(ground: Ground, seed: number, rules: Partial<Rules> = {}): World {
  const ids = { nextId: 1 }
  const player = actor(ids, 'You', 0, 'rifleman', true)
  const w: World = {
    ...createPerson(seed),
    tick: 0,
    time: 0,
    real: 0,
    ...groundState(ground),
    rules: { ...RULES, ...rules },
    actors: [player],
    wolves: rules.mirror ? [] : spawnWolves(ground),
    player,
    bullets: [],
    thrown: [],
    lobs: [],
    clouds: [],
    events: [],
    nextId: 100,
    scale: 1,
    cinema: null,
    cinemaAt: -1,
    forceCinema: false,
    score: [0, 0],
    clock: 0,
    boss: 'waiting',
    over: false,
    overFor: 0,
    feed: [],
  }
  ids.nextId = 2
  for (const team of [0, 1] as Team[]) {
    const n = team === 0 ? w.rules.allies : w.rules.foes
    for (let i = 0; i < n; i++) {
      const kind: SoldierKind = i === n - 1 || (team === 1 && i === 3) ? 'marksman' : 'rifleman'
      const a = actor(ids, NAMES[team][i % NAMES[team].length], team, kind, false)
      w.actors.push(a)
      place(w, a, spawnFor(w, a))
    }
  }
  return w
}

export function warm(w: World, seconds: number): void {
  for (let i = 0; i < seconds * 60; i++) advance(w, STEP)
  w.events = []
  w.feed = []
  w.score = [0, 0]
  for (const a of w.actors) a.kills = a.deaths = a.streak = 0
}

function forward(w: World): Spawn {
  const p = w.player
  const foes = w.actors.filter((o) => o.alive && o.side !== p.side)
  if (!foes.length) return spawnFor(w, p)
  const options: Vec3[] = [w.level.opening.at, ...w.level.spots.filter((s) => s.kind === 'roam').map((s) => s.at)]
  let best: Spawn | null = null
  let top = -Infinity
  for (const at of options) {
    let near = foes[0]
    let gap = Infinity
    for (const o of foes) {
      const d = dist(o.pos, at)
      if (d < gap) {
        gap = d
        near = o
      }
    }
    if (gap < 28) continue
    let v = -Math.abs(gap - 40) + rand(w) * 10 - (dist(at, p.pos) < 20 ? 15 : 0)
    if (v <= top) continue
    for (const o of foes) if (dist(o.pos, at) < 80 && clear(w.field, up(at, 1.6), up(o.pos, 1.6))) v -= 25
    if (v > top) {
      top = v
      best = { at, yaw: yawOf(sub(near.pos, at)), team: p.team }
    }
  }
  return best ?? spawnFor(w, p)
}

export function deploy(w: World): void {
  const first = w.player.life === 0
  place(w, w.player, first ? w.level.opening : forward(w))
}

export function inSight(w: World, at: Vec3): boolean {
  const eye = eyeOf(w.player)
  const side = rightOf(yawOf(sub(at, eye)))
  return BULK.some(([aside, high]) => clear(w.field, eye, add(up(at, high), side, aside)))
}

function wayIn(w: World): Spawn {
  const { boss, spawns } = w.level
  const from =
    (at: Vec3) =>
    (m: Spawn, n: Spawn): number =>
      dist(m.at, at) - dist(n.at, at)
  const doors = [boss, ...spawns.filter((s) => s.team === boss.team)].sort(from(boss.at))
  return doors.find((s) => !inSight(w, s.at)) ?? doors.sort(from(w.player.pos))[doors.length - 1]
}

export function callBoss(w: World): Actor {
  const a = actor(w, 'The Warden', 1, 'warden', false)
  w.actors.push(a)
  w.boss = 'here'
  place(w, a, wayIn(w))
  w.events.push({ type: 'boss', id: a.id })
  return a
}

function advance(w: World, dt: number): void {
  w.time += dt
  for (const a of w.actors) {
    a.hurtAgo += dt
    a.shield -= dt
    if (!a.alive) {
      a.deadFor += dt
      if (!a.human && a.kind !== 'warden' && a.deadFor > 6) {
        a.id = w.nextId++
        place(w, a, spawnFor(w, a))
      }
      continue
    }
    if (a.human) {
      if (a.hurtAgo > 4.5) a.health = Math.min(a.maxHealth, a.health + 22 * dt)
    } else stepBot(w, a, dt)
  }
  stepLobs(w, dt)
  stepBullets(w, dt)
  stepThrown(w, dt)
  stepHazards(w, dt)
  stepWolves(w, dt)
}

export function step(w: World, c: Controls): SimEvent[] {
  w.tick++
  w.real += STEP
  for (const a of w.actors) {
    a.prev = copy(a.pos)
    a.prevYaw = a.yaw
  }
  stepTime(w, c, STEP)
  const dt = STEP * w.scale
  const self = w.cinema ? dt : STEP * mix(1, SLOW_SELF, w.slow)
  const p = w.player
  if (!w.over) stepPlayer(w, p, c, self)
  advance(w, dt)
  if (p.life > 0 && !w.over) {
    w.clock += STEP
    if (!p.alive && p.deadFor > RESPAWN) deploy(w)
    const due = w.rules.bossAt < 999 && (w.score[0] >= w.rules.bossAt || w.clock > 200)
    if (due && w.boss === 'waiting' && p.alive && !w.cinema) callBoss(w)
    const done = w.score[0] >= w.rules.goal || w.score[1] >= w.rules.goal || w.clock >= w.rules.length
    if (done && !w.cinema) {
      w.over = true
      w.slowing = false
      w.events.push({ type: 'over', won: w.score[0] >= w.score[1] })
    }
  }
  if (w.over) w.overFor += STEP
  const out = w.events
  w.events = []
  return out
}
