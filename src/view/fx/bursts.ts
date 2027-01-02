import { Vector3 } from 'three'
import type { WeaponId } from '../../sim/kinds.ts'
import type { Pane, Vec3 } from '../../sim/level.ts'
import { EMBER, GLINT, GRIT, SPARK, WATER } from './bits.ts'
import { CORE, HALO, RIPPLE, SHOCK, STAR, TONGUE, WAVE } from './flash.ts'
import { ball, cloud, cone, shower, spray, WHITE } from './kit.ts'
import type { Cloud, Kit } from './kit.ts'
import { MARK } from './marks.ts'
import { BURST, FLAME, ROLL, WISP } from './smoke.ts'
import { clamp } from './util.ts'
import type { Rgb } from './util.ts'

type Gun = [flash: number, reach: number, light: number, smoke: number, life: number]
const GUNS: Record<WeaponId, Gun> = {
  pistol: [0.1, 0.2, 10, 0.6, 0.044],
  carbine: [0.15, 0.36, 16, 1, 0.046],
  repeater: [0.13, 0.3, 15, 0.85, 0.04],
  sniper: [0.22, 0.6, 30, 1.8, 0.058],
  heavy: [0.22, 0.55, 28, 1.2, 0.05],
}
const CANNON: Gun = [0.21, 0.56, 34, 2, 0.05]

const FIRE: Rgb = [1, 0.9, 0.8]
const BLAZE: Rgb = [1, 0.8, 0.58]
const GUNSMOKE: Rgb = [0.7, 0.72, 0.76]
const SOOT: Rgb = [0.045, 0.043, 0.042]
const ASH: Rgb = [0.09, 0.085, 0.08]
const DUST: Rgb = [0.36, 0.32, 0.28]
const CHAR: Rgb = [0.08, 0.07, 0.065]
const WARM: Rgb = [1, 0.5, 0.2]

const at = new Vector3()
const dir = new Vector3()
const o = new Vector3()
const v = new Vector3()
const side = new Vector3()
const other = new Vector3()
const UP = new Vector3(0, 1, 0)

const POWDER = shower(SPARK, [6, 0.25, 6, 22, 0.12, 0.0025, 6, 4, 0.012, 0.95])
const EMBERS = shower(EMBER, [50, 1.2, 3, 16, 2.2, 0.008, 1.6, 2.5, 0.022, 0.9])
const BLASTSPARKS = shower(SPARK, [130, 1.25, 8, 44, 0.9, 0.009, 1.8, 9.8, 0.028, 1.15])
const CLODS = shower(GRIT, [80, 1.2, 4, 18, 2.2, 0.015, 0.8, 9.8, 0.02, 1], [0.12, 0.1, 0.08])
const STEP = shower(WATER, [30, 1, 0.8, 2.8, 0.8, 0.004, 1, 9.8, 0.02, 1])
const CLASH = shower(SPARK, [120, 0, 2, 18, 0.6, 0.004, 3.5, 6, 0.035, 0.95])
const CLASH2 = shower(EMBER, [30, 0, 0.5, 4, 1.4, 0.004, 2, 3, 0.02, 0.95])
const GLITTER = shower(GLINT, [110, 0.9, 1, 7, 1.6, 0.0035, 1.6, 7, 0, 0.8], [0.85, 0.95, 1])

const GUNJET: Cloud = {
  kind: BURST,
  speed: [1.5, 2.5],
  life: [0.4, 0.6],
  s0: 0.18,
  s1: 0.42,
  solid: 0.18,
  tint: GUNSMOKE,
  drag: 7,
  grow: 6,
  long: 1.5,
  mode: 1,
  from: 3,
  near: 0.05,
}
const GUNWISP: Cloud = {
  kind: WISP,
  speed: [0.6, 1.6],
  life: [0.8, 1.4],
  s0: 0.05,
  s1: 0.26,
  solid: 0.12,
  tint: GUNSMOKE,
  drag: 3.5,
  lift: 0.3,
  spin: 1.8,
  near: 0.03,
  long: 1.3,
  from: 4,
}
const FIREBALL: Cloud = {
  kind: FLAME,
  speed: [2, 4],
  life: [1.2, 1.9],
  s0: 0.8,
  s1: 2.1,
  solid: 1,
  tint: SOOT,
  drag: 4,
  grow: 7,
  lift: 1.5,
  near: 0.6,
  mode: 1,
  heat: 1.1,
}
const FIRECORE: Cloud = {
  kind: WISP,
  speed: [1.5, 3.5],
  life: [1.4, 2.2],
  s0: 0.6,
  s1: 1.5,
  solid: 1,
  tint: SOOT,
  drag: 3.5,
  grow: 6,
  lift: 2.2,
  spin: 1.2,
  near: 0.6,
  heat: 0.95,
}
const BILLOW: Cloud = {
  kind: WISP,
  speed: [1.2, 2.6],
  life: [2.8, 4.2],
  s0: 0.8,
  s1: 2.1,
  solid: 0.9,
  tint: SOOT,
  drag: 1.8,
  lift: 1.6,
  spin: 0.5,
  near: 0.8,
  from: 2,
}
const SKIRT: Cloud = {
  kind: ROLL,
  speed: [4.5, 6.5],
  life: [1.4, 2.2],
  s0: 0.5,
  s1: 1.25,
  solid: 0.62,
  tint: DUST,
  drag: 2.6,
  grow: 4,
  near: 0.5,
  long: 1.5,
  mode: 2,
}
const SKIRTHAZE: Cloud = {
  kind: WISP,
  speed: [2.5, 4],
  life: [1.5, 2.4],
  s0: 0.4,
  s1: 1.1,
  solid: 0.22,
  tint: DUST,
  drag: 2.5,
  lift: 0.2,
  near: 0.6,
}
const TRAILPUFF: Cloud = {
  kind: WISP,
  speed: [0.2, 0.4],
  life: [0.8, 1.3],
  s0: 0.12,
  s1: 0.5,
  solid: 0.45,
  tint: ASH,
  lift: 0.3,
}
const STACK: Cloud = {
  kind: WISP,
  speed: [1, 1.6],
  life: [3, 4.2],
  s0: 0.5,
  s1: 1.6,
  solid: 0.8,
  tint: SOOT,
  drag: 0.7,
  lift: 1.6,
  spin: 0.6,
  grow: 1.8,
  near: 0.6,
}
const LICK: Cloud = {
  kind: FLAME,
  speed: [1, 1.5],
  life: [0.6, 0.9],
  s0: 0.3,
  s1: 0.9,
  solid: 0.8,
  tint: SOOT,
  lift: 2,
  near: 0.3,
  mode: 1,
  heat: 1,
}
const PUFF: Cloud = {
  kind: WISP,
  speed: [1, 1.6],
  life: [1, 1.5],
  s0: 0.06,
  s1: 0.4,
  solid: 0.18,
  tint: GUNSMOKE,
  drag: 4,
  lift: 0.2,
}

function sideways(): void {
  side.crossVectors(dir, UP)
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
  side.normalize()
}

export function muzzle(k: Kit, weapon: WeaponId, pos: Vec3, travel: Vec3, own: boolean): void {
  const cannon = own && weapon === 'pistol'
  const [flash, reach0, light, smoke, life0] = cannon ? CANNON : GUNS[weapon]
  const d = k.dice
  at.set(pos[0], pos[1], pos[2])
  dir.set(travel[0], travel[1], travel[2]).normalize()
  const slow = k.air.slow
  const scale = (cannon ? 0.9 : own ? 0.75 : 1.15 - slow * 0.4) * d.range(0.8, 1.2)
  const power = cannon ? 1 : own ? 1.1 : 1.5
  const flame = cannon ? BLAZE : FIRE
  const life = life0 * d.range(0.85, 1.2) * (1 - 0.6 * slow)
  const size = flash * scale
  const reach = reach0 * scale * d.range(0.8, 1.25)
  const near = own ? 0.05 : 0.3
  const tongue = (w: Vector3, len: number, wide: number, gain: number): void =>
    k.flashes.add(TONGUE, at.x, at.y, at.z, w.x * len, w.y * len, w.z * len, life, wide, wide * 1.25, gain, flame, near)
  o.copy(at).addScaledVector(dir, size * 0.3)
  k.flashes.add(STAR, o.x, o.y, o.z, dir.x, dir.y, dir.z, life, size, size * 1.2, power, flame, near)
  tongue(dir, reach, size * 0.6, power)
  sideways()
  if (weapon === 'sniper' || weapon === 'heavy')
    for (const sgn of [-1, 1])
      tongue(
        v.copy(side).multiplyScalar(sgn).addScaledVector(dir, 0.35).normalize(),
        reach * 0.5,
        size * 0.4,
        power * 0.8,
      )
  if (cannon) {
    other.crossVectors(side, dir)
    for (const sgn of [-1, 1])
      tongue(
        v.copy(side).multiplyScalar(sgn).addScaledVector(other, 0.7).addScaledVector(dir, 0.6).normalize(),
        reach * 0.4,
        size * 0.35,
        power * 0.7,
      )
    k.flashes.add(CORE, o.x, o.y, o.z, 0, 1, 0, life * 0.8, size * 0.28, size * 0.4, power * 0.45, BLAZE, near)
    k.flashes.add(HALO, o.x, o.y, o.z, 0, 1, 0, life, size * 1.5, size * 2, 0.1, WARM, near)
  }
  if (!own) k.flashes.add(HALO, o.x, o.y, o.z, 0, 1, 0, life, size * 2, size * 2.5, 0.14, WARM, 0.3)
  o.copy(at).addScaledVector(dir, 0.35)
  const fade = (cannon ? 28 : 45) + slow * 40
  k.air.flash(o.x, o.y + 0.05, o.z, 1, 0.6, 0.3, light * (own ? 0.7 : 1), 10 + light * 0.3, fade)

  const floor = k.air.ground.floor(at.x, at.y, at.z)
  k.bits.floor = floor
  k.bits.lit = 1
  spray(k, at, dir, POWDER, smoke * (own ? 0.6 : 1))

  const S = k.smoke
  S.site(at.x, at.y, at.z, floor)
  const m = (0.5 + smoke * 0.5) * (cannon ? 0.85 : own ? 0.7 : 1)
  const thick = (cannon ? 0.7 : own ? 0.42 : 0.48) * (1 - slow * 0.5)
  if (weapon !== 'sniper' && !cannon && d.next() < 0.5) return
  const drift = other.copy(dir)
  if (own) drift.multiplyScalar(0.55).addScaledVector(side, 0.6).addScaledVector(UP, 0.25).normalize()
  const jet = cloud(k, S, GUNJET, cannon ? o.copy(at).addScaledVector(drift, 0.2) : at, drift, m)
  jet.solid *= thick
  S.emit()
  const count = 1 + Math.round(smoke)
  for (let i = 0; i < count; i++) {
    o.copy(at).addScaledVector(drift, (cannon ? 0.2 : 0.05) + (i / count) * 0.6 * m)
    v.copy(drift).addScaledVector(side, own ? d.range(0.1, 0.8) : d.signed() * 0.4)
    v.y += d.range(own ? 0.3 : 0, own ? 0.9 : 0.5)
    const wisp = cloud(k, S, GUNWISP, o, v.normalize(), m, i * 0.03)
    wisp.solid *= thick
    if (cannon) {
      wisp.lift = 0.8
      wisp.life *= 0.8
    }
    S.emit()
  }
  for (let i = 0; i < (cannon ? 2 : 1); i++) {
    v.copy(dir).multiplyScalar(1.2 * m)
    k.curls.add(
      at.x,
      at.y,
      at.z,
      v.x + d.signed() * 0.2,
      v.y + 0.2,
      v.z + d.signed() * 0.2,
      d.range(1, 1.6),
      m,
      0.5 * Math.min(thick, 1.2),
    )
  }
}

interface Burner {
  x: number
  y: number
  z: number
  r: number
  floor: number
  left: number
  next: number
  flame: number
}

const BURN = 4.5

export class Blasts {
  private readonly list: Burner[] = []
  private turn = 0
  private readonly k: Kit

  constructor(k: Kit) {
    this.k = k
    for (let i = 0; i < 6; i++) this.list.push({ x: 0, y: 0, z: 0, r: 0, floor: 0, left: 0, next: 0, flame: 0 })
  }

  explode(pos: Vec3, radius: number): void {
    const k = this.k
    const d = k.dice
    const R = clamp(radius || 5, 1.5, 14)
    const F = clamp(R * 0.38, 0.9, 4)
    const floor = k.air.ground.floor(pos[0], pos[1] + 0.2, pos[2])
    const grounded = pos[1] - floor < R * 0.6
    at.set(pos[0], Math.max(pos[1], floor + F * 0.5), pos[2])
    const S = k.blast
    S.site(at.x, at.y + 1, at.z, floor)
    k.bits.floor = floor
    k.bits.lit = 1

    k.flashes.add(CORE, at.x, at.y, at.z, 0, 1, 0, 0.1, F * 1.1, F * 2.1, 1.5, FIRE, F)
    k.flashes.add(HALO, at.x, at.y, at.z, 0, 1, 0, 0.3, F * 3, F * 5, 0.28, WARM, F)
    k.flashes.add(SHOCK, at.x, at.y, at.z, 0, 1, 0, 0.45, F * 0.5, R * 1.8, 1, [0.4, 0.36, 0.32], F)
    k.air.flash(at.x, at.y + F * 1.4, at.z, 1, 0.6, 0.3, 120 * F, R * 6, 5, 0.05, 0.25)

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283 + d.signed() * 0.3
      v.set(Math.cos(a), d.range(0.1, 1.4), Math.sin(a)).normalize()
      if (i === 0) v.copy(UP)
      o.copy(at).addScaledVector(v, F * 0.1)
      cloud(k, S, FIREBALL, o, v, F, i * 0.01).heat *= d.range(0.85, 1.2)
      S.emit()
    }
    for (let i = 0; i < 12; i++) {
      v.copy(ball(d))
      v.y = Math.abs(v.y) * 1.2 + 0.2
      o.copy(at).addScaledVector(v.normalize(), F * 0.35)
      cloud(k, S, FIRECORE, o, v, F, d.range(0, 0.15)).heat *= d.range(0.7, 1.2)
      S.emit()
    }
    for (let i = 0; i < 14; i++) {
      v.copy(ball(d))
      v.y = Math.abs(v.y) + 0.35
      o.copy(at).addScaledVector(v.normalize(), F * (i < 5 ? 0.8 : 0.5))
      const p = cloud(k, S, BILLOW, o, v, F, i < 5 ? d.range(0.08, 0.2) : d.range(0.25, 0.75))
      if (i % 3 === 0) p.tint = ASH
      p.lift *= d.range(0.7, 1.3)
      S.emit()
    }

    if (grounded) {
      k.marks.add(MARK.scorch, at.x, floor, at.z, 0, 1, 0, F * 1.9, WHITE, 1, 0.25)
      k.flashes.add(WAVE, at.x, floor + 0.15, at.z, 0, 1, 0, 0.6, F, R * 2, 0.8, [0.3, 0.26, 0.22], 0)
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * 6.283 + d.signed() * 0.2
        v.set(Math.cos(a), 0, Math.sin(a))
        o.set(at.x + v.x * F * 0.6, floor, at.z + v.z * F * 0.6)
        cloud(k, S, SKIRT, o, v, F, 0.03)
        S.emit()
        if (i % 2) continue
        o.y = floor + 0.4
        cloud(k, S, SKIRTHAZE, o, v, F, 0.12)
        S.emit()
      }
    }

    const amount = clamp(F / 2, 0.6, 1.6)
    spray(k, at, UP, BLASTSPARKS, amount)
    spray(k, at, UP, EMBERS, amount)
    spray(k, at, UP, CLODS, amount)
    for (let i = 0; i < 40 * amount; i++) {
      v.copy(cone(d, UP, 1.2)).multiplyScalar(d.range(5, 16))
      const f = d.next()
      const wood = i % 4 === 0
      const size = wood ? 0.1 + f * 0.1 : 0.025 + f * f * 0.07
      k.debris.throw(wood, at.x, at.y, at.z, v.x, v.y + 2, v.z, size, i % 3 ? CHAR : [0.25, 0.22, 0.2], floor, 10)
    }
    for (let i = 0; i < 11; i++) {
      v.copy(cone(d, UP, 1.05)).multiplyScalar(d.range(3.5, 9))
      const size = d.range(0.1, 0.22) * Math.sqrt(amount)
      o.copy(at).addScaledVector(v, 0.06)
      k.debris.throw(i % 4 === 1, o.x, o.y, o.z, v.x, v.y + 2.5, v.z, size, i % 2 ? CHAR : [0.3, 0.27, 0.24], floor, 11)
    }
    for (let i = 0; i < 5; i++) {
      v.copy(cone(d, UP, 1.1)).multiplyScalar(d.range(9, 15))
      for (let j = 1; j < 10; j++) {
        const t = j * 0.055
        const e = (1 - Math.exp(-0.8 * t)) / 0.8
        o.set(at.x + v.x * e, at.y + v.y * e - (9.8 * (t - e)) / 0.8, at.z + v.z * e)
        if (o.y < floor) break
        cloud(k, S, TRAILPUFF, o, UP, 0.7 + j * 0.08, t)
        S.emit()
      }
      k.bits.add(SPARK, at.x, at.y, at.z, v.x, v.y, v.z, 0.8, 0.03, 0.8, 9.8, 0.05, 1.05, WHITE)
    }

    const b = this.list[this.turn++ % this.list.length]
    b.x = at.x
    b.y = grounded ? floor + 0.3 : at.y
    b.z = at.z
    b.r = F
    b.floor = floor
    b.left = BURN
    b.next = 0.3
    b.flame = grounded ? 2.5 : 0
  }

  update(dt: number): void {
    const k = this.k
    const d = k.dice
    const S = k.blast
    for (const b of this.list) {
      if (b.left <= 0) continue
      b.left -= dt
      b.flame -= dt
      b.next -= dt
      if (b.next > 0) continue
      b.next = 0.16
      S.site(b.x, b.y + 1.5, b.z, b.floor)
      o.set(b.x + d.signed() * b.r * 0.3, b.y + 0.3, b.z + d.signed() * b.r * 0.3)
      v.set(d.signed() * 0.4, 1, d.signed() * 0.4).normalize()
      const p = cloud(k, S, STACK, o, v, b.r)
      p.solid *= 0.35 + 0.65 * clamp(b.left / BURN)
      p.shade = d.range(0.8, 1.6)
      S.emit()
      if (b.flame <= 0) continue
      const f = clamp(b.flame / 2.5)
      o.set(b.x + d.signed() * b.r * 0.35, b.y, b.z + d.signed() * b.r * 0.35)
      cloud(k, S, LICK, o, UP, b.r * (0.5 + 0.5 * f)).heat = 0.6 + 0.6 * f
      S.emit()
      k.air.flash(b.x, b.y + 1, b.z, 1, 0.45, 0.15, 30 * f * b.r, 14, 4, 0.1, 0.4)
      k.bits.floor = b.floor
      for (let i = 0; i < 2; i++)
        k.bits.add(
          EMBER,
          o.x,
          o.y + 0.5,
          o.z,
          d.signed(),
          d.range(2, 5),
          d.signed(),
          d.range(1.5, 3),
          0.01,
          0.8,
          -0.5,
          0.03,
          0.9,
          WHITE,
        )
    }
  }

  clear(): void {
    for (const b of this.list) b.left = 0
  }
}

export function footSplash(k: Kit, pos: Vec3, power: number): void {
  const s = clamp(power || 1, 0.2, 3)
  const d = k.dice
  at.set(pos[0], pos[1], pos[2])
  k.bits.floor = at.y
  const lit = (k.bits.lit = k.air.sunlit(at.x, at.y + 0.1, at.z))
  o.copy(at).y += 0.02
  spray(k, o, UP, STEP, s)
  for (let i = 0; i < 2; i++) {
    const a = d.next() * 6.283
    k.sheets.add(
      false,
      at.x,
      at.y,
      at.z,
      Math.cos(a) * 0.6,
      1,
      Math.sin(a) * 0.6,
      1.8 * Math.sqrt(s),
      1.2,
      -1,
      0.6,
      0.8,
      at.y,
      lit,
    )
  }
  k.flashes.add(RIPPLE, at.x, at.y + 0.012, at.z, 0, 1, 0, 1.4, 0.12, 0.7 + 0.3 * s, 0.8, WHITE, 0, 0, lit)
  k.flashes.add(RIPPLE, at.x, at.y + 0.012, at.z, 0, 1, 0, 1.2, 0.08, 0.5 + 0.2 * s, 0.5, WHITE, 0, 0.2, lit)
}

export function clash(k: Kit, pos: Vec3): void {
  const d = k.dice
  at.set(pos[0], pos[1], pos[2])
  const floor = k.air.ground.floor(at.x, at.y, at.z)
  k.bits.floor = floor
  k.bits.lit = 1
  k.flashes.add(CORE, at.x, at.y, at.z, 0, 1, 0, 0.08, 0.15, 0.4, 1.8, [1, 0.95, 0.9], 0.1)
  k.flashes.add(HALO, at.x, at.y, at.z, 0, 1, 0, 0.2, 0.8, 1.4, 0.5, [1, 0.65, 0.4], 0.1)
  k.flashes.add(SHOCK, at.x, at.y, at.z, 0, 1, 0, 0.3, 0.1, 1.4, 1.2, [0.55, 0.75, 0.85], 0.1)
  dir.subVectors(at, k.air.eye).normalize()
  sideways()
  other.crossVectors(side, UP)
  spray(k, at, null, CLASH)
  spray(k, at, null, CLASH2)
  for (let i = 0; i < 70; i++) {
    const a = d.next() * 6.283
    v.set(0, Math.cos(a), 0)
      .addScaledVector(other, Math.sin(a))
      .addScaledVector(side, d.signed() * 0.15)
    v.multiplyScalar(d.range(5, 12))
    k.bits.add(SPARK, at.x, at.y, at.z, v.x, v.y, v.z, d.range(0.15, 0.5), 0.0035, 4, 5, 0.035, 1, WHITE)
  }
  for (let i = 0; i < 10; i++) {
    v.copy(ball(d)).multiplyScalar(d.range(2, 7))
    k.debris.throw(false, at.x, at.y, at.z, v.x, v.y, v.z, d.range(0.003, 0.007), [0.8, 0.45, 0.25], floor, 3)
  }
  k.air.flash(at.x, at.y, at.z, 1, 0.72, 0.45, 40, 14, 18)
  k.smoke.site(at.x, at.y, at.z, floor)
  for (let i = 0; i < 3; i++) {
    cloud(k, k.smoke, PUFF, at, ball(d))
    k.smoke.emit()
  }
}

export function shatter(k: Kit, pane: Pane, pos: Vec3, travel: Vec3): void {
  const d = k.dice
  k.glass.shatter(pane, pos, travel)
  at.set(pos[0], pos[1], pos[2])
  dir.set(travel[0], travel[1], travel[2]).normalize()
  const floor = k.air.ground.floor(at.x + dir.x * 0.5, at.y, at.z + dir.z * 0.5)
  k.bits.floor = floor
  const before = k.air.sunlit(at.x - dir.x * 0.2, at.y, at.z - dir.z * 0.2)
  const after = k.air.sunlit(at.x + dir.x * 0.2, at.y, at.z + dir.z * 0.2)
  k.bits.lit = Math.max(0.4, before, after)
  spray(k, at, dir, GLITTER)
  const cos = Math.cos(pane.yaw)
  const sin = Math.sin(pane.yaw)
  const n = Math.round(clamp(pane.w * pane.h * 60, 40, 240))
  for (let i = 0; i < n; i++) {
    const lx = d.signed() * pane.w * 0.5
    o.set(pane.c[0] + lx * cos, pane.c[1] + d.signed() * pane.h * 0.5, pane.c[2] - lx * sin)
    v.copy(dir).multiplyScalar(d.range(0.3, 2.5)).addScaledVector(ball(d), 0.5)
    const life = d.range(0.8, 1.8)
    k.bits.add(
      GLINT,
      o.x,
      o.y,
      o.z,
      v.x,
      v.y,
      v.z,
      life,
      d.range(0.002, 0.005),
      1.2,
      8,
      0,
      1,
      GLITTER.tint,
      d.next() * 0.1,
    )
  }
  k.smoke.site(at.x, at.y, at.z, floor)
  cloud(k, k.smoke, PUFF, at, dir, 1.4).solid = 0.15
  k.smoke.emit()
}
