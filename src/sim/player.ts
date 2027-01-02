import { aimDir, kickBack, spreadNow, touchDown } from './accuracy.ts'
import { gunOf, STANDING, walk } from './body.ts'
import { ceilingAt } from './collide.ts'
import { BRIEF, crossing } from './collateral.ts'
import { endCinema, launch } from './combat.ts'
import { toss } from './gadgets.ts'
import { handling, stepHand, stow } from './grenades.ts'
import { personOf } from './person.ts'
import { isBlade, isGadget } from './kinds.ts'
import type { CarryId } from './kinds.ts'
import { DASH_GRIP, drop, lunge, stepMelee, striking } from './melee.ts'
import { enterSlide, isLeaping, isSliding, leaveSlide, SLIDE, stepSlide } from './slide.ts'
import type { Actor, Cinema, Controls, World } from './types.ts'
import { approach, clamp, damp, heading, mix, rightOf } from './vec.ts'
import { KNIFE, specOf } from './weapons.ts'

export const idle = (yaw = 0, pitch = 0): Controls => ({
  forward: 0,
  right: 0,
  yaw,
  pitch,
  fire: false,
  aim: false,
  sprint: false,
  crouch: false,
  jump: false,
  reload: false,
  melee: false,
  slow: false,
  hold: false,
  stop: false,
  slot: -1,
  swap: 0,
})

const HOLD = 6
const HOLD_SHARED = 4
const SLOW_SCALE = 0.16
const RUN = 7
const GRIP = 11
const GUNS = KNIFE
export const SLOW_SELF = 0.62
export const AFTERMATH = 2.1
export const LINGER = 1.6
export const lingerOf = (c: Cinema): number => (!c.through ? 0 : c.passed?.length ? BRIEF : LINGER)

export function startReload(w: World, a: Actor): void {
  const g = gunOf(a)
  const spec = specOf(a, g.id)
  if (a.reload >= 0 || g.ammo >= spec.mag || g.reserve <= 0) return
  a.reload = 0
  a.cycle = -1
  w.events.push({ type: 'reload', id: a.id, weapon: g.id, seconds: spec.reload })
}

export function stepGun(w: World, a: Actor, dt: number): void {
  const g = gunOf(a)
  const spec = specOf(a, g.id)
  a.cool -= dt
  a.draw = approach(a.draw, 1, dt / spec.draw)
  a.bloom = damp(a.bloom, 0, 6, dt)
  a.recoil = damp(a.recoil, 0, a.trigger ? 5 : 9, dt)
  if (striking(a)) return
  if (a.cycle >= 0) {
    a.cycle += dt / spec.cycle
    if (a.cycle >= 1) {
      a.cycle = -1
      if (g.ammo === 0) startReload(w, a)
    }
  }
  if (a.reload >= 0) {
    a.reload += dt / spec.reload
    if (a.reload >= 1) {
      const n = Math.min(spec.mag - g.ammo, g.reserve)
      g.ammo += n
      g.reserve -= n
      a.reload = -1
    }
  }
}

export const canFire = (a: Actor): boolean =>
  a.cool <= 0 && a.reload < 0 && a.cycle < 0 && !striking(a) && a.draw > 0.85 && gunOf(a).ammo > 0

export function afterShot(w: World, a: Actor): void {
  const g = gunOf(a)
  const spec = specOf(a, g.id)
  a.cool = spec.interval
  if (spec.cycle > 0) {
    a.cycle = 0
    w.events.push({ type: 'cycle', id: a.id })
  } else if (g.ammo === 0 && !a.human) startReload(w, a)
}

export function setSlow(w: World, on: boolean, a = w.player): void {
  const me = personOf(w, a)
  if (me.slowing === on) return
  me.slowing = on
  w.events.push({ type: 'slow', id: a.id, on })
}

function glide(u: number): number {
  return 0.3 * u + 0.7 * (u - Math.sin(u * Math.PI * 2) / (Math.PI * 2))
}

export function stepHold(w: World, p: Actor, c: Controls, real: number): void {
  const me = personOf(w, p)
  if (c.slow && p.alive && !w.cinema && !w.over) {
    if (me.slowing) setSlow(w, false, p)
    else if (me.charge > 0.15) setSlow(w, true, p)
  }
  if (me.slowing && !w.cinema) {
    me.charge -= real / (w.rules.free ? HOLD_SHARED : HOLD)
    if (me.charge <= 0) {
      me.charge = 0
      setSlow(w, false, p)
    }
  } else if (!me.slowing) me.charge = Math.min(1, me.charge + real / 28)
  me.slow = approach(me.slow, me.slowing ? 1 : 0, real * (me.slowing ? 5 : 3))
}

export function stepTime(w: World, c: Controls, real: number): void {
  const p = w.player
  stepHold(w, p, c, real)
  const eased = w.slow * w.slow * (3 - 2 * w.slow)
  w.scale = mix(1, SLOW_SCALE, eased)
  const cin = w.cinema
  if (!cin) return
  cin.t += real
  if (cin.t > 0.5 && (c.jump || (c.fire && !p.trigger && cin.t > 0.8))) {
    endCinema(w)
    return
  }
  if (cin.phase === 'fly') {
    const b = w.bullets.find((x) => x.id === cin.bullet)
    if (!b) {
      endCinema(w)
      return
    }
    if (crossing(cin)) {
      w.scale = 0.02
      return
    }
    const speed = Math.hypot(b.vel[0], b.vel[1], b.vel[2])
    const u = clamp(cin.t / cin.total, 0, 1)
    const left = Math.hypot(cin.at[0] - b.pos[0], cin.at[1] - b.pos[1], cin.at[2] - b.pos[2])
    const want = cin.length * (1 - glide(u))
    const pace = u >= 1 ? 30 : Math.max(1.5, (left - want) / real)
    w.scale = clamp(pace / speed, 0.0005, 1)
  } else {
    const hold = lingerOf(cin)
    const u = clamp((cin.t - hold - 0.2) / 1.2, 0, 1)
    w.scale = mix(0.25, 0.8, u * u * (3 - 2 * u))
    if (hold) w.scale = mix(0.06, w.scale, clamp((cin.t - hold + 0.15) / 0.45, 0, 1))
    if (cin.t > AFTERMATH + hold) endCinema(w)
  }
}

const tight = (w: World, { crouch, pos: [x, y, z] }: Actor): boolean =>
  crouch > 0 && ceilingAt(w.field, x, y, z) - y < STANDING

export function stepPlayer(w: World, p: Actor, c: Controls, dt: number): void {
  if (!p.alive) return
  const me = personOf(w, p)
  if (w.cinema) {
    p.trigger = c.fire
    leaveSlide(p)
    walk(w, p, 0, 0, 10, dt)
    return
  }
  p.yaw = c.yaw
  p.pitch = clamp(c.pitch, -1.45, 1.45)

  let slot = c.slot
  if (c.swap) slot = (p.slot + c.swap + GUNS) % GUNS
  if (slot >= 0 && slot < p.guns.length && slot !== p.slot) {
    p.slot = slot
    p.reload = -1
    p.cycle = -1
    drop(p)
    stow(p)
    p.draw = 0
    p.cool = 0.2
    w.events.push({ type: 'draw', id: p.id, weapon: gunOf(p).id as CarryId })
  }
  const g = gunOf(p)
  const spec = specOf(p, g.id)
  const blade = isBlade(g.id)
  stepHand(w, p, c, dt)
  if (!handling(p)) stepMelee(w, p, c, dt)
  const busy = striking(p) || handling(p)

  const run = RUN * spec.move
  enterSlide(p, c, run, !busy)
  const sliding = stepSlide(w, p, c, run, dt)
  const moving = Math.hypot(c.forward, c.right)
  const wantsSprint = !sliding && c.sprint && c.forward > 0.3 && !c.aim && !c.fire && !busy && p.grounded
  p.sprint = approach(p.sprint, wantsSprint ? 1 : 0, dt * 5 * (wantsSprint ? mix(1, SLIDE.winded, p.tired) : 1))
  const bend = sliding ? SLIDE.drop : p.low > 0 ? SLIDE.rise : 6
  p.crouch = approach(p.crouch, sliding || (c.crouch && !wantsSprint) || tight(w, p) ? 1 : 0, dt * bend)
  const working = p.cycle > 0.12 && p.cycle < 0.85
  const aiming = c.aim && p.reload < 0 && p.draw > 0.6 && !working && (blade || !busy)
  p.aim = approach(p.aim, aiming ? 1 : 0, dt / spec.aimTime)

  let speed = mix(4.6, RUN, p.sprint) * spec.move
  speed *= mix(1, 0.5, p.crouch) * mix(1, blade ? 1 : g.id === 'sniper' ? 0.45 : 0.62, p.aim)
  if (c.forward < 0) speed *= 0.85
  const f = heading(p.yaw)
  const r = rightOf(p.yaw)
  const k = speed / Math.max(1, moving)
  if (c.jump && p.grounded && (p.crouch < 0.3 || isLeaping(p))) {
    p.vel[1] = 5.6
    p.grounded = false
  }
  const flew = !p.grounded
  const dash = lunge(w, p)
  if (dash) {
    leaveSlide(p)
    walk(w, p, dash[0], dash[1], DASH_GRIP, dt)
  } else if (isSliding(p)) walk(w, p, p.vel[0], p.vel[2], GRIP, dt)
  else
    walk(
      w,
      p,
      (f[0] * c.forward + r[0] * c.right) * k,
      (f[2] * c.forward + r[2] * c.right) * k,
      isLeaping(p) ? SLIDE.flight : GRIP,
      dt,
    )
  if (flew && p.grounded) touchDown(p, spec)

  if (g.id === 'sniper' && p.aim > 0.9 && c.hold && me.breath > 0) me.breath = Math.max(0, me.breath - dt / 4)
  else me.breath = Math.min(1, me.breath + dt / 5)

  stepGun(w, p, dt)
  if (c.reload && !busy) startReload(w, p)
  const pressed = c.fire && !p.trigger
  if (!blade && !busy && c.fire && (spec.auto || pressed)) {
    if (canFire(p) && p.sprint < 0.5) {
      const loose = spreadNow(w, p, spec)
      if (isGadget(g.id)) toss(w, p, g.id, aimDir(p), loose)
      else launch(w, p, aimDir(p), loose)
      afterShot(w, p)
      kickBack(p, spec)
      if (g.ammo === 0 && spec.cycle === 0) startReload(w, p)
    } else if (pressed && g.ammo === 0 && p.reload < 0) {
      w.events.push({ type: 'empty', id: p.id })
      startReload(w, p)
    }
  }
  if (g.ammo === 0 && !busy && p.reload < 0 && p.cycle < 0 && g.reserve > 0 && p.cool < -0.3) startReload(w, p)
  p.trigger = c.fire
}
