import { CylinderGeometry } from 'three'
import type { Group } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import type { Air } from './light.ts'
import { overlay, Pool } from './pool.ts'

const OUT = 1.25
const BACK = 0.95
const FAR = 190
const TALL = 16
const MOST = 2

const VERT = `
attribute vec4 iA, iB;
varying vec3 vPos;
varying vec4 vHow;
varying vec3 vAt;
void main() {
  vec3 p = iA.xyz + vec3(position.x * iA.w, position.y * iB.y, position.z * iA.w);
  vPos = p;
  vAt = iA.xyz;
  vHow = vec4(iB.x, iB.y, iA.w, 0.);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`

const FRAG = `
varying vec3 vPos;
varying vec4 vHow;
varying vec3 vAt;
void main() {
  vec2 way = vPos.xz - vAt.xz;
  float high = max(vPos.y - vAt.y, 0.), tall = sat(high / vHow.y);
  float minute = atan(way.x, way.y) * 28.6478898;
  float soft = max(fwidth(minute), 1e-4);
  float hand = (1. - smoothstep(.06, .06 + soft, abs(fract(minute + .5) - .5))) * sat(.15 / soft);
  float dust = texture(tNoise, vec2(minute * .03, high * .09 - uNow * .2)).r;
  float foot = exp(-sq(high * 3.)) * 1.3 + exp(-high * .55) * .5;
  float sheet = sq(1. - tall) * (.1 + .25 * dust) + hand * sq(1. - tall) * .5;
  float near = smoothstep(5., 34., distance(cameraPosition, vPos));
  float light = (foot + sheet) * vHow.x * near;
  finish(vec3(.5, .9, 1.) * light * uGain * .5, light * .12);
}`

interface Front {
  at: Vec3
  back: boolean
  t: number
}

export function frontOf(t: number, back: boolean): { reach: number; force: number } {
  const u = Math.min(1, t / (back ? BACK : OUT))
  const reach = FAR * (back ? (1 - u) ** 1.6 : u * (0.45 + 0.55 * u))
  const edge = Math.min(1, u / 0.08) * Math.min(1, (1 - u) / (back ? 0.12 : 0.35))
  return { reach, force: edge * edge * (3 - 2 * edge) }
}

export class Wave {
  private readonly pool: Pool
  private fronts: Front[] = []

  constructor(air: Air, group: Group) {
    const wall = new CylinderGeometry(1, 1, 1, 160, 1, true).translate(0, 0.5, 0)
    this.pool = new Pool(MOST, 2, wall, overlay(air.u, VERT, FRAG), { name: 'wave', order: 35 })
    group.add(this.pool.mesh)
  }

  run(at: Vec3, back: boolean): void {
    this.fronts = [...this.fronts.slice(-MOST + 1), { at, back, t: 0 }]
  }

  update(real: number): void {
    for (const f of this.fronts) f.t += real
    this.fronts = this.fronts.filter((f) => f.t < (f.back ? BACK : OUT))
    this.fronts.forEach(({ at, back, t }, i) => {
      const { reach, force } = frontOf(t, back)
      this.pool.put(i * 8, at[0], at[1] - 1, at[2], Math.max(0.01, reach))
      this.pool.put(i * 8 + 4, force, TALL, 0, 0)
    })
    this.pool.show(this.fronts.length)
  }

  clear(): void {
    this.fronts = []
    this.pool.clear()
  }
}
