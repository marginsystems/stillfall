import { Vector3 } from 'three'
import type { Surface, Vec3 } from '../../sim/level.ts'
import { BLOOD, GLINT, GRIT, SPARK, WATER } from './bits.ts'
import { CORE, RIPPLE } from './flash.ts'
import { cloud, cone, shower, spray, WHITE } from './kit.ts'
import type { Cloud, Kit } from './kit.ts'
import { MARK } from './marks.ts'
import { JET } from './sheets.ts'
import { BURST, WISP } from './smoke.ts'
import type { Puff } from './smoke.ts'
import { clamp } from './util.ts'
import type { Rgb } from './util.ts'

interface Stuff {
  dust: Rgb
  chip: Rgb
  mark: number
  stain: Rgb
  size: number
  amount: number
  sparks: number
}

const stuff = (
  dust: Rgb,
  chip: Rgb,
  mark: number,
  stain: Rgb,
  size: number,
  amount: number,
  sparks: number,
): Stuff => ({
  dust,
  chip,
  mark,
  stain,
  size,
  amount,
  sparks,
})

export const MASONRY: Partial<Record<Surface, Stuff>> = {
  concrete: stuff([0.72, 0.68, 0.62], [0.4, 0.38, 0.35], MARK.concrete, [1, 0.97, 0.93], 0.11, 1, 0.15),
  plaster: stuff([0.85, 0.82, 0.77], [0.72, 0.68, 0.62], MARK.plaster, [1, 0.97, 0.92], 0.12, 1.2, 0),
  brick: stuff([0.62, 0.4, 0.3], [0.42, 0.18, 0.11], MARK.brick, [1.1, 0.9, 0.8], 0.11, 1, 0.1),
  stone: stuff([0.66, 0.64, 0.6], [0.34, 0.33, 0.31], MARK.concrete2, WHITE, 0.09, 0.8, 0.5),
}

const SPARKS = shower(SPARK, [30, 0.85, 3, 14, 0.55, 0.0055, 2.6, 9.8, 0.03, 1.05])
const SLAG = shower(SPARK, [8, 1.1, 1.5, 6, 1.2, 0.007, 1.2, 9.8, 0.025, 1])
const GLINTS = shower(GLINT, [30, 0.8, 1, 7, 1.1, 0.004, 1.5, 9.8, 0, 1], [0.85, 0.95, 1])
const DROPS = shower(WATER, [70, 0.3, 2, 7, 1.4, 0.005, 1.2, 9.8, 0.025, 1])
const CROWN = shower(WATER, [50, 1.1, 1.2, 3.5, 1, 0.0045, 1.2, 9.8, 0.025, 1])
const GORE = shower(BLOOD, [12, 0.35, 1, 3.5, 0.5, 0.0038, 3, 9.8, 0.01, 0.9], [0.12, 0.012, 0.01])
const FINE = shower(BLOOD, [30, 0.5, 0.6, 3.5, 0.5, 0.0019, 3, 9.8, 0.01, 0.9], [0.12, 0.012, 0.01])
const CLOSE = 3
const grit = shower(GRIT, [30, 0.7, 1.5, 9, 1.2, 0.0045, 1.8, 9.8, 0.015, 1])

const HOT: Rgb = [1, 0.7, 0.45]
const SMOKY: Rgb = [0.55, 0.55, 0.57]
const MIST: Rgb = [0.85, 0.92, 1]
const RED: Rgb = [0.05, 0.007, 0.006]
const SAWDUST: Rgb = [0.52, 0.42, 0.3]
const SAND: Rgb = [0.66, 0.56, 0.42]
const EARTH: Rgb = [0.3, 0.26, 0.22]

const BURSTING: Cloud = {
  kind: BURST,
  speed: [0.3, 0.6],
  life: [0.5, 0.75],
  s0: 0.26,
  s1: 0.62,
  solid: 0.85,
  tint: WHITE,
  grow: 6,
  drag: 5,
  near: 0.3,
  long: 1.2,
  mode: 1,
}
const JETTING: Cloud = {
  kind: BURST,
  speed: [1, 2.4],
  life: [0.4, 0.65],
  s0: 0.16,
  s1: 0.42,
  solid: 0.6,
  tint: WHITE,
  grow: 6,
  drag: 6,
  near: 0.25,
  long: 1.6,
  mode: 1,
}
const HANGING: Cloud = {
  kind: WISP,
  speed: [0.5, 1.4],
  life: [0.8, 1.3],
  s0: 0.1,
  s1: 0.42,
  solid: 0.32,
  tint: WHITE,
  drag: 3,
  lift: -0.04,
  near: 0.25,
}
const SIFTING: Cloud = {
  kind: WISP,
  speed: [0.6, 1],
  life: [0.9, 1.2],
  s0: 0.08,
  s1: 0.25,
  solid: 0.25,
  tint: WHITE,
  drag: 1.5,
  lift: -0.5,
}
const WISPY: Cloud = {
  kind: WISP,
  speed: [0.8, 1.4],
  life: [0.8, 1.3],
  s0: 0.06,
  s1: 0.3,
  solid: 0.22,
  tint: SMOKY,
  drag: 4,
  lift: 0.25,
}
const SPOUT: Cloud = {
  kind: BURST,
  speed: [1, 2.6],
  life: [0.6, 0.95],
  s0: 0.3,
  s1: 0.85,
  solid: 0.8,
  tint: EARTH,
  grow: 6,
  drag: 5,
  lift: -0.3,
  long: 1.7,
  mode: 1,
}
const COLUMN: Cloud = {
  kind: BURST,
  speed: [0.5, 1],
  life: [0.6, 0.8],
  s0: 0.25,
  s1: 0.7,
  solid: 0.22,
  tint: MIST,
  grow: 6,
  drag: 5,
  long: 2,
  mode: 1,
}
const SPRAYMIST: Cloud = {
  kind: WISP,
  speed: [1, 2.5],
  life: [0.8, 1.3],
  s0: 0.12,
  s1: 0.4,
  solid: 0.2,
  tint: MIST,
  drag: 4,
  lift: -0.3,
}
const BLEED: Cloud = {
  kind: BURST,
  speed: [0.6, 1.2],
  life: [0.2, 0.32],
  s0: 0.07,
  s1: 0.2,
  solid: 0.55,
  tint: RED,
  grow: 6,
  drag: 7,
  near: 0.3,
  mode: 1,
  long: 1.3,
}
const HAZE: Cloud = {
  kind: WISP,
  speed: [0.6, 1.2],
  life: [0.3, 0.5],
  s0: 0.05,
  s1: 0.15,
  solid: 0.22,
  tint: RED,
  drag: 4,
  lift: -0.2,
  near: 0.3,
}

const at = new Vector3()
const n = new Vector3()
const dir = new Vector3()
const refl = new Vector3()
const out = new Vector3()
const o = new Vector3()
const tmp = new Vector3()

function emit(k: Kit, c: Cloud, from: Vector3, v: Vector3, s: number, tint?: Rgb, amount = 1, wait = 0): void {
  const p: Puff = cloud(k, k.smoke, c, from, v, s, wait)
  if (tint) p.tint = tint
  p.rush = c === BLEED || (c === HAZE && !tint) ? 1 : 0
  p.solid = Math.min(1, p.solid * amount)
  p.floor = k.bits.floor
  if (n.y < 0.7 && c !== BLEED && c !== HAZE) {
    p.wx = n.x
    p.wy = n.y
    p.wz = n.z
  }
  k.smoke.emit()
}

function chips(k: Kit, wood: boolean, count: number, speed: number, size: number, tint: Rgb, spread: number): void {
  const d = k.dice
  const m = d.count(count)
  for (let i = 0; i < m; i++) {
    const v = cone(d, out, spread)
    const s = speed * d.range(0.3, 1.2)
    const f = d.next()
    k.debris.throw(wood, o.x, o.y, o.z, v.x * s, v.y * s + 0.8, v.z * s, size * (0.4 + f * f * 1.4), tint, k.bits.floor)
  }
}

function dust(k: Kit, tint: Rgb, count: number, fast: number, spread: number, s: number): void {
  grit.tint = tint
  grit.count = count
  grit.fast = fast
  grit.spread = spread
  spray(k, o, out, grit, s)
}

function plume(k: Kit, s: number, tint: Rgb, amount: number): void {
  const d = k.dice
  emit(k, BURSTING, o, out, s, tint, amount)
  for (let i = 0; i < 2; i++) emit(k, JETTING, o, cone(d, out, 0.5), s, tint, amount)
  for (let i = 0; i < 2; i++) emit(k, HANGING, o, cone(d, out, 0.9), s, tint, amount, 0.02 + i * 0.04)
  if (n.y < 0.5) emit(k, SIFTING, o, tmp.set(n.x * 0.3, -1, n.z * 0.3).normalize(), s, tint, amount, 0.1)
}

export function impact(k: Kit, pos: Vec3, normal: Vec3, travel: Vec3, surface: Surface, power: number): void {
  const d = k.dice
  const pw = clamp(power || 1, 0.3, 4)
  const s = Math.sqrt(pw) * 1.15
  at.set(pos[0], pos[1], pos[2])
  if (surface === 'flesh' || surface === 'armor') {
    const e = k.air.eye
    const below = e.y - at.y
    if (below > -0.4 && below < 1.9 && Math.hypot(e.x - at.x, e.z - at.z) < 0.6) return
  }
  dir.set(travel[0], travel[1], travel[2])
  if (dir.lengthSq() < 1e-8) dir.set(0, 0, -1)
  dir.normalize()
  n.set(normal[0], normal[1], normal[2])
  if (n.lengthSq() < 1e-8) n.copy(dir).negate()
  n.normalize()
  refl.copy(dir).reflect(n)
  out.copy(n).multiplyScalar(1.4).addScaledVector(refl, 0.6).normalize()
  o.copy(at).addScaledVector(n, 0.05)
  const floor = k.air.ground.floor(o.x + n.x * 0.1, o.y, o.z + n.z * 0.1)
  k.smoke.site(o.x + n.x * 0.2, o.y + n.y * 0.2, o.z + n.z * 0.2, floor)
  k.bits.floor = floor
  const lit = (k.bits.lit = k.air.sunlit(o.x + n.x * 0.1, o.y + n.y * 0.1, o.z + n.z * 0.1))
  const mark = (tile: number, size: number, tint: Rgb, angle?: number): void => {
    const room = k.air.ground.room(at.x, at.y, at.z, n.x, n.y, n.z)
    if (room < 0.02) return
    const want = size * (0.75 + 0.25 * pw) * d.range(0.85, 1.15)
    k.marks.add(tile, at.x, at.y, at.z, n.x, n.y, n.z, Math.min(want, room * 1.6 + 0.01), tint, 1, 0, angle)
  }

  const stone = MASONRY[surface]
  if (stone) {
    plume(k, s, stone.dust, stone.amount)
    dust(k, stone.chip, 26, 9 * s, 0.7, s * stone.amount)
    chips(k, false, 14 * s * stone.amount, 6 * s, 0.016 * s, stone.chip, 0.9)
    if (d.next() < stone.sparks + (pw > 2 ? 0.3 : 0)) spray(k, o, out, SPARKS, 0.25)
    mark(surface === 'concrete' && d.next() < 0.5 ? MARK.concrete2 : stone.mark, stone.size, stone.stain)
    return
  }
  switch (surface) {
    case 'metal':
    case 'armor': {
      const armor = surface === 'armor'
      const m = s * (armor ? 0.7 : 1)
      spray(k, o, out, SPARKS, m)
      spray(k, o, refl, SPARKS, m * 0.4)
      spray(k, o, out, SLAG, m)
      k.flashes.add(CORE, o.x, o.y, o.z, n.x, n.y, n.z, 0.07, 0.1 * s, 0.18 * s, 0.8, HOT, 0.1)
      k.air.flash(o.x + n.x * 0.4, o.y + n.y * 0.4, o.z + n.z * 0.4, 1, 0.55, 0.25, 3 * s, 5, 30)
      if (!armor) emit(k, WISPY, o, out, s)
      if (armor) chips(k, false, 5, 5, 0.008, [0.2, 0.2, 0.22], 0.8)
      else mark(MARK.metal, 0.1, WHITE)
      return
    }
    case 'wood':
      plume(k, s * 0.7, SAWDUST, 0.5)
      chips(k, true, 18 * s, 6 * s, 0.06 * s, [0.7, 0.5, 0.3], 0.8)
      dust(k, [0.55, 0.4, 0.25], 24, 8, 0.7, s)
      mark(MARK.wood, 0.12, [1.1, 0.95, 0.8], n.y > 0.7 ? undefined : d.signed() * 0.15)
      return
    case 'dirt':
    case 'sand': {
      const sand = surface === 'sand'
      const haze = sand ? SAND : EARTH
      const soil: Rgb = sand ? [0.55, 0.44, 0.32] : [0.22, 0.16, 0.11]
      out.copy(n).multiplyScalar(2).addScaledVector(refl, 0.5).normalize()
      for (let i = 0; i < 4; i++) emit(k, SPOUT, o, cone(d, out, 0.3), s * (i ? 0.8 : 1.1), i ? haze : soil)
      for (let i = 0; i < 2; i++) {
        tmp.copy(o).addScaledVector(n, 0.3 * s)
        emit(k, HANGING, tmp, cone(d, out, 1.1), s * 1.1, haze, 1, 0.06 * i)
      }
      dust(k, soil, 55, 10 * s, 0.45, s)
      chips(k, false, (sand ? 6 : 18) * s, 5 * s, sand ? 0.01 : 0.02, soil, 0.5)
      mark(MARK.soil, 0.18, sand ? [1, 0.95, 0.9] : WHITE)
      return
    }
    case 'cloth':
      emit(k, WISPY, o, out, s * 0.8, [0.65, 0.62, 0.56])
      dust(k, [0.6, 0.57, 0.5], 16, 3, 0.8, s)
      return
    case 'water': {
      k.bits.floor = at.y
      out.set(refl.x * 0.25, 1, refl.z * 0.25).normalize()
      const sheet = (speed: number, wide: number, which: number, wait: number, turn: number): void =>
        k.sheets.add(
          false,
          at.x,
          at.y,
          at.z,
          out.x,
          out.y,
          out.z,
          speed * s,
          wide,
          which,
          1.1,
          1,
          at.y,
          lit,
          wait,
          turn,
        )
      sheet(7, 0.8, JET, 0, 1)
      sheet(5.5, 1, JET, 0.01, 2)
      sheet(4, 1.4, -1, 0.02, 1.6)
      sheet(3.5, 0.6, JET, 0.2, 1)
      DROPS.fast = 7.5 * s
      spray(k, o, out, DROPS, s)
      spray(k, o, out, CROWN, s)
      emit(k, COLUMN, o, out, s)
      for (let i = 0; i < 3; i++) emit(k, SPRAYMIST, o, cone(d, out, 0.6), s, undefined, 1, i * 0.05)
      k.flashes.add(RIPPLE, at.x, at.y + 0.012, at.z, 0, 1, 0, 1.8, 0.1, 1.3 * s, 1, WHITE, 0, 0, lit)
      k.flashes.add(RIPPLE, at.x, at.y + 0.012, at.z, 0, 1, 0, 1.6, 0.05, 0.9 * s, 0.7, WHITE, 0, 0.25, lit)
      return
    }
    case 'glass':
      spray(k, o, dir, GLINTS, s)
      spray(k, o, out, GLINTS, s * 0.5)
      dust(k, [0.7, 0.8, 0.8], 16, 6, 0.7, s)
      emit(k, HAZE, o, dir, s * 1.1, MIST, 0.8)
      return
    case 'flesh': {
      const exit = tmp.copy(at).addScaledVector(dir, 0.2)
      const b = Math.min(s, 1.6)
      emit(k, BLEED, exit, dir, b * 0.8)
      emit(k, HAZE, exit, dir, b * 0.8)
      const drops = k.air.eye.distanceTo(at) < CLOSE ? FINE : GORE
      spray(k, exit, dir, drops, b)
      spray(k, o, out, drops, b * 0.25)
      k.sheets.add(true, exit.x, exit.y, exit.z, dir.x, dir.y, dir.z, 2.2 * b, 0.35, JET, 0.28, 0.45, floor, lit)
      return
    }
  }
}
