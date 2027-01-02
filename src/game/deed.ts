import { PATIENCE } from '../sim/arena.ts'
import { partAt } from '../sim/body.ts'
import { isBlade, isGadget } from '../sim/kinds.ts'
import type { Part, WeaponId } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import type { Cause, SimEvent, Stance } from '../sim/types.ts'
import { add, clamp, dist, dot, norm, scale, sub } from '../sim/vec.ts'
import { WEAPONS } from '../sim/weapons.ts'
import type { Fresh } from '../net/news.ts'
import type { Fighter } from '../net/scene.ts'
import type { Reel } from '../net/tape.ts'
import type { Moments } from '../view/flight.ts'

export const LEAVES = 0.38
const OVER = Math.min(4.9, PATIENCE - 0.3)
const FLIGHT = 1.45
const AFTERMATH = 0.85
const FOLLOWED = 0.85
const FAR = 7
const OLDEST = 24
const LEAST_RUN = 5
const BLAST = 12
const TICKS = 60
const WATCHED = 240
const SPREAD = 1.5
const PER_TICK = 0.15
const EARLY = 1.5
const SLOWED = 6
const GRAIN = 0.02
const RUN_ON = 30
const PACE = 48

type Line = Pick<Release, 'at' | 'dir'>

interface Fired {
  tick: number
  event: Extract<SimEvent, { type: 'shot' }>
}

interface Struck {
  tick: number
  event: Extract<SimEvent, { type: 'hit' }>
}

interface Release {
  tick: number
  at: Vec3
  dir: Vec3
  bullet: number
}

interface Deed {
  release: Release
  hit: number
  part: Part
  dir: Vec3
  late: number
  gun: WeaponId | null
  follow: boolean
}

interface Leg {
  from: number
  to: number
  a: number
  b: number
  rise: number
  fall: number
}

const NOWHERE = { at: [0, 0, 0], dir: [0, 0, -1], bullet: -1 } satisfies Omit<Release, 'tick'>

const blown = (cause: Cause): cause is 'blast' | 'frag' => cause === 'blast' || cause === 'frag'

const gunOfCause = (cause: Cause): WeaponId | null => (blown(cause) || isBlade(cause) || isGadget(cause) ? null : cause)

export const stanceOf = (f: Fighter): Stance => ({
  kind: 'rifleman',
  pos: f.pos,
  vel: f.vel,
  yaw: f.yaw,
  crouch: f.crouch,
  low: f.low,
})

function offLine(at: Vec3, dir: Vec3, p: Vec3): number {
  const t = Math.max(0, dot(sub(p, at), dir))
  return dist(add(at, dir, t), p)
}

function latenessOf(reel: Reel, hit: number, { at, dir }: Line, part: Part): number {
  let best = 0
  let least = Infinity
  for (let late = 0; late <= OLDEST; late++) {
    const f = reel.stand(reel.me, hit - late)
    if (!f) continue
    const off = offLine(at, dir, partAt(stanceOf(f), part)) + late * 0.002
    if (off >= least) continue
    least = off
    best = late
  }
  return best
}

export function shotOf(shots: readonly Fired[], { tick: struck, event: hit }: Struck): Fired | null {
  let best: Fired | null = null
  let least = Infinity
  for (const shot of shots) {
    const { at, dir, id, weapon } = shot.event
    if (id !== hit.by) continue
    const waited = struck - shot.tick - (dist(at, hit.at) / WEAPONS[weapon].speed) * TICKS
    const off = offLine(at, dir, hit.at)
    const odds = off + Math.min(Math.abs(waited), SLOWED) * PER_TICK
    if (waited < -EARLY || off > SPREAD || odds > least) continue
    least = odds
    best = shot
  }
  return best
}

export const shotsIn = (news: readonly Fresh[]): Fired[] =>
  news.flatMap(({ tick, event }) => (event.type === 'shot' ? [{ tick, event }] : []))

export const hitsIn = (news: readonly Fresh[]): Struck[] =>
  news.flatMap(({ tick, event }) => (event.type === 'hit' ? [{ tick, event }] : []))

function releaseOf(reel: Reel, news: readonly Fresh[], hit: Struck | null): Release | null {
  const { by, cause } = reel.fall.kill
  if (blown(cause)) return { ...NOWHERE, tick: reel.fall.tick - BLAST }
  const shots = shotsIn(news).filter(({ event: e }) => e.id === by && e.weapon === cause)
  const shot = hit ? shotOf(shots, hit) : shots.at(-1)
  if (shot) return { tick: shot.tick, at: shot.event.at, dir: shot.event.dir, bullet: shot.event.bullet }
  const deadly = news.flatMap(({ event: e }) =>
    hit && e.type === 'clank' && e.kind === cause && dist(e.at, hit.event.at) < GRAIN ? [e.thrown] : [],
  )
  let best: Release | null = null
  for (const { tick, event: e } of news) {
    if (e.type === 'strike' && e.id === by && cause === 'knife') best = { ...NOWHERE, tick }
    if (e.type === 'throw' && e.id === by && e.kind === cause && (!deadly.length || deadly.includes(e.thrown)))
      best = { tick, at: e.at, dir: norm(e.vel ?? e.dir), bullet: -1 }
  }
  return best
}

export function deedOf(reel: Reel): Deed | null {
  const { tick, kill } = reel.fall
  const news = reel.news(tick - WATCHED, tick)
  const hit = hitsIn(news).findLast(({ event: e }) => e.id === reel.me && e.by === kill.by) ?? null
  const release = releaseOf(reel, news, hit)
  const victim = reel.stand(reel.me, tick - 1) ?? reel.stand(reel.me, tick - 3)
  const killer = release && reel.stand(kill.by, release.tick)
  if (!release || !killer || !victim) return null
  const gun = gunOfCause(kill.cause)
  const line = hit ? { at: sub(hit.event.at, hit.event.dir), dir: hit.event.dir } : release
  const part = hit?.event.part ?? (kill.head ? 'head' : 'chest')
  return {
    release,
    hit: Math.max(tick, release.tick + 1),
    part,
    dir: hit?.event.dir ?? norm(sub(victim.pos, killer.pos)),
    late: gun ? latenessOf(reel, tick - 1, line, part) : 0,
    gun,
    follow: !!gun && dist(killer.pos, victim.pos) > FAR,
  }
}

export function momentsOf(deed: Deed, start: number): Moments {
  const arrive = start + FLIGHT
  const length = deed.follow ? FOLLOWED : clamp((deed.hit - deed.release.tick) / TICKS / 0.4, 0.12, 0.9)
  const shot = Math.max(arrive + 0.5, OVER - AFTERMATH - length - (deed.follow ? 0 : 0.2))
  return { start, arrive, shot, hit: shot + length, end: OVER }
}

function along({ from, to, a, b, rise, fall }: Leg, s: number): number {
  const span = to - from
  const u = clamp((s - from) / span, 0, 1)
  const u2 = u * u
  const u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * span * rise + (3 * u2 - 2 * u3) * b + (u3 - u2) * span * fall
}

export function timeOf(reel: Reel, deed: Deed, m: Moments, shown: number): (s: number) => number {
  const release = deed.release.tick
  const back = Math.min(TICKS, (m.shot - m.arrive) * 34)
  const begun = Math.max(release - back, reel.since(reel.fall.kill.by, release) + 2, reel.first + 2)
  const deepest = Math.min(begun, release - 1)
  const struck = deed.follow ? release + LEAST_RUN : Math.max(deed.hit, release + 2)
  const into = Math.min(
    16,
    (3 * (release - deepest)) / (m.shot - m.arrive),
    (2.5 * (struck - release)) / (m.hit - m.shot),
  )
  const legs: Leg[] = [
    { from: m.start, to: m.arrive, a: shown, b: deepest, rise: TICKS, fall: 0 },
    { from: m.arrive, to: m.shot, a: deepest, b: release, rise: 0, fall: into },
    { from: m.shot, to: m.hit, a: release, b: struck, rise: into, fall: 8 },
    { from: m.hit, to: m.end, a: struck, b: struck + RUN_ON, rise: 8, fall: PACE },
    { from: m.end, to: m.end + 2, a: struck + RUN_ON, b: struck + RUN_ON + 2 * PACE, rise: PACE, fall: PACE },
  ]
  return (s) => Math.min(along(legs.find((l) => s < l.to) ?? legs[4], s), reel.last)
}

export const wayBack = (v: Vec3, back: boolean): Vec3 => scale(v, back ? -1 : 1)
