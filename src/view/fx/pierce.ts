import { Vector3 } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import { EMBER, GRIT, SPARK } from './bits.ts'
import { CORE, HALO, SHOCK, TONGUE, WAVE } from './flash.ts'
import { cloud, cone, shower, spray } from './kit.ts'
import type { Cloud, Kit } from './kit.ts'
import { BURST, WISP } from './smoke.ts'
import type { Rgb } from './util.ts'

const HOT: Rgb = [1, 0.9, 0.78]
const WARM: Rgb = [1, 0.62, 0.32]
const AIRY: Rgb = [0.7, 0.82, 0.9]
const AMBER: Rgb = [0.9, 0.5, 0.12]
const RUBBER: Rgb = [0.06, 0.06, 0.065]
const ASH: Rgb = [0.2, 0.19, 0.18]
const VAPOR: Rgb = [0.7, 0.7, 0.72]

const OUT = shower(SPARK, [70, 0.42, 3, 12, 0.45, 0.0022, 3.5, 4, 0.04, 1.1])
const WIDE = shower(SPARK, [60, 0.9, 3, 10, 0.35, 0.0022, 3.5, 4, 0.04, 1.1])
const BACK = shower(SPARK, [14, 0.9, 1.5, 5, 0.22, 0.0013, 5, 4, 0.022, 0.9])
const COALS = shower(EMBER, [24, 0.6, 0.8, 3.5, 1.1, 0.0024, 2.5, 1.2, 0.012, 1])
const FLECKS = shower(GRIT, [22, 0.5, 2, 7, 0.9, 0.0018, 2.2, 8, 0.01, 1], ASH)

const JET: Cloud = {
  kind: BURST,
  speed: [2.5, 4],
  life: [0.4, 0.6],
  s0: 0.05,
  s1: 0.26,
  solid: 0.22,
  tint: VAPOR,
  drag: 6,
  grow: 6,
  near: 0.05,
  long: 1.8,
  mode: 1,
  from: 2,
}
const HAZE: Cloud = {
  kind: WISP,
  speed: [0.4, 1],
  life: [0.8, 1.3],
  s0: 0.05,
  s1: 0.24,
  solid: 0.1,
  tint: VAPOR,
  drag: 3,
  lift: 0.15,
  near: 0.05,
}

const a = new Vector3()
const b = new Vector3()
const d = new Vector3()
const r = new Vector3()
const v = new Vector3()
const o = new Vector3()

export function pierce(k: Kit, entry: Vec3, exit: Vec3, dir: Vec3, held = false, clear = false): void {
  a.set(entry[0], entry[1], entry[2])
  b.set(exit[0], exit[1], exit[2])
  d.set(dir[0], dir[1], dir[2]).normalize()
  r.copy(d).negate()
  const floor = k.air.ground.floor(b.x, b.y, b.z)
  k.bits.floor = floor
  k.bits.lit = Math.max(0.5, k.air.sunlit(a.x, a.y, a.z))
  k.smoke.site(b.x, b.y, b.z, floor)
  const f = k.flashes
  const t = held ? 0.6 : 1.4
  const big = held ? 1 : 1.8
  f.add(CORE, a.x, a.y, a.z, 0, 1, 0, 0.05 * t, 0.04 * big, 0.07 * big, 1.1, HOT, 0.05)
  f.add(HALO, a.x, a.y, a.z, 0, 1, 0, 0.09 * t, 0.12 * big, 0.24 * big, 0.35, WARM, 0.05)
  f.add(WAVE, a.x, a.y, a.z, d.x, d.y, d.z, 0.16 * t, 0.05, 0.4 * big, 0.8, AIRY, 0.05)
  f.add(TONGUE, b.x, b.y, b.z, d.x * 0.4 * big, d.y * 0.4 * big, d.z * 0.4 * big, 0.06 * t, 0.05, 0.08, 1, HOT, 0.02)
  f.add(HALO, b.x, b.y, b.z, 0, 1, 0, 0.08 * t, 0.1 * big, 0.25 * big, 0.3, WARM, 0.05)
  f.add(SHOCK, b.x, b.y, b.z, 0, 1, 0, 0.18 * t, 0.08, 0.6 * big, 0.8, AIRY, 0.05)
  k.air.flash(a.x - d.x * 0.4, a.y, a.z - d.z * 0.4, 1, 0.68, 0.4, held ? 3 : 10, 5, held ? 70 : 22)

  spray(k, b, d, clear ? WIDE : OUT)
  spray(k, a, r, BACK)
  spray(k, b, d, COALS)
  spray(k, b, d, FLECKS)
  for (let i = 0; i < 14; i++) {
    const fwd = i < 11
    v.copy(cone(k.dice, fwd ? d : r, fwd ? 0.55 : 1.1))
    o.copy(fwd ? b : a).addScaledVector(v, 0.03)
    v.multiplyScalar(k.dice.range(1.5, fwd ? 5 : 2.5))
    const size = k.dice.range(0.003, 0.007) * (held ? 1 : 1.5)
    k.debris.throw(false, o.x, o.y, o.z, v.x, v.y, v.z, size, i % 3 ? RUBBER : AMBER, floor, 2.5)
  }
  if (clear) return
  for (let i = 0; i < 2; i++) {
    cloud(k, k.smoke, JET, b, cone(k.dice, d, 0.3), (1 - i * 0.25) * big)
    k.smoke.emit()
  }
  for (let i = 0; i < 2; i++) {
    cloud(k, k.smoke, HAZE, b, cone(k.dice, d, 0.8), big, 0.05)
    k.smoke.emit()
  }
}
