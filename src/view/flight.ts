import { eyeOf, partAt } from '../sim/body.ts'
import { blocked, cast, STEP_UP } from '../sim/collide.ts'
import type { Field } from '../sim/collide.ts'
import type { Part } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import type { Stance } from '../sim/types.ts'
import {
  add,
  clamp,
  dist,
  ease,
  heading,
  lerp3,
  mix,
  pitchOf,
  rightOf,
  scale,
  sub,
  up,
  wrap,
  yawOf,
} from '../sim/vec.ts'

export interface Moments {
  start: number
  arrive: number
  shot: number
  hit: number
  end: number
}

interface Scenery {
  field: Field
  moments: Moments
  from: Vec3
  drift: Vec3
  ahead: Vec3
  killer: (s: number) => Stance
  victim: (s: number) => Stance
  part: Part
  follow: boolean
}

export interface Glimpse {
  pos: Vec3
  at: Vec3
  fov: number
}

export interface Flight {
  readonly blocked: number
  readonly samples: number
  at(s: number): Glimpse
}

interface Seat {
  turn: number
  back: number
  aside: number
  up: number
}

interface Shot {
  pos: Vec3[]
  at: Vec3[]
}

interface Line {
  eye: Vec3[]
  chest: Vec3[]
  toward: number[]
  goal: Vec3[]
  seat: Vec3[]
}

const RATE = 60
const AFTER = 1.2
const GAP = 0.22
const SIGHT = 1.5
const ROOM = 0.95
const SEATS: readonly Seat[] = [
  { turn: 0, back: 1.75, aside: 0.62, up: 0.1 },
  { turn: 0, back: 1.3, aside: 0.55, up: 0.22 },
  { turn: 0.55, back: 1.8, aside: 0.4, up: 0.15 },
  { turn: 1, back: 1.8, aside: 0.2, up: 0.2 },
  { turn: 1.5, back: 1.9, aside: 0, up: 0.2 },
  { turn: 0, back: 1.1, aside: 0.5, up: 0.5 },
  { turn: 2, back: 2, aside: 0, up: 0.25 },
]
const BENDS: readonly (readonly [lift: number, swerve: number])[] = [
  [0.3, 0],
  [0.3, 1.2],
  [0.3, -1.2],
  [1.2, 0],
  [0.05, 0],
  [0.6, 0.6],
  [0.6, -0.6],
  [0.2, 2.2],
  [0.2, -2.2],
  [1.3, 2.2],
  [1.3, -2.2],
  [2.6, 0],
  [4.5, 0],
  [7, 0],
  [4.5, 4],
  [4.5, -4],
  [9, 6],
  [9, -6],
  [13, 0],
]
type Pass = readonly [aside: number, high: number, ending: number]
const PASSES: readonly Pass[] = [
  [0.3, 0.1, 1],
  [-0.3, 0.1, 1],
  [0.3, 0.1, -1],
  [-0.3, 0.1, -1],
  [0.16, 0.24, 0.5],
  [-0.16, 0.24, 0.5],
  [0.16, 0.24, -0.5],
  [0.28, -0.1, 1],
  [-0.28, -0.1, 1],
  [0.05, 0.34, 0.2],
]
const ROUND: readonly Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, 1, 0],
  [0, -1, 0],
]

const calm = (u: number): number => {
  const x = clamp(u, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}
const soft = (u: number): number => ease(clamp(u, 0, 1))

export function roundAt(s: number, { shot, hit }: Moments): number {
  const u = clamp((s - shot) / Math.max(0.05, hit - shot), 0, 1)
  return mix(soft(u), u, 0.15)
}

function smooth(list: readonly number[], width: number): number[] {
  const reach = Math.ceil(width * 2.5)
  const weights = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-(((i - reach) / width) ** 2) / 2))
  const last = list.length - 1
  return list.map((_, i) => {
    let sum = 0
    let all = 0
    weights.forEach((k, j) => {
      const at = i + j - reach
      const v = at < 0 ? 2 * list[0] - list[Math.min(last, -at)] : list[Math.min(last, at)]
      sum += v * k
      all += k
    })
    return sum / all
  })
}

function smoothed(list: readonly Vec3[], width: number): Vec3[] {
  const [x, y, z] = [0, 1, 2].map((k) =>
    smooth(
      list.map((v) => v[k]),
      width,
    ),
  )
  return x.map((v, i) => [v, y[i], z[i]])
}

function room(f: Field, from: Vec3, to: Vec3): number {
  const way = sub(to, from)
  const length = Math.hypot(...way)
  if (length < 1e-4) return 1
  const hit = cast(f, from, scale(way, 1 / length), length + GAP)
  return hit ? clamp((hit.t - GAP) / length, 0.02, 1) : 1
}

function open(f: Field, from: Vec3, to: Vec3): boolean {
  const way = sub(to, from)
  const length = Math.hypot(...way)
  return length < 1e-3 || cast(f, from, scale(way, 1 / length), length, true) === null
}

const railed = (f: Field, at: Vec3): boolean => blocked(f, at[0], at[1] - STEP_UP, at[2], GAP * 0.6, STEP_UP)

const tight = (f: Field, at: Vec3): boolean =>
  railed(f, at) || ROUND.some((d) => cast(f, at, d, GAP * 0.6, true) !== null)

const unseen = (f: Field, shot: Shot, from: number, to: number): number =>
  shot.pos.filter((p, i) => i >= from && i <= to && i % 6 === 0 && !open(f, p, shot.at[i])).length

function widest(list: readonly number[], reach: number): number[] {
  return list.map((_, i) => Math.min(...list.slice(Math.max(0, i - reach), i + reach + 1)))
}

function seated(eye: Vec3, toward: number, seat: Seat, side: number): Vec3 {
  const back = heading(toward - seat.turn * side)
  const out = add(add(eye, back, -seat.back), rightOf(toward), seat.aside * side)
  return up(out, seat.up)
}

function* takeSeat(
  f: Field,
  eye: readonly Vec3[],
  toward: readonly number[],
  aim: readonly Vec3[],
  from: number,
  to: number,
): Generator<undefined, { seat: Vec3[]; side: number }> {
  let best = { seat: SEATS[0], side: 1 }
  let top = -Infinity
  for (const [rank, seat] of SEATS.entries()) {
    for (const side of [1, -1]) {
      let least = Infinity
      let seen = 0
      let all = 0
      for (let i = from; i <= to; i += 6) {
        const wanted = seated(eye[i], toward[i], seat, side)
        const share = room(f, eye[i], wanted)
        least = Math.min(least, share * dist(eye[i], wanted))
        all++
        const spot = lerp3(eye[i], wanted, share)
        if (!railed(f, spot) && open(f, spot, aim[i])) seen++
      }
      const v = Math.min(least, 1.3) + (SIGHT * seen) / all - rank * 0.09 - (side < 0 ? 0.02 : 0)
      if (v <= top) continue
      top = v
      best = { seat, side }
    }
    yield
  }
  const wanted = eye.map((e, i) => seated(e, toward[i], best.seat, best.side))
  const share = smooth(
    widest(
      wanted.map((pos, i) => room(f, eye[i], pos)),
      9,
    ),
    4,
  )
  return { seat: wanted.map((pos, i) => lerp3(eye[i], pos, share[i])), side: best.side }
}

function pushed(pos: Vec3, body: Vec3, reach: number, toward: number, side: number): Vec3 {
  const way: Vec3 = [pos[0] - body[0], 0, pos[2] - body[2]]
  const away = Math.hypot(way[0], way[2])
  if (away >= reach || Math.abs(pos[1] - body[1]) > 1.6) return pos
  const out = away > 0.05 ? scale(way, 1 / away) : scale(rightOf(toward), side)
  const at = add(body, out, reach)
  return [at[0], pos[1], at[2]]
}

interface Way {
  facing: boolean
  lift: number
  swerve: number
  hand: number
}

function glide(s: Scenery, line: Line, way: Way, i: number): { pos: Vec3; at: Vec3 } {
  const { start, arrive } = s.moments
  const t = i / RATE
  const u = clamp(t / (arrive - start), 0, 1)
  const begin = add(s.from, s.drift, (1 - Math.exp(-4 * t)) / 4)
  const eye = line.eye[i]
  const seat = line.seat[i]
  const arc = Math.sin(Math.PI * soft(u))
  const bend = (pos: Vec3): Vec3 => up(add(pos, rightOf(line.toward[i]), arc * way.swerve), arc * way.lift)
  if (!way.facing) {
    const pos = pushed(bend(lerp3(begin, seat, calm(u))), eye, ROOM * soft(u * 2), line.toward[i], way.hand)
    return { pos, at: add(pos, s.ahead, 8) }
  }
  const a = sub(begin, eye)
  const b = sub(seat, eye)
  const bearing = yawOf(a)
  const over = wrap(yawOf(b) - bearing)
  const swing = over * way.hand > 0 ? over : over + way.hand * Math.PI * 2
  const turn = calm((u - 0.25) / 0.75)
  const reach = mix(Math.hypot(a[0], a[2]), Math.hypot(b[0], b[2]), soft(u / 0.66))
  const wide = reach + Math.max(0, 1.5 - reach) * Math.sin(Math.PI * turn)
  const around = heading(bearing + swing * turn)
  const pos = bend([eye[0] + around[0] * wide, mix(begin[1], seat[1], calm(u)), eye[2] + around[2] * wide])
  return { pos, at: line.chest[i] }
}

function gaze({ pos, at }: Shot, line: Line, begin: number, span: number): Vec3[] {
  const near = pos.map((p, i) => sub(at[i], p))
  const far = pos.map((p, i) => sub(line.goal[i], p))
  const last = pos.length - 1
  const unroll = (ways: readonly Vec3[], end: number): number[] => {
    const out = ways.map(yawOf)
    out[last] = end
    for (let i = last - 1; i >= 0; i--) out[i] = out[i + 1] + wrap(out[i] - out[i + 1])
    return out
  }
  const from = unroll(near, yawOf(near[last]))
  const to = unroll(far, from[last] + wrap(yawOf(far[last]) - from[last]))
  return pos.map((p, i) => {
    const share = soft((i / last - begin) / span)
    const way = heading(mix(from[i], to[i], share), mix(pitchOf(near[i]), pitchOf(far[i]), share))
    return add(p, way, mix(Math.hypot(...near[i]), Math.hypot(...far[i]), share ** 3))
  })
}

function chase(s: Scenery, line: Line, side: number, [beside, over, ending]: Pass): Shot {
  const { start, shot, hit } = s.moments
  const first = Math.round((shot - start) * RATE)
  const eye = line.eye[first]
  const goal = partAt(s.victim(hit), s.part)
  const way = sub(goal, eye)
  const length = Math.hypot(...way)
  const d = scale(way, 1 / length)
  const right = rightOf(yawOf(d))
  const out = sub(line.seat[first], eye)
  const behind = -(out[0] * d[0] + out[1] * d[1] + out[2] * d[2])
  const aside = out[0] * right[0] + out[2] * right[2]
  const above = out[1] + behind * d[1]
  const end = add(goal, d, -2.4)
  const open = (k: number): number => cast(s.field, end, scale(right, k), 1.6)?.t ?? 1.6
  const last = (open(side) >= Math.min(1.2, open(-side)) ? side : -side) * ending
  const list = line.eye.slice(first + 1).map((_, k) => {
    const i = first + 1 + k
    const t = start + i / RATE
    const u = clamp((t - shot) / (hit - shot), 0, 1)
    const late = clamp((t - hit) / 1.4, 0, 1)
    const flown = length * roundAt(t, s.moments)
    const lag = mix(mix(behind, 0.8, soft(u / 0.4)), mix(2.5, 2.1, late), soft((u - 0.5) / 0.5))
    const off = mix(
      mix(aside, side * beside, soft((flown - 1.2) / 3)),
      last * mix(0.95, 1.25, late),
      soft((u - 0.5) / 0.5),
    )
    const high = mix(mix(above, over, soft(u / 0.4)), 0.22, soft((u - 0.5) / 0.5))
    const gone = Math.max(flown - lag, -behind)
    const spot = add(eye, d, Math.max(gone, 0))
    const pos = up(add(add(eye, d, gone), right, off), high)
    const round = add(eye, d, Math.min(length, flown + mix(6, 0.3, soft(u / 0.5))))
    return { spot, pos, at: lerp3(line.goal[i], round, soft((t - shot) / 0.25)) }
  })
  const share = smooth(
    widest(
      list.map(({ spot, pos }) => room(s.field, spot, pos)),
      9,
    ),
    4,
  )
  return { pos: list.map(({ spot, pos }, i) => lerp3(spot, pos, share[i])), at: list.map((g) => g.at) }
}

function trouble(f: Field, pos: readonly Vec3[], from: number, to: number, most: number): number {
  let bad = 0
  for (let i = from + 2; i <= to && bad < most; i += 2) {
    const way = sub(pos[i], pos[i - 2])
    const length = Math.hypot(...way)
    if (length > 1e-3 && cast(f, pos[i - 2], scale(way, 1 / length), length, true)) bad++
    if (i > 9 && tight(f, pos[i])) bad += 2
  }
  return bad
}

export function* planFlight(s: Scenery): Generator<undefined, Flight> {
  const { field, moments, victim, killer } = s
  const { start, arrive, shot, hit, end } = moments
  const count = Math.ceil((end - start + AFTER) * RATE)
  const times = Array.from({ length: count }, (_, i) => start + i / RATE)
  const index = (t: number): number => clamp(Math.round((t - start) * RATE), 0, count - 1)
  const eye = smoothed(
    times.map((t) => eyeOf(killer(t))),
    5,
  )
  const aim = times.map((t) => partAt(victim(Math.max(t, arrive)), 'chest'))
  let before = 0
  const toward = smooth(
    times.map((t, i) => {
      const at = yawOf(sub(aim[i], eye[i]))
      const own = at + wrap(killer(t).yaw - at) * 0.35 * (1 - soft((t - arrive) / (shot - arrive)))
      before = i ? before + wrap(own - before) : own
      return before
    }),
    7,
  )
  const { seat, side } = yield* takeSeat(field, eye, toward, aim, index(arrive - 0.2), index(s.follow ? shot : end))
  yield
  const line: Line = {
    eye,
    toward,
    seat,
    chest: times.map((t) => partAt(killer(t), 'chest')),
    goal: smoothed(aim, 5),
  }
  const upTo = index(arrive)
  const facing = s.ahead[0] * (eye[0][0] - s.from[0]) + s.ahead[2] * (eye[0][2] - s.from[2]) > 0
  const release = index(shot)
  const rest = (pass: Pass): Shot => {
    const after = s.follow ? chase(s, line, side, pass) : { pos: [], at: [] }
    const until = s.follow ? release + 1 : count
    return {
      pos: [...seat.slice(upTo + 1, until), ...after.pos],
      at: [...line.goal.slice(upTo + 1, until), ...after.at],
    }
  }
  const fly = (way: Way): Shot => {
    const list = times.slice(0, upTo + 1).map((_, i) => glide(s, line, way, i))
    const shot = { pos: list.map((g) => g.pos), at: list.map((g) => g.at) }
    return { pos: shot.pos, at: way.facing ? gaze(shot, line, 0.4, 0.6) : gaze(shot, line, 0.1, 0.7) }
  }
  const landing = upTo + 1
  yield
  let tail = rest(PASSES[0])
  let bumps = Infinity
  for (const pass of s.follow ? PASSES : []) {
    const next = rest(pass)
    const last = index(end) - landing
    const walls = trouble(field, smoothed(next.pos, 2.5), release - landing, last, bumps)
    const bad = walls + unseen(field, next, index(hit) - landing, last)
    if (bad >= bumps) continue
    bumps = bad
    tail = next
    if (!bad) break
    yield
  }
  yield
  let head: Shot | null = null
  let blocked = Infinity
  search: for (const [lift, swerve] of BENDS)
    for (const view of [facing, !facing])
      for (const hand of [side, -side]) {
        const next = fly({ facing: view, lift, swerve, hand })
        const bad = trouble(field, smoothed([...next.pos, ...tail.pos.slice(0, 8)], 2.5), 0, upTo, blocked)
        if (bad < blocked) {
          blocked = bad
          head = next
        }
        if (!bad) break search
        yield
      }
  const first = head ?? fly({ facing, lift: 0.3, swerve: 0, hand: side })
  const pos = [...first.pos, ...tail.pos]
  const at = [...first.at, ...tail.at]
  const places = smoothed(pos, 2.5)
  const looks = smoothed(at, 3)
  const lens = (t: number): number =>
    mix(mix(60, 52, soft((t - start) / (arrive - start))), s.follow ? 46 : 42, soft((t - shot) / (hit - shot + 0.3)))
  return {
    blocked,
    samples: count,
    at(t) {
      const x = clamp((t - start) * RATE, 0, count - 1.001)
      const i = Math.floor(x)
      return {
        pos: lerp3(places[i], places[i + 1], x - i),
        at: lerp3(looks[i], looks[i + 1], x - i),
        fov: lens(t),
      }
    },
  }
}
