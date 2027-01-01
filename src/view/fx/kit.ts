import { Vector3 } from 'three'
import type { Bits } from './bits.ts'
import type { Curls } from './curls.ts'
import type { Debris } from './debris.ts'
import type { Flashes } from './flash.ts'
import type { Glass } from './glass.ts'
import type { Air } from './light.ts'
import type { Marks } from './marks.ts'
import type { Sheets } from './sheets.ts'
import type { Book, Puff, Smoke } from './smoke.ts'
import type { Dice, Rgb } from './util.ts'

export interface Kit {
  air: Air
  dice: Dice
  smoke: Smoke
  blast: Smoke
  bits: Bits
  flashes: Flashes
  sheets: Sheets
  marks: Marks
  debris: Debris
  glass: Glass
  curls: Curls
}

export const WHITE: Rgb = [1, 1, 1]

const t1 = new Vector3()
const t2 = new Vector3()
const out = new Vector3()

export function cone(dice: Dice, axis: Vector3, spread: number): Vector3 {
  if (Math.abs(axis.y) < 0.95) t1.set(0, 1, 0)
  else t1.set(1, 0, 0)
  t1.cross(axis).normalize()
  t2.crossVectors(axis, t1)
  const a = dice.next() * Math.PI * 2
  const r = Math.tan(Math.min(1.45, spread * Math.sqrt(dice.next())))
  return out
    .copy(axis)
    .addScaledVector(t1, Math.cos(a) * r)
    .addScaledVector(t2, Math.sin(a) * r)
    .normalize()
}

export function ball(dice: Dice): Vector3 {
  const z = dice.signed()
  const a = dice.next() * Math.PI * 2
  const r = Math.sqrt(1 - z * z)
  return out.set(r * Math.cos(a), z, r * Math.sin(a))
}

function puff(
  s: Smoke,
  kind: Book,
  at: Vector3,
  v: Vector3,
  speed: number,
  life: number,
  s0: number,
  s1: number,
  solid: number,
  tint: Rgb,
): Puff {
  const p = s.begin(kind, at.x, at.y, at.z)
  p.vx = v.x * speed
  p.vy = v.y * speed
  p.vz = v.z * speed
  p.life = life
  p.s0 = s0
  p.s1 = s1
  p.solid = solid
  p.tint = tint
  return p
}

function aim(p: Puff, d: Vector3, mode = 1): Puff {
  p.mode = mode
  p.dx = d.x
  p.dy = d.y
  p.dz = d.z
  return p
}

interface Spray {
  kind: number
  count: number
  spread: number
  slow: number
  fast: number
  life: number
  width: number
  drag: number
  fall: number
  tail: number
  power: number
  tint: Rgb
}

type Row = [number, number, number, number, number, number, number, number, number, number]
export const shower = (kind: number, r: Row, tint: Rgb = WHITE): Spray => ({
  kind,
  count: r[0],
  spread: r[1],
  slow: r[2],
  fast: r[3],
  life: r[4],
  width: r[5],
  drag: r[6],
  fall: r[7],
  tail: r[8],
  power: r[9],
  tint,
})

export function spray(k: Kit, at: Vector3, axis: Vector3 | null, s: Spray, scale = 1, wait = 0): void {
  const d = k.dice
  const n = d.count(s.count * scale)
  for (let i = 0; i < n; i++) {
    const v = axis ? cone(d, axis, s.spread) : ball(d)
    const f = d.next()
    const sp = s.slow + (s.fast - s.slow) * (s.kind === 0 ? f * f : f)
    const w = s.width * (0.5 + d.next() * d.next() * 1.6)
    k.bits.add(
      s.kind,
      at.x,
      at.y,
      at.z,
      v.x * sp,
      v.y * sp,
      v.z * sp,
      s.life * d.range(0.45, 1.3),
      w,
      s.drag,
      s.fall,
      s.tail,
      s.power * d.range(0.75, 1.1),
      s.tint,
      wait,
    )
  }
}

export interface Cloud {
  kind: Book
  speed: [number, number]
  life: [number, number]
  s0: number
  s1: number
  solid: number
  tint: Rgb
  drag?: number
  grow?: number
  lift?: number
  long?: number
  near?: number
  spin?: number
  heat?: number
  mode?: number
  from?: number
}

export function cloud(k: Kit, s: Smoke, c: Cloud, at: Vector3, v: Vector3, scale = 1, wait = 0): Puff {
  const d = k.dice
  const p = puff(
    s,
    c.kind,
    at,
    v,
    d.range(c.speed[0], c.speed[1]) * scale,
    d.range(c.life[0], c.life[1]),
    c.s0 * scale,
    c.s1 * scale * d.range(0.8, 1.2),
    c.solid,
    c.tint,
  )
  p.drag = c.drag ?? 3
  p.grow = c.grow ?? 2.6
  p.lift = c.lift ?? 0
  p.long = c.long ?? 1
  p.near = c.near ?? 0.2 * scale
  p.spin = c.spin ?? 0.3
  p.heat = c.heat ?? 0
  p.from = c.from ?? 0
  p.wait = wait
  p.shade = d.range(0.9, 1.1)
  if (c.mode) aim(p, v, c.mode)
  return p
}
