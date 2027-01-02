import { SphereGeometry } from 'three'
import type { Group } from 'three'
import type { Bubble } from '../contract.ts'
import type { Air } from './light.ts'
import { overlay, Pool } from './pool.ts'

const MOST = 12

const VERT = `
attribute vec4 iA, iB;
varying vec3 vPos;
varying vec4 vHow;
varying vec3 vAt;
void main() {
  vec3 p = iA.xyz + position * iA.w;
  vPos = p;
  vAt = iA.xyz;
  vHow = iB;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`

const FRAG = `
varying vec3 vPos;
varying vec4 vHow;
varying vec3 vAt;
float notch(float x, float wide) {
  float off = abs(fract(x + .5) - .5), soft = max(fwidth(x), 1e-4);
  return (1. - smoothstep(wide, wide + soft, off)) * sat(wide * 2.5 / soft);
}
void main() {
  vec3 n = safeNorm(vPos - vAt), eye = safeNorm(cameraPosition - vPos);
  float open = vHow.y, high = vPos.y - vHow.x;
  float rim = pow(sat(1. - abs(dot(n, eye))), 3.);
  float minute = atan(n.x, n.z) * 9.5492966;
  float low = 1. - smoothstep(.16, .2, high), tall = 1. - smoothstep(.36, .42, high);
  float dial = max(notch(minute, .035) * low, notch(minute * .2, .014) * tall);
  float foot = exp(-sq(high * 26.)) + .28 * exp(-max(high, 0.) * 2.6);
  float dust = texture(tNoise, n.xz * 2.3 + n.y).r;
  float skin = rim * (.5 + .6 * dust) + .02;
  vec3 tint = mix(vec3(.3, .72, .9), vec3(.72, .97, 1.), sat(dial + rim));
  float light = (skin * .5 + foot * .5 + dial * 1.1) * open;
  finish(tint * light * uGain * .62, light * .1);
}`

export class Bubbles {
  private readonly pool: Pool

  constructor(air: Air, group: Group) {
    this.pool = new Pool(MOST, 2, new SphereGeometry(1, 64, 32), overlay(air.u, VERT, FRAG), {
      name: 'bubbles',
      order: 34,
    })
    group.add(this.pool.mesh)
  }

  set(list: readonly Bubble[]): void {
    const shown = list.slice(0, MOST)
    shown.forEach(({ at, floor, open, reach }, i) => {
      this.pool.put(i * 8, at[0], at[1], at[2], reach * open)
      this.pool.put(i * 8 + 4, floor, open, 0, 0)
    })
    this.pool.show(shown.length)
  }

  clear(): void {
    this.pool.clear()
  }
}
