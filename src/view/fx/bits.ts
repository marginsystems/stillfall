import type { Group } from 'three'
import { DROP, HEAT, LIGHT, MOTION } from './glsl.ts'
import type { Air } from './light.ts'
import { overlay, Pool, strip } from './pool.ts'
import type { Rgb } from './util.ts'

export const SPARK = 0
export const EMBER = 1
export const GRIT = 2
export const WATER = 3
export const BLOOD = 4
export const GLINT = 5

const VERT =
  MOTION +
  LIGHT +
  `
attribute vec4 iA, iB, iC, iD, iE;
varying vec3 vAt;
varying vec4 vHow;
varying vec3 vCol, vSun, vEye;
void main() {
  vAt = vec3(position.xy, iD.y); vHow = vec4(0.); vCol = vSun = vEye = vec3(0.);
  float t = uNow - iA.w, life = iB.w, u = t / max(life, 1e-4);
  if (t < 0. || u >= 1. || life <= 0.) { gl_Position = GONE; return; }
  float kind = iD.x, seed = iD.y, floorY = iD.z;
  bool hot = kind < 1.5;
  float tail = iC.w * (hot ? max(uShut, .22) : uShut);
  float s = max(t - tail * (1. - position.x), 0.);
  vec3 head = path(iA.xyz, iB.xyz, iC.y, iC.z, t);
  vec3 p = path(iA.xyz, iB.xyz, iC.y, iC.z, s);
  vec3 d = pace(iB.xyz, iC.y, iC.z, s);
  if (kind > .5 && kind < 1.5) {
    vec3 w = vec3(sin(t * 2.1 + seed * 40.), sin(t * 1.7 + seed * 20.) * .5, cos(t * 2.6 + seed * 30.)) * .35 * min(t, 2.);
    p += w + uWind * t * .6; head += w + uWind * t * .6;
  }
  if (head.y < floorY) {
    if (kind > 2.5 && kind < 4.5) { gl_Position = GONE; return; }
    vec3 hv = pace(iB.xyz, iC.y, iC.z, t);
    float fell = -min(hv.y, -.05);
    float ago = max(floorY - head.y, 0.) / fell;
    float ago2 = ago - (t - s);
    if (ago2 < 0.) { p = path(iA.xyz, iB.xyz, iC.y, iC.z, max(t - ago, 0.)); }
    else {
      float k = fract(seed * 57.3);
      vec2 off = vec2(fract(seed * 131.7), fract(seed * 311.1)) * 2. - 1.;
      float bounce = hot ? .1 + .35 * k : .15 * k;
      d = vec3(hv.x * .4 + off.x * fell * .3, fell * bounce, hv.z * .4 + off.y * fell * .3);
      float slide = (1. - exp(-ago2 * 4.)) / 4.;
      p = head - hv * ago + d * slide;
      p.y = max(p.y - 4.9 * ago2 * ago2 * (hot ? 1. : 0.), floorY) + .004;
      if (!hot) p.y = floorY + .004;
    }
    p.y = max(p.y, floorY + .004);
  }
  vec4 mv = viewMatrix * vec4(p, 1.);
  float depth = -mv.z;
  if (depth < .05) { gl_Position = GONE; return; }
  vec3 dv = safeNorm((viewMatrix * vec4(d, 0.)).xyz + vec3(1e-5, 0., 0.));
  vec3 ev = normalize(mv.xyz);
  vec3 sd = safeNorm(cross(dv, ev) + vec3(0., 1e-5, 0.));
  vec3 along = cross(ev, sd);
  float px = uPix * depth;
  float w0 = iC.x;
  if (hot) w0 *= 1. - .4 * u;
  float far = length(d) * abs(dot(dv, along)) * min(tail, t) / max(w0, px);
  float line = sat(far * .2);
  float w = w0 * (hot ? mix(mix(1., .35, line), 1., position.x) : 1.);
  float ww = max(w, px * (hot ? 1.1 : .9));
  if (kind > 4.5) ww = max(w * 2.5, px * 3.);
  mv.xyz += sd * position.y * ww + along * (position.x * 2. - 1.) * ww;
  float cover = min(w / ww, 1.);
  float fade = smoothstep(1., hot ? .8 : .7, u) * smoothstep(.06, .25, depth);
  vEye = normalize(cameraPosition - p);
  vSun = uSun * iE.w;
  float power = iD.w;
  if (hot) {
    float flick = .65 + .7 * vnoise(vec2(seed * 91., uNow * 30. + seed * 17.));
    power *= (1. - pow(u, 1.3) * .75);
    vCol = iE.rgb;
    fade *= flick * max(cover, .5);
  } else {
    vCol = iE.rgb;
    vec3 fl = tame(flashes(p), 1., 3.);
    if (kind < 2.5) vCol = iE.rgb * (uAmb * 1.1 + vSun * (.55 + .25 * phase(dot(-vEye, uToSun), .5)) + fl);
    else if (kind < 3.5) vCol = fl;
    else if (kind < 4.5) vCol = iE.rgb * (uAmb * 1.2 + vSun * .7 + fl);
    else {
      float tw = pow(max(sin(uNow * (9. + seed * 14.) + seed * 90.), 0.), 8.);
      vCol = iE.rgb * (uAmb * 1.2 + vSun * 4. + fl * 2.) * (.08 + 2. * tw);
    }
    fade *= kind > 4.5 ? 1. : max(cover, .2);
    fade *= mix(1., .55, line);
  }
  vHow = vec4(kind, power, fade, far);
  gl_Position = nearer(projectionMatrix * mv, mv.xyz, .05);
}`

const FRAG =
  HEAT +
  LIGHT +
  DROP +
  `
varying vec3 vAt;
varying vec4 vHow;
varying vec3 vCol, vSun, vEye;
void main() {
  float px = fwidth(vAt.y);
  float kind = vHow.x, power = vHow.y, fade = vHow.z, n = vHow.w + 2.;
  float line = sat(vHow.w * .22);
  vec2 q = vec2(max(1. - (1. - vAt.x) * n, 0.) - max(1. - vAt.x * n, 0.), vAt.y);
  float r2 = dot(q, q);
  if (r2 > 1.) discard;
  if (kind < 1.5) {
    float a = max(exp(-r2 * 3.6) - .03, 0.);
    float big = smoothstep(.4, .12, px);
    a = mix(a, exp(-r2 * 18.) + .15 * a, big);
    float l = mix(1., smoothstep(0., .4, vAt.x) * mix(.35, 1., vAt.x * vAt.x), line);
    float h = power * (.7 + .3 * vAt.x);
    vec3 c = flame(h * 1.05) * vec3(1., .9, .8) * (h * 1.5 + 6. * h * h * h) * vCol;
    finish(c * a * l * fade * uGain, 0.);
    return;
  }
  float edge = 1. - smoothstep(1. - max(px * 1.5, .15), 1., sqrt(r2));
  if (kind < 2.5) {
    float a = edge * fade * power;
    finish(vCol * (.75 + .35 * q.y) * a, a);
    return;
  }
  vec3 eye = normalize(vEye);
  vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x);
  vec3 up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  if (kind < 3.5) {
    float sharp = smoothstep(.6, .2, px) * (1. - line * .7);
    vec4 d = droplet(q, right, up, eye, vSun, uAmb, sharp, 1. + fract(vAt.z * 7.) * 1.5);
    float k = edge * fade * power;
    finish((d.rgb * 1.4 + (uAmb + uSky * .5) * .6 + vSun * .15 + vCol * .5) * k, max(d.a, .25) * k);
    return;
  }
  if (kind < 4.5) {
    vec3 nn = right * q.x + up * q.y + eye * sqrt(max(1. - r2, 0.));
    float spec = pow(max(dot(nn, safeNorm(uToSun + eye)), 0.), 60.);
    float a = edge * fade * power;
    finish((vCol * (.6 + .5 * (1. - r2)) + vSun * spec * .8 + uSky * pow(r2, 3.) * .08) * a, a);
    return;
  }
  vec2 b = abs(q);
  float star = exp(-r2 * 30.) + .35 * (exp(-b.y * 30.) + exp(-b.x * 30.)) * (1. - sqrt(r2));
  finish(vCol * star * fade * power, 0.);
}`

export class Bits {
  readonly pool: Pool
  floor = 0
  lit = 1
  private readonly air: Air

  constructor(air: Air, group: Group, count = 6000) {
    this.air = air
    this.pool = new Pool(count, 5, strip(2), overlay(air.u, VERT, FRAG), { name: 'bits', order: 30 })
    group.add(this.pool.mesh)
  }

  add(
    kind: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    width: number,
    drag: number,
    fall: number,
    tail: number,
    power: number,
    tint: Rgb,
    wait = 0,
  ): void {
    const t = this.air.now + wait
    const P = this.pool
    const o = P.take(t + life)
    P.put(o, x, y, z, t)
    P.put(o + 4, vx, vy, vz, life)
    P.put(o + 8, width, Math.max(drag, 0.05), fall, tail)
    P.put(o + 12, kind, this.air.dice.next(), this.floor, power)
    P.put(o + 16, tint[0], tint[1], tint[2], this.lit)
  }
}
