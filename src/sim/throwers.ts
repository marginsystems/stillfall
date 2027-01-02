import { eyeOf } from './body.ts'
import { blocked, cast, clear } from './collide.ts'
import { actorById } from './combat.ts'
import { arcOf, dazzle, HURTS, reaches, stepHand, stow } from './grenades.ts'
import type { LobId } from './kinds.ts'
import type { Vec3 } from './level.ts'
import { between, rand } from './random.ts'
import type { Actor, World } from './types.ts'
import { add, clamp, dist, flat, heading, sub, up, wrap, yawOf } from './vec.ts'

const FIRST_IDEA = [4, 11] as const
const NEXT_IDEA = [2.5, 5] as const
const AGAIN = 0.3
const DARES: Record<LobId, number> = { frag: 0.85, flash: 0.85, smoke: 0.6 }
const FLASHES = 0.4
const NEAREST = 9
const FURTHEST = 27
const HIDDEN = [0.5, 4.5] as const
const SAFE = HURTS + 2
const LANDS_WITHIN: Record<LobId, number> = { frag: 3, flash: 5, smoke: 5 }
const PITCHES = [-0.35, -0.2, -0.08, 0.04, 0.16, 0.28, 0.42, 0.6, 0.78] as const
const LOOKS = 1 / 20
const MISSES = 0.07
const STEADY = 0.05
const GIVES_UP = 2.5
const HURT = 55
const UNDER_FIRE = 3
const NOTICES = [0.35, 0.95] as const
const WAYS = 12
const STRIDES = [0.8, 1.8, 3, 4.2] as const
const HID = 6

export interface Throw {
  kind: LobId
  yaw: number
  pitch: number
  age: number
  ready: boolean
}

export interface Dodge {
  lob: number
  way: Vec3
}

function landing(w: World, a: Actor, kind: LobId, yaw: number, pitch: number): Vec3 {
  const path = arcOf(w, { ...a, vel: [0, 0, 0], yaw, pitch, recoil: 0 }, kind, LOOKS)
  return path[path.length - 1]
}

function harms(w: World, a: Actor, kind: LobId, yaw: number, pitch: number, at: Vec3): boolean {
  if (kind === 'frag') return dist(at, a.pos) < SAFE
  return kind === 'flash' && dazzle(w, { ...a, yaw, pitch }, up(at, 0.08)) > 0
}

function aimAt(w: World, a: Actor, kind: LobId, to: Vec3): Throw | null {
  const yaw = yawOf(sub(to, a.pos))
  let best: Throw | null = null
  let off = LANDS_WITHIN[kind]
  for (const pitch of PITCHES) {
    const at = landing(w, a, kind, yaw, pitch)
    const miss = dist(at, to)
    if (miss >= off || harms(w, a, kind, yaw, pitch, at)) continue
    off = miss
    best = { kind, yaw, pitch, age: 0, ready: false }
  }
  if (!best) return null
  const shake = MISSES * (1.4 - a.brain.skill)
  best.yaw += between(w, -shake, shake)
  best.pitch += between(w, -shake, shake) * 0.5
  const at = landing(w, a, kind, best.yaw, best.pitch)
  return harms(w, a, kind, best.yaw, best.pitch, at) ? null : best
}

function wish(a: Actor): LobId | null {
  const { seen, last } = a.brain
  const p = a.pouch
  const d = flat(a.pos, last)
  if (!p || d < NEAREST || d > FURTHEST) return null
  if (seen > HIDDEN[0] && seen < HIDDEN[1]) return p.frag > 0 ? 'frag' : p.second > 0 ? 'flash' : null
  const pressed = a.health <= HURT && a.hurtAgo < UNDER_FIRE
  return pressed && p.second > 0 && seen <= HIDDEN[0] ? 'smoke' : null
}

function plan(w: World, a: Actor, t: Actor, kind: LobId): Throw | null {
  if (w.lobs.some((o) => o.side === a.side)) return null
  if (w.actors.some((o) => o.alive && o.side === a.side && o.brain.lob)) return null
  const br = a.brain
  if (kind === 'smoke') return aimAt(w, a, kind, add(a.pos, sub(t.pos, a.pos), 0.45))
  const flash = a.pouch?.second && rand(w) < FLASHES
  return (flash ? aimAt(w, a, 'flash', br.last) : null) ?? aimAt(w, a, kind, br.last)
}

export function stepThrow(w: World, a: Actor, dt: number): Throw | null {
  const br = a.brain
  const p = a.pouch
  if (!p || w.rules.free) return null
  br.idea = br.idea < 0 ? between(w, ...FIRST_IDEA) : Math.max(0, br.idea - dt)
  if (!br.lob && !p.held && br.idea <= 0) {
    const t = actorById(w, br.target)
    const kind = t?.alive && a.strike < 0 && a.cycle < 0 ? wish(a) : null
    br.idea = kind ? between(w, ...NEXT_IDEA) : AGAIN
    if (t && kind && rand(w) < DARES[kind]) br.lob = plan(w, a, t, kind)
  }
  const aim = br.lob
  if (!aim) {
    stepHand(w, a, { lob: null }, dt)
    return null
  }
  aim.age += dt
  const off = Math.abs(wrap(aim.yaw - a.yaw)) + Math.abs(aim.pitch - a.pitch)
  aim.ready ||= off < STEADY && p.held === aim.kind
  stepHand(w, a, { lob: aim.ready ? null : aim.kind }, dt)
  const thrown = aim.ready && !p.held
  if (!thrown && !aim.ready && aim.age > GIVES_UP) stow(a)
  if (thrown || (!aim.ready && aim.age > GIVES_UP)) br.lob = null
  return aim
}

function wayOut(w: World, a: Actor, from: Vec3): Vec3 {
  const away = yawOf(sub(a.pos, from))
  let best = heading(away)
  let most = -Infinity
  for (let i = 0; i < WAYS; i++) {
    const turned = (i / WAYS) * Math.PI * 2
    const way = heading(away + turned)
    let far = 0
    for (const s of STRIDES) {
      const [x, y, z] = add(a.pos, way, s)
      if (blocked(w.field, x, y, z, 0.35, 1.7) || !cast(w.field, [x, y + 0.5, z], [0, -1, 0], 1.6)) break
      far = s
    }
    const to = up(add(a.pos, way, far), 1)
    const score = dist(to, from) + (clear(w.field, up(from, 0.1), to) ? 0 : HID) + Math.cos(turned) * 0.5
    if (far === 0 || score <= most) continue
    most = score
    best = way
  }
  return best
}

export function stepDodge(w: World, a: Actor, dt: number): Vec3 | null {
  const br = a.brain
  const notices = NOTICES[1] + (NOTICES[0] - NOTICES[1]) * clamp(br.skill, 0, 1)
  const t = w.lobs.find(
    (o) =>
      o.kind === 'frag' &&
      (o.side !== a.side || o.owner === a.id) &&
      o.age > notices &&
      (o.id === br.dodge?.lob || reaches(w, a, o.pos) > 0),
  )
  if (!t || dist(eyeOf(a), t.pos) > HURTS + 1.5) {
    br.dodge = null
    return null
  }
  if (br.dodge?.lob !== t.id) {
    br.dodge = { lob: t.id, way: wayOut(w, a, t.pos) }
    br.path = []
    br.spot = -1
    br.wantCrouch = false
    br.lob = null
    if (br.mode === 'cover' || br.mode === 'hold') br.mode = 'roam'
    stow(a)
  }
  stepHand(w, a, { lob: null }, dt)
  const [x, y, z] = add(a.pos, br.dodge.way, 0.6)
  if (blocked(w.field, x, y, z, 0.35, 1.7)) br.dodge.way = wayOut(w, a, t.pos)
  return reaches(w, a, t.pos) > 0 ? br.dodge.way : [0, 0, 0]
}
