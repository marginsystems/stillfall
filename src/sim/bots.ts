import { eyeOf, gunOf, muzzleOf, partAt, walk } from './body.ts'
import { blocked, clear } from './collide.ts'
import { actorById, launch, lead } from './combat.ts'
import type { Spot, Vec3 } from './level.ts'
import { BLOWS, stepStrike, swing } from './melee.ts'
import { handling } from './grenades.ts'
import { findPath } from './nav.ts'
import { personOf } from './person.ts'
import { afterShot, canFire, startReload, stepGun } from './player.ts'
import { between, pick, rand } from './random.ts'
import { stepDodge, stepThrow } from './throwers.ts'
import type { Actor, Brain, World } from './types.ts'
import { dazed, veiled } from './smoke.ts'
import {
  approach,
  clamp,
  copy,
  dist,
  dot,
  flat,
  heading,
  norm,
  pitchOf,
  rightOf,
  sub,
  turn,
  wrap,
  yawOf,
} from './vec.ts'
import { WEAPONS } from './weapons.ts'

export const createBrain = (skill: number): Brain => ({
  mode: 'roam',
  target: -1,
  seen: 99,
  last: [0, 0, 0],
  aware: 0,
  path: [],
  goal: [0, 0, 0],
  think: 0,
  react: 0,
  burst: 0,
  pause: 0,
  strafe: 0,
  strafeFor: 0,
  stay: 0,
  spot: -1,
  error: 1,
  stuck: 0,
  anchor: [0, 0, 0],
  repath: 0,
  skill,
  wantCrouch: false,
  rest: 1,
  idea: -1,
  lob: null,
  dodge: null,
})

export function sees(w: World, a: Actor, b: Actor): boolean {
  const e = eyeOf(a)
  return [partAt(b, 'chest'), partAt(b, 'head')].some((at) => clear(w.field, e, at) && !veiled(w, e, at))
}

function go(w: World, a: Actor, to: Vec3): boolean {
  a.brain.goal = copy(to)
  a.brain.path = findPath(w.nav, a.pos, to)
  a.brain.repath = 1.5
  return a.brain.path.length > 0
}

function taken(w: World, i: number): boolean {
  return w.actors.some((o) => o.alive && o.brain.spot === i)
}

function choose(w: World, a: Actor, kind: Spot['kind'], rate: (s: Spot) => number): number {
  let best = -1
  let top = -Infinity
  w.level.spots.forEach((s, i) => {
    if (s.kind !== kind || taken(w, i)) return
    const v = rate(s) + rand(w) * 8
    if (v > top) {
      top = v
      best = i
    }
  })
  return best
}

function front(w: World, a: Actor): Vec3 {
  let best: Actor | null = null
  let d = Infinity
  if (a.side !== w.player.side && w.player.alive && rand(w) < 0.5) return w.player.pos
  for (const o of w.actors) {
    if (!o.alive || o.side === a.side) continue
    const k = dist(o.pos, a.pos) * (o.human ? 0.6 : 1) + rand(w) * 20
    if (k < d) {
      d = k
      best = o
    }
  }
  return best ? best.pos : [0, 0, 0]
}

function offAxis(w: World, at: Vec3): number {
  const o = w.level.opening
  const f = heading(o.yaw)
  return Math.abs((at[0] - o.at[0]) * f[2] - (at[2] - o.at[2]) * f[0])
}

function roam(w: World, a: Actor): void {
  const br = a.brain
  br.spot = -1
  br.wantCrouch = false
  const foe = front(w, a)
  if (a.kind === 'marksman') {
    const i = choose(w, a, 'perch', (s) => {
      const d = flat(s.at, foe)
      const facing = dot(heading(s.yaw), norm([foe[0] - s.at[0], 0, foe[2] - s.at[2]]))
      return -Math.abs(d - 55) * 0.5 - flat(s.at, a.pos) * 0.4 + facing * 15 + s.at[1] * 5
    })
    if (i >= 0 && go(w, a, w.level.spots[i].at)) {
      br.spot = i
      br.mode = 'roam'
      return
    }
  }
  if (a.team === 0 && w.player.alive && rand(w) < 0.5) {
    const i = choose(w, a, 'roam', (s) => -Math.abs(flat(s.at, w.player.pos) - 14) - flat(s.at, foe) * 0.2)
    if (i >= 0 && go(w, a, w.level.spots[i].at)) return
  }
  const i = choose(
    w,
    a,
    rand(w) < 0.5 ? 'cover' : 'roam',
    (s) => -Math.abs(flat(s.at, foe) - 18) - flat(s.at, a.pos) * 0.35 - offAxis(w, s.at) * (w.player.life ? 0.2 : 0.8),
  )
  if (i >= 0 && go(w, a, w.level.spots[i].at)) {
    br.spot = i
    return
  }
  if (!go(w, a, foe) && w.level.spots.length) go(w, a, pick(w, w.level.spots).at)
}

function look(w: World, a: Actor): void {
  const br = a.brain
  const range = a.kind === 'marksman' ? 130 : 75
  const f = heading(a.yaw)
  let best: Actor | null = null
  let score = Infinity
  for (const o of w.actors) {
    if (!o.alive || o.side === a.side) continue
    const d = dist(a.pos, o.pos)
    if (d > range) continue
    const facing = dot(f, norm(sub(o.pos, a.pos)))
    if (o.id !== br.target && facing < 0.2 && d > 7) continue
    let s = d - (o.id === br.target ? 12 : 0)
    if (o.human) {
      const on = w.actors.filter((x) => x.alive && x.brain.target === o.id && x !== a).length
      s += on >= 2 ? 40 : -6
      if (o.shield > 0) s += 30
    }
    if (s >= score || !sees(w, a, o)) continue
    score = s
    best = o
  }
  if (best) {
    if (br.target !== best.id || br.seen > 2) {
      const d = dist(a.pos, best.pos)
      br.react = (br.target === best.id ? 0.25 : between(w, 0.45, 0.85)) * (1.3 - br.skill * 0.5) + d / 150
      if (a.kind === 'marksman') br.react += 0.9
      br.error = 1
      br.burst = 0
      br.pause = 0
    }
    br.target = best.id
    br.seen = 0
    br.last = copy(best.pos)
    if (br.mode === 'roam' || br.mode === 'hunt' || br.mode === 'hold') {
      const perched = a.kind === 'marksman' && br.mode === 'hold'
      br.mode = 'engage'
      if (!perched) {
        br.path = []
        br.stay = between(w, 1, 3)
        if (a.kind !== 'marksman') br.spot = -1
      } else br.stay = 99
    }
  }
}

function cover(w: World, a: Actor): boolean {
  const br = a.brain
  const i = choose(w, a, 'cover', (s) => {
    const d = flat(s.at, a.pos)
    const e = flat(s.at, br.last)
    if (d > 22 || e < 8) return -1000
    const facing = dot(heading(s.yaw), norm([br.last[0] - s.at[0], 0, br.last[2] - s.at[2]]))
    return facing * 12 - d * 0.6 - Math.abs(e - 25) * 0.3
  })
  if (i < 0) return false
  const s = w.level.spots[i]
  if (flat(s.at, a.pos) > 22 || flat(s.at, br.last) < 8 || !go(w, a, s.at)) return false
  br.spot = i
  br.mode = 'cover'
  br.stay = between(w, 4, 7)
  br.strafeFor = 0
  return true
}

function follow(a: Actor, speed: number): [number, number] {
  const br = a.brain
  while (br.path.length) {
    const n = br.path[0]
    const d = flat(n, a.pos)
    if (d < (br.path.length > 1 ? 0.45 : 0.3)) {
      br.path.shift()
      continue
    }
    const k = Math.min(speed, br.path.length > 1 ? speed : d * 3 + 0.6) / d
    return [(n[0] - a.pos[0]) * k, (n[2] - a.pos[2]) * k]
  }
  return [0, 0]
}

function shoot(w: World, a: Actor, t: Actor, dt: number): void {
  const br = a.brain
  const g = gunOf(a)
  if (br.react > 0 || br.seen > 0.25) return
  const to = sub(t.pos, a.pos)
  if (Math.abs(wrap(yawOf(to) - a.yaw)) > 0.2) return
  if (br.pause > 0) {
    br.pause -= dt
    return
  }
  if (!canFire(a)) return
  const d = dist(a.pos, t.pos)
  const from = muzzleOf(a)
  const part = clear(w.field, eyeOf(a), partAt(t, 'chest')) ? 'chest' : 'head'
  const dir = lead(from, t, part, g.id)
  const moving = Math.hypot(t.vel[0], t.vel[2])
  let spread = (0.014 + br.error * 0.03) * (1.35 - br.skill * 0.6) + moving * 0.004
  if (g.id === 'sniper') spread = 0.006 + br.error * 0.012 + moving * 0.003
  if (g.id === 'heavy') spread = 0.035 + br.error * 0.02
  if (t.human) spread *= personOf(w, t).slowing ? 1.9 : 1.5
  if (Math.hypot(a.vel[0], a.vel[2]) > 1) spread *= 1.3
  launch(w, a, dir, spread)
  afterShot(w, a)
  br.error = Math.max(0, br.error - 0.12)
  if (g.id === 'sniper') {
    br.pause = between(w, 1.8, 3.2)
    return
  }
  if (br.burst <= 0)
    br.burst = g.id === 'heavy' ? Math.round(between(w, 10, 18)) : Math.round(between(w, 3, d < 15 ? 8 : 5))
  if (--br.burst <= 0) br.pause = g.id === 'heavy' ? between(w, 1.2, 2) : between(w, 0.5, 1.3) + d / 80
}

const ARM = 1.8
const TURN = 0.9

function menace(w: World, a: Actor, t: Actor, dt: number): void {
  const br = a.brain
  const way = sub(t.pos, a.pos)
  if (a.kind === 'warden' || a.strike >= 0 || br.rest > 0 || br.seen > 0.25) return
  if (flat(a.pos, t.pos) > ARM || Math.abs(way[1]) > 0.7 || Math.abs(wrap(yawOf(way) - a.yaw)) > 0.4) return
  const others = w.actors.filter((o) => o !== a && !o.human && o.alive && o.brain.target === t.id)
  if (others.some((o) => o.strike >= 0 || o.brain.rest > TURN) || rand(w) > dt * 4) return
  br.rest = between(w, 2.2, 3.6)
  swing(w, a, 'hack')
}

export function stepBot(w: World, a: Actor, dt: number): void {
  const br = a.brain
  const heavy = a.kind === 'warden'
  const g = gunOf(a)
  stepGun(w, a, dt)
  stepStrike(w, a, dt)
  if (br.script) {
    const s = br.script
    let vx = 0
    let vz = 0
    if (s.to) {
      const d = flat(s.to, a.pos)
      if (d < 0.25) s.to = null
      else {
        const k = Math.min(s.speed, d * 3 + 0.5) / d
        vx = (s.to[0] - a.pos[0]) * k
        vz = (s.to[2] - a.pos[2]) * k
      }
    }
    const to = s.face ? sub(s.face, eyeOf(a)) : null
    const face = to ? yawOf(to) : s.to ? yawOf([vx, 0, vz]) : a.yaw
    a.yaw = turn(a.yaw, face, dt * (heavy ? 2.2 : 6))
    a.pitch = turn(a.pitch, to ? clamp(pitchOf(to), -0.8, 0.8) : 0, dt * 3)
    a.aim = approach(a.aim, a.reload >= 0 ? 0 : s.aim, dt * 5)
    a.crouch = approach(a.crouch, br.wantCrouch ? 1 : 0, dt * 3.5)
    a.sprint = approach(a.sprint, s.sprint && s.to ? 1 : 0, dt * 3)
    walk(w, a, vx, vz, 6, dt)
    return
  }
  br.think -= dt
  br.seen += dt
  br.react -= dt
  br.stay -= dt
  br.repath -= dt
  br.strafeFor -= dt
  br.rest -= dt
  const calm = w.over && !!w.rules.free
  if (calm) br.target = -1
  if (br.think <= 0 && !calm && !dazed(a)) {
    br.think = between(w, 0.15, 0.3)
    look(w, a)
  }
  let t = br.target >= 0 ? actorById(w, br.target) : undefined
  if (t && (!t.alive || br.seen > (heavy ? 12 : 5))) {
    if (t.alive && !heavy) {
      br.mode = 'hunt'
      br.stay = 10
      br.path = []
      br.repath = 0
    } else if (!heavy) {
      br.mode = a.kind === 'marksman' && br.spot >= 0 ? 'hold' : 'roam'
      br.stay = a.kind === 'marksman' ? 10 : between(w, 0.5, 1.5)
      br.path = []
    }
    br.target = -1
    t = undefined
  }
  let vx = 0
  let vz = 0
  let face = a.yaw
  let pitch = 0
  let aim = 0
  let sprint = false
  const run = heavy ? 2.4 : 4.2

  if (heavy) {
    const goal = t ?? (w.player.alive ? w.player : undefined)
    br.wantCrouch = false
    if (goal) {
      const d = dist(a.pos, goal.pos)
      if ((d > 16 || br.seen > 1) && br.repath <= 0) go(w, a, goal.pos)
      if (d > 12 || br.seen > 1) [vx, vz] = follow(a, run)
    }
  } else if (br.mode === 'roam') {
    if (!br.path.length && br.stay <= 0) {
      roam(w, a)
      br.stay = 2
    }
    ;[vx, vz] = follow(a, run)
    sprint = br.path.length > 0 && flat(a.pos, br.goal) > 25 && a.kind !== 'marksman'
    if (sprint) [vx, vz] = follow(a, 5.6)
    if (!br.path.length && br.spot >= 0) {
      br.mode = 'hold'
      br.stay = a.kind === 'marksman' ? between(w, 20, 35) : between(w, 2, 5)
      br.wantCrouch = w.level.spots[br.spot].kind === 'cover'
    }
    if (g.ammo < WEAPONS[g.id].mag * 0.5) startReload(w, a)
  } else if (br.mode === 'hold') {
    if (br.spot >= 0) face = w.level.spots[br.spot].yaw + Math.sin(w.time * 0.4 + a.id) * 0.5
    aim = a.kind === 'marksman' ? 0.6 : 0.2
    if (br.stay <= 0) {
      br.mode = 'roam'
      br.wantCrouch = false
    }
  } else if (br.mode === 'hunt') {
    br.wantCrouch = false
    if (!br.path.length && br.repath <= 0 && flat(a.pos, br.last) > 3 && !go(w, a, br.last)) br.stay = 0
    ;[vx, vz] = follow(a, flat(a.pos, br.last) > 20 ? run : 2.1)
    aim = 0.5
    if (br.stay <= 0 || flat(a.pos, br.last) < 3) {
      br.mode = 'roam'
      br.path = []
      br.stay = 1
    }
  } else if (t && br.mode === 'engage') {
    const d = dist(a.pos, t.pos)
    if (a.kind === 'marksman') {
      br.wantCrouch = false
      if (br.seen > 2.5 && d > 20 && br.repath <= 0) go(w, a, br.last)
      if (br.seen > 2.5) [vx, vz] = follow(a, 3)
    } else {
      if (br.stay <= 0) {
        br.stay = between(w, 3, 6)
        if ((a.health < 60 || rand(w) < 0.35) && d > 10 && d < 45 && cover(w, a)) br.wantCrouch = false
        else if (d > 24 || br.seen > 1.5) go(w, a, br.last)
        else br.wantCrouch = rand(w) < 0.3
      }
      if (br.path.length && (d > 14 || br.seen > 1)) [vx, vz] = follow(a, d > 30 ? run : 2.2)
      else {
        br.path = []
        if (br.strafeFor <= 0) {
          br.strafeFor = between(w, 1.1, 2.4)
          br.strafe = br.wantCrouch ? 0 : pick(w, [-1, 0, 1, 0])
        }
        const r = rightOf(yawOf(sub(t.pos, a.pos)))
        const sx = r[0] * br.strafe
        const sz = r[2] * br.strafe
        if (br.strafe && blocked(w.field, a.pos[0] + sx, a.pos[1], a.pos[2] + sz, 0.4, 1.7)) br.strafe = -br.strafe
        else {
          vx = sx * 2
          vz = sz * 2
        }
      }
    }
  } else if (br.mode === 'cover') {
    if (br.path.length) {
      ;[vx, vz] = follow(a, 5)
      sprint = true
      br.wantCrouch = false
    } else {
      if (br.strafeFor <= 0) {
        br.wantCrouch = !br.wantCrouch || a.reload >= 0
        br.strafeFor = br.wantCrouch ? between(w, 1, 2) : between(w, 1.8, 3)
      }
      if (br.stay <= 0 || (t && dist(a.pos, t.pos) < 7)) {
        br.mode = t ? 'engage' : 'roam'
        br.wantCrouch = false
        br.stay = 2
        br.spot = -1
      }
    }
  } else br.mode = 'roam'

  const flee = heavy ? null : stepDodge(w, a, dt)
  const toss = heavy || flee ? null : stepThrow(w, a, dt)
  const busy = handling(a)
  if (flee) [vx, vz] = [flee[0] * 5.6, flee[2] * 5.6]
  else if (toss || busy || (br.wantCrouch && !br.path.length)) vx = vz = 0
  if (t && a.strike >= 0 && !flee) {
    const d = flat(t.pos, a.pos)
    const step = a.strike < BLOWS[a.blow].lands && d > 1 ? 2.4 / d : 0
    vx = (t.pos[0] - a.pos[0]) * step
    vz = (t.pos[2] - a.pos[2]) * step
  }
  const pace = Math.hypot(vx, vz)
  if (pace > 0.5 && br.wantCrouch) br.wantCrouch = false
  if (t && !(sprint && br.mode === 'cover')) {
    const to = sub(br.seen < 0.3 ? partAt(t, 'chest') : [br.last[0], br.last[1] + 1.3, br.last[2]], eyeOf(a))
    face = yawOf(to)
    pitch = pitchOf(to)
    aim = 1
    sprint = false
  } else if (pace > 0.5) face = yawOf([vx, 0, vz])
  if (toss) {
    face = toss.yaw
    pitch = toss.pitch
    aim = 0
    sprint = false
  } else if (flee && pace > 0.5) {
    face = yawOf([vx, 0, vz])
    pitch = aim = 0
    sprint = true
  }

  a.yaw = turn(a.yaw, face, dt * (heavy ? 1.8 : t ? 6 : 4.5))
  a.pitch = turn(a.pitch, clamp(pitch, -0.8, 0.8), dt * 3)
  a.aim = approach(a.aim, a.reload >= 0 ? 0 : aim, dt * 4)
  a.crouch = approach(a.crouch, br.wantCrouch ? 1 : 0, dt * 3.5)
  a.sprint = approach(a.sprint, sprint ? 1 : 0, dt * 3)

  for (const o of w.actors) {
    if (o === a || !o.alive || Math.abs(o.pos[1] - a.pos[1]) > 1.5) continue
    const d = flat(o.pos, a.pos)
    if (d < 0.9 && d > 1e-4) {
      vx += ((a.pos[0] - o.pos[0]) / d) * (0.9 - d) * 4
      vz += ((a.pos[2] - o.pos[2]) / d) * (0.9 - d) * 4
    }
  }
  walk(w, a, vx, vz, 5, dt)

  if (br.path.length && pace > 1) {
    br.stuck += dt
    if (br.stuck > 1.5) {
      if (flat(br.anchor, a.pos) < 0.6) {
        br.path = []
        br.stay = 0
        if (br.mode !== 'engage') br.mode = 'roam'
      }
      br.stuck = 0
      br.anchor = copy(a.pos)
    }
  }
  if (busy || toss) return
  if (t) menace(w, a, t, dt)
  if (t && !(br.mode === 'cover' && (br.wantCrouch || br.path.length))) shoot(w, a, t, dt)
  if (!t && g.ammo === 0) startReload(w, a)
}
