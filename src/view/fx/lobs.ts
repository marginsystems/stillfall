import { Vector3 } from 'three'
import type { Group } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import type { Hung } from '../contract.ts'
import { CORE, HALO, SHOCK } from './flash.ts'
import { ball, cloud, shower, spray } from './kit.ts'
import type { Cloud, Kit } from './kit.ts'
import { overlay, Pool, quad } from './pool.ts'
import { ROLL, WISP } from './smoke.ts'
import type { Rgb } from './util.ts'

const MOST = 120
const STEP = 0.42
const CLEAR = 1.1
const DOT = 0
const SPOT = 1
const DIAL = 2

const COLD: Rgb = [0.92, 0.97, 1]
const ASH: Rgb = [0.5, 0.5, 0.5]
const SPARKS = shower(0, [46, 1.4, 4, 17, 0.5, 0.011, 2.6, 9, 0.03, 1.5], COLD)
const PUFF: Cloud = {
  kind: WISP,
  speed: [0.5, 2.2],
  life: [0.7, 1.5],
  s0: 0.12,
  s1: 0.7,
  solid: 0.4,
  tint: ASH,
  drag: 3.4,
  lift: 0.3,
}
const JET: Cloud = { ...PUFF, kind: ROLL, speed: [3, 7], life: [0.5, 0.9], s0: 0.16, s1: 1.1, solid: 0.7, drag: 4.5 }

const VERT = `
attribute vec4 iA, iB;
varying vec2 vAt;
varying vec4 vHow;
void main() {
  vAt = position.xy * 1.25; vHow = iB;
  vec3 p = iA.xyz, eye = cameraPosition - p;
  float l = length(eye);
  eye /= max(l, 1e-3);
  vec3 right = safeNorm(cross(vec3(0., 1., 0.), eye) + vec3(1e-5, 0., 0.)), up = cross(eye, right);
  if (iB.x > .5 && iB.x < 1.5) { right = vec3(1., 0., 0.); up = vec3(0., 0., -1.); }
  float s = max(iA.w, uPix * l * (iB.x > 1.5 ? 11. : iB.x > .5 ? 7. : 1.9));
  gl_Position = projectionMatrix * viewMatrix * vec4(p + (right * vAt.x + up * vAt.y) * s + eye * .04, 1.);
}`

const FRAG = `
varying vec2 vAt;
varying vec4 vHow;
void main() {
  float r = length(vAt), soft = max(fwidth(r), 1e-3), a;
  if (vHow.x < .5) a = 1. - smoothstep(1. - soft, 1. + soft * .2, r);
  else if (vHow.x < 1.5) a = (1. - smoothstep(0., soft * 1.5, abs(r - .9) - .03)) + .1 * (1. - smoothstep(.85, .9, r));
  else {
    float turn = atan(vAt.x, vAt.y) * .15915494 + step(vAt.x, 0.) * 1.;
    float rim = 1. - smoothstep(0., soft * 1.5, abs(r - .86) - .05);
    float tick = (1. - smoothstep(0., soft * 1.5, abs(r - 1.03) - .035)) * step(abs(fract(turn * 12. + .5) - .5), .1);
    a = rim * mix(.16, 1., smoothstep(0., .012, vHow.z - turn)) + tick * .7;
  }
  a *= vHow.y;
  if (a < .004) discard;
  finish(mix(vec3(.93, .95, .97), vec3(.72, .93, 1.), step(1.5, vHow.x)) * a * uGain, a * .6);
}`

const v = new Vector3()
const at = new Vector3()
const way = new Vector3()

export class Lobs {
  private readonly pool: Pool
  private readonly kit: Kit

  constructor(kit: Kit, group: Group) {
    this.kit = kit
    this.pool = new Pool(MOST, 2, quad(), overlay(kit.air.u, VERT, FRAG), { name: 'lobs', order: 36 })
    group.add(this.pool.mesh)
  }

  flash([x, y, z]: Vec3): void {
    const k = this.kit
    at.set(x, y, z)
    k.flashes.add(CORE, x, y, z, 0, 1, 0, 0.16, 0.7, 1.5, 3, COLD, 0.5)
    k.flashes.add(HALO, x, y, z, 0, 1, 0, 0.5, 5, 8, 0.7, COLD, 1)
    k.flashes.add(SHOCK, x, y, z, 0, 1, 0, 0.3, 0.3, 3.4, 0.7, [0.34, 0.36, 0.4], 0.5)
    k.air.flash(x, y + 0.5, z, 0.93, 0.97, 1, 900, 46, 7, 0.07)
    k.bits.floor = k.air.ground.floor(x, y + 0.2, z)
    k.bits.lit = 1
    spray(k, at, null, SPARKS)
    this.puffs(PUFF, 9, 0.2)
  }

  pop([x, y, z]: Vec3): void {
    at.set(x, y, z)
    this.puffs(JET, 16, 0.5)
  }

  private puffs(c: Cloud, n: number, lift: number): void {
    const k = this.kit
    k.smoke.site(at.x, at.y + 0.5, at.z, k.air.ground.floor(at.x, at.y + 0.2, at.z))
    for (let i = 0; i < n; i++) {
      v.copy(ball(k.dice))
      v.y = Math.abs(v.y) * 0.8 + lift * k.dice.next()
      cloud(k, k.smoke, c, at, v.normalize())
      k.smoke.emit()
    }
  }

  show(arc: readonly Vec3[] | null, level: number, hung: readonly Hung[]): void {
    let n = 0
    const put = (p: Vec3 | Vector3, size: number, kind: number, a: number, share = 0): void => {
      if (n >= MOST || a < 0.01) return
      const [x, y, z] = p instanceof Vector3 ? [p.x, p.y, p.z] : p
      this.pool.put(n * 8, x, y, z, size)
      this.pool.put(n * 8 + 4, kind, a, share, 0)
      n++
    }
    for (const h of hung) put(h.at, 0.15, DIAL, h.held, h.left)
    if (arc && level > 0) {
      let gone = 0
      let next = CLEAR
      for (let i = 1; i < arc.length; i++) {
        way.set(arc[i][0] - arc[i - 1][0], arc[i][1] - arc[i - 1][1], arc[i][2] - arc[i - 1][2])
        const l = way.length()
        for (; next <= gone + l && l > 1e-5; next += STEP) {
          at.fromArray(arc[i - 1]).addScaledVector(way, (next - gone) / l)
          const share = i / arc.length
          put(at, 0.014, DOT, level * Math.min(1, (next - CLEAR) * 0.7 + 0.1) * (0.85 - 0.55 * share))
        }
        gone += l
      }
      const end = arc[arc.length - 1]
      put([end[0], end[1] - 0.045, end[2]], 0.22, SPOT, level * 0.9)
    }
    this.pool.show(n)
  }

  clear(): void {
    this.pool.clear()
  }
}
