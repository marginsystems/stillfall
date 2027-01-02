import type { Group } from 'three'
import { LIGHT, MOTION } from './glsl.ts'
import type { Air } from './light.ts'
import { overlay, Pool, strip } from './pool.ts'

const VERT =
  MOTION +
  LIGHT +
  `
attribute vec4 iA, iB, iC, iD;
varying vec4 vAt;
varying vec3 vCol;
vec3 spine(float x, float t) {
  float seed = iC.z * 40.;
  float lag = x * iC.w;
  float tt = max(t - lag, 0.);
  float e = (1. - exp(-4. * tt)) / 4.;
  vec3 p = iA.xyz + iB.xyz * e * (1. - x * .3);
  float rise = tt * (.22 + .1 * iC.x);
  p.y += rise * (1. + tt * .3);
  float amp = (.01 + .09 * tt) * iC.x * (.4 + x);
  float ph = x * 5. + seed + tt * 1.5;
  p += vec3(sin(ph) + .5 * sin(ph * 2.3 + 1.), .4 * sin(ph * 1.7), cos(ph * .8 + 2.) + .5 * cos(ph * 2.9)) * amp;
  p += uWind * .12 * tt * tt;
  return p;
}
void main() {
  vAt = vec4(0.); vCol = vec3(0.);
  float t = uNow - iA.w, u = t / max(iB.w, 1e-4);
  if (t < 0. || u >= 1. || iB.w <= 0.) { gl_Position = GONE; return; }
  float x = position.x;
  vec3 p = spine(x, t);
  vec3 q = spine(x + .03, t + .002);
  vec3 tang = safeNorm(p - q + vec3(0., 1e-4, 0.));
  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  vec3 eye = toEye / dist;
  vec3 side = safeNorm(cross(tang, eye) + vec3(1e-5, 0., 0.));
  float age = max(t - x * iC.w, 0.);
  float w = (.006 + .07 * sqrt(age)) * iC.x * (.5 + .5 * sin(3.1416 * x));
  p += side * position.y * w;
  float a = iC.y * smoothstep(0., .08, t) * (1. - smoothstep(.3, 1., u)) * smoothstep(.1, .4, dist);
  vAt = vec4(x, position.y, a, iC.z + age * .05);
  float fwd = min(phase(dot(-eye, uToSun), .6), 5.);
  vCol = iD.rgb * 1.2 + uSun * iD.w * (.16 + fwd * .16) + tame(flashes(p), .5, 2.) * .5;
  vCol *= vec3(.85, .88, .95);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`

const FRAG = `
varying vec4 vAt;
varying vec3 vCol;
void main() {
  float x = vAt.x, y = vAt.y;
  vec4 n = texture(tNoise, vec2(x * .8 + vAt.w * 7., y * .15 + vAt.w));
  float yy = y + (n.r - .5) * .9;
  float f1 = exp(-sq((yy - .3 * sin(x * 9. + vAt.w * 20.)) * 3.));
  float f2 = exp(-sq((yy + .35 * sin(x * 6. + vAt.w * 11.)) * 5.));
  float veil = exp(-yy * yy * 3.) * .4;
  float ends = smoothstep(0., .3, x) * (1. - smoothstep(.45, .9, x)) * (1. - smoothstep(.6, 1., abs(y)));
  float torn = texture(tNoise, vec2(x * 2.6 - vAt.w * 3., y * .5 + vAt.w * 2.)).b;
  float a = (f1 * .5 + f2 * .35 + veil) * smoothstep(.25, .85, n.g * .6 + torn * .4) * ends * vAt.z * .55;
  finish(vCol * a, a * .8);
}`

export class Curls {
  readonly pool: Pool
  private readonly air: Air

  constructor(air: Air, group: Group) {
    this.air = air
    this.pool = new Pool(48, 4, strip(28), overlay(air.u, VERT, FRAG), { name: 'curls', order: 22 })
    group.add(this.pool.mesh)
  }

  add(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    alpha: number,
  ): void {
    const t = this.air.now
    const P = this.pool
    const o = P.take(t + life)
    const a = this.air.ambient(x, y, z)
    P.put(o, x, y, z, t)
    P.put(o + 4, vx, vy, vz, life)
    P.put(o + 8, size, alpha, this.air.dice.next(), life * 0.45)
    P.put(o + 12, a.r, a.g, a.b, this.air.sunlit(x, y, z))
  }
}
