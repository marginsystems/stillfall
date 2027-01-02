import { SphereGeometry } from 'three'
import type { Group } from 'three'
import { damp } from '../../sim/vec.ts'
import type { Bubble } from '../contract.ts'
import type { Air } from './light.ts'
import { overlay, Pool } from './pool.ts'

const MOST = 12
const SPREAD = 0.55
const LEAVES = 9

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
  float reach = distance(vPos, vAt), away = distance(cameraPosition, vAt);
  float outside = smoothstep(reach * .96, reach * 1.25, away);
  float high = vPos.y - vHow.x, grown = 1. + 2.2 * smoothstep(12., 40., away);
  float rim = pow(sat(1. - abs(dot(n, eye))), mix(3., 2., outside));
  float turn = atan(n.x, n.z) * .15915494, minute = turn * 60.;
  float low = 1. - smoothstep(.16 * grown, .2 * grown, high), tall = 1. - smoothstep(.36 * grown, .42 * grown, high);
  float dial = max(notch(minute, .035) * low, notch(minute * .2, .014) * tall);
  float foot = exp(-sq(high * 26. / grown)) + .28 * exp(-max(high, 0.) * 2.6 / grown);
  float since = fract(uNow * .2 + turn), level = sqrt(sat(1. - sq(n.y)));
  float hand = (exp(-since * 210.) + .22 * exp(-since * 16.)) * level;
  float dust = texture(tNoise, n.xz * 2.3 + n.y).r;
  float skin = rim * (.5 + .6 * dust) + .02 + outside * (.05 + .07 * dust + .6 * hand);
  vec3 tint = mix(vec3(.3, .72, .9), vec3(.72, .97, 1.), sat(dial + rim + hand * outside));
  float light = (skin * mix(.5, .8, outside) + foot * mix(.5, .8, outside) + dial * 1.1) * vHow.y * (1. + 2. * vHow.z);
  finish(tint * light * uGain * .62, light * .1);
}`

interface Skin {
  last: Bubble
  open: number
  size: number
  burst: number
}

export class Bubbles {
  private readonly pool: Pool
  private readonly skins = new Map<number, Skin>()

  constructor(air: Air, group: Group) {
    this.pool = new Pool(MOST, 2, new SphereGeometry(1, 64, 32), overlay(air.u, VERT, FRAG), {
      name: 'bubbles',
      order: 34,
    })
    group.add(this.pool.mesh)
  }

  set(list: readonly Bubble[], dt: number): void {
    const here = new Set<number>()
    for (const last of list) {
      here.add(last.id)
      this.skins.set(last.id, { open: 0, size: 0, burst: 0, ...this.skins.get(last.id), last })
    }
    let shown = 0
    for (const [id, skin] of this.skins) {
      const stays = here.has(id)
      const { at, floor, reach } = skin.last
      const holds = stays && skin.last.holds
      skin.open = stays ? skin.last.open : damp(skin.open, 0, LEAVES, dt)
      skin.size = holds ? damp(skin.size, 1, 12, dt) : skin.size + dt * SPREAD
      skin.burst = damp(skin.burst, holds ? 0 : 1, 26, dt)
      if (!stays && skin.open < 0.02) this.skins.delete(id)
      else if (shown < MOST) {
        this.pool.put(shown * 8, at[0], at[1], at[2], reach * skin.size)
        this.pool.put(shown * 8 + 4, floor, skin.open, skin.burst, 0)
        shown++
      }
    }
    this.pool.show(shown)
  }

  clear(): void {
    this.skins.clear()
    this.pool.clear()
  }
}
