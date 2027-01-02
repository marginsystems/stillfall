import type { Group } from 'three'
import { GRAB, HEAT, LIGHT, MOTION, STREAK } from './glsl.ts'
import type { Air } from './light.ts'
import { overlay, Pool, quad } from './pool.ts'
import type { Rgb } from './util.ts'

export const CORE = 0
export const STAR = 1
export const TONGUE = 2
export const RIPPLE = 3
export const SHOCK = 4
export const HALO = 5
export const WAVE = 6

const VERT =
  MOTION +
  `
attribute vec4 iA, iB, iC, iD, iE;
varying vec2 vAt;
varying vec4 vHow;
varying vec4 vCol;
varying vec3 vPos;
void main() {
  vAt = position.xy; vHow = vCol = vec4(0.); vPos = vec3(0.);
  float t = uNow - iA.w, u = t / max(iB.w, 1e-4);
  if (t < 0. || u >= 1. || iB.w <= 0.) { gl_Position = GONE; return; }
  float kind = iC.w;
  vec2 at = position.xy;
  float calm = kind < 2.5 ? mix(1., .4, uHush) : 1.;
  float s = mix(iC.x, iC.y, 1. - pow(max(1. - u, 0.), 3.)) * calm;
  vec3 p = iA.xyz;
  vec3 eye = normalize(cameraPosition - p);
  vec3 right = safeNorm(cross(vec3(0., 1., 0.), eye) + vec3(1e-5, 0., 0.));
  vec3 up = cross(eye, right);
  float facing = 1.;
  vec3 w;
  float c = cos(iE.y), sn = sin(iE.y);
  vec2 rot = vec2(at.x * c - at.y * sn, at.x * sn + at.y * c);
  if (kind > 1.5 && kind < 2.5) {
    vec3 d = iB.xyz * calm;
    vec3 side = safeNorm(cross(d, eye) + vec3(0., 1e-5, 0.));
    w = p + d * (at.x * .5 + .5) * mix(.8, 1.1, u) + side * at.y * s;
    facing = smoothstep(.1, .5, length(cross(normalize(d), eye)));
  } else if ((kind > 2.5 && kind < 3.5) || kind > 5.5) {
    vec3 n = normalize(iB.xyz);
    vec3 t1 = across(n), t2 = cross(n, t1);
    w = p + (t1 * rot.x + t2 * rot.y) * s;
  } else {
    w = p + (right * rot.x + up * rot.y) * s;
    if (kind > .5 && kind < 1.5) facing = mix(.35, 1., smoothstep(.2, .8, abs(dot(normalize(iB.xyz), eye))));
  }
  vec4 mv = viewMatrix * vec4(w, 1.);
  vHow = vec4(u, iC.z * facing, kind, iD.w);
  vCol = vec4(iD.rgb, iE.z);
  vPos = w;
  gl_Position = nearer(projectionMatrix * mv, mv.xyz, iE.x);
}`

const FRAG =
  HEAT +
  STREAK +
  LIGHT +
  GRAB +
  `
vec3 gas(float h) {
  h = max(h, 0.);
  vec3 c = mix(vec3(1., .33, .08), vec3(1., .6, .27), smoothstep(.1, .55, h));
  c = mix(c, vec3(1., .9, .74), smoothstep(.5, 1.15, h));
  return c * (h * .42 + 3.2 * h * h * h);
}
varying vec2 vAt;
varying vec4 vHow;
varying vec4 vCol;
varying vec3 vPos;
void main() {
  vec2 p = vAt;
  float u = vHow.x, power = vHow.y, kind = vHow.z, seed = vHow.w * 37.;
  float r = length(p);
  vec2 d = p / max(r, 1e-4);
  vec3 c = vec3(0.);
  float a = 0.;
  if (kind < .5) {
    float tear = (texture(tNoise, p * .5 + seed).a - .5) * 1.1 + (texture(tNoise, p * 1.3 + seed).r - .5) * .4;
    float d = exp(-r * r * (7. + 9. * max(tear, -.3))) * (1. - smoothstep(.55, 1., r));
    float h = d * (1. - u) * 1.35;
    c = gas(h) * d * vCol.rgb;
    a = d * d * (1. - u) * .15;
  } else if (kind < 1.5) {
    float count = 5. + floor(fract(seed * .37) * 3.);
    float d = 0.;
    for (int j = 0; j < 7; j++) {
      float i = float(j);
      if (i >= count) break;
      vec3 own = hash3(i * 5.1 + seed);
      float ang = (i + (own.x - .5) * .75) / count * 6.2832 + seed;
      vec2 ax = vec2(cos(ang), sin(ang));
      float len = .36 + .58 * own.y * own.y, wide = .08 + .15 * own.z;
      float along = dot(p, ax) / len;
      float aside = dot(p, vec2(-ax.y, ax.x));
      vec2 q = vec2(along * .5 - u * .8, aside * 2.8) + own.xy * 7.;
      float n = texture(tNoise, q * .5).a - .5, m = texture(tNoise, q * 1.7).r - .5;
      float env = wide * 2. * sqrt(max(along, 0.) * max(1. - along, 0.));
      float lobe = (1. - smoothstep(env * .08, env * 1.1, abs(aside) + n * wide * 1.5 + m * wide * .7)) * step(0., along) * step(along, 1.);
      d += lobe * (1.05 - along * .8) * (1. - d * .7);
    }
    float hub = exp(-r * r * 60.);
    float h = (d * .92 + hub * 1.25) * (1. - u * u);
    c = gas(h * 1.1) * smoothstep(.03, .3, h) * vCol.rgb;
    a = sat(d * .2) * (1. - u);
  } else if (kind < 2.5) {
    float x = p.x * .5 + .5;
    vec2 q = vec2(x * .8 - u * 1.1, p.y * .7) + seed;
    float n = texture(tNoise, q * .6).a - .5, m = texture(tNoise, q * 1.9).r - .5;
    float prof = .05 + .56 * pow(max(sin(3.1416 * pow(x, .6)), 0.), 1.15);
    float y = abs(p.y + m * .3 * x);
    float d = (1. - smoothstep(prof * .1, prof, y + n * (.25 + x) * prof * 1.5)) * (1. - smoothstep(.82, 1., x));
    float gap = 1. - .6 * exp(-sq((x - .2) * 10.));
    float jet = exp(-sq(p.y / (.045 + .07 * x))) * (1. - smoothstep(.04, .3, x));
    float h = max(jet * 1.45, d * gap * (1.15 - x * .8) * (.75 + n)) * (1. - u * u) * (1. - smoothstep(.8, 1., abs(p.y)));
    c = gas(h * 1.1) * smoothstep(.03, .3, h) * vCol.rgb;
    a = sat(d * .2) * (1. - u) * (1. - smoothstep(.8, 1., abs(p.y)));
  } else if (kind < 3.5) {
    vec4 nz = texture(tNoise, p * .35 + seed);
    float nz2 = texture(tNoise, p * 1.1 + seed * 2.).g;
    float rr = r + (nz.r - .5) * .07 + (nz2 - .5) * .015;
    float R = .8;
    float env = exp(-sq((rr - R + .1) * 7.));
    float wave = sin((rr - R) * 32. + nz.g) * env;
    float breakup = smoothstep(.25, .7, nz.g * .7 + nz2 * .5);
    float k = (1. - u) * (1. - u) * (1. - smoothstep(.88, 1., r)) * (.3 + .7 * breakup);
    vec3 eye = normalize(cameraPosition - vPos);
    float side = .55 + .45 * dot(d, vec2(.6, .8));
    float lit = max(wave, 0.) * side;
    vec3 sky = uSky * 1.2 + uSun * vCol.a * .15 * min(phase(dot(-eye, uToSun), .5), 4.);
    a = max(-wave, 0.) * .2 * k * power;
    c = sky * lit * .4 * k * power;
    finish(c, a);
    return;
  } else if (kind < 4.5 || kind > 5.5) {
    float n = texture(tNoise, d * .35 + seed).r;
    float m = texture(tNoise, p * .8 + seed * 1.3).b;
    float R = .78 + (n - .5) * .12;
    float thin = max(vCol.a, .2);
    R = mix(R, .9 + (n - .5) * .03, step(1.5, thin));
    float band = exp(-sq((r - R) * 22. * thin)) * smoothstep(.4, .8, n * .7 + m * .5);
    float inner = (1. - smoothstep(R - .4, R, r)) * smoothstep(.2, R, r) * .25 * smoothstep(.4, .8, m) / (thin * thin);
    float k = (band + inner) * (1. - u) * (1. - u) * power;
    if (uGrab.z > .5) {
      vec2 uv = gl_FragCoord.xy * uGrab.xy;
      float push = (r - R) * 9. * thin;
      vec2 g2 = vec2(dFdx(r), dFdy(r));
      g2 /= max(length(g2), 1e-6);
      vec2 off = g2 * push * exp(-push * push) * .025 * (1. - u) * power;
      vec3 seen = behind(uv - off);
      float cover = sat(exp(-push * push * .5) * 1.5) * (1. - u);
      finish(seen * cover + vCol.rgb * k * .16 * uGain, cover);
      return;
    }
    finish(vCol.rgb * k * .6 * uGain, k * .15);
    return;
  } else {
    float g = exp(-r * r * 5.) * (1. - smoothstep(.5, 1., r));
    c = vCol.rgb * g * (1. - u) * (1. - u);
  }
  finish(c * power * uGain, a);
}`

export class Flashes {
  readonly pool: Pool
  readonly bends: Pool
  private readonly air: Air

  constructor(air: Air, group: Group) {
    this.air = air
    const material = overlay(air.u, VERT, FRAG)
    this.pool = new Pool(96, 5, quad(), material, { name: 'flashes', order: 35, mirrored: true })
    this.bends = new Pool(16, 5, quad(), overlay(air.u, VERT, FRAG), { name: 'shocks', order: 8 })
    group.add(this.pool.mesh, this.bends.mesh)
  }

  add(
    kind: number,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    life: number,
    s0: number,
    s1: number,
    power: number,
    tint: Rgb,
    near = 0.1,
    wait = 0,
    extra = 1,
  ): void {
    const P = kind === SHOCK || kind === WAVE ? this.bends : this.pool
    const t = this.air.now + wait
    const o = P.take(t + life)
    P.put(o, x, y, z, t)
    P.put(o + 4, dx, dy, dz, life)
    P.put(o + 8, s0, s1, power, kind)
    P.put(o + 12, tint[0], tint[1], tint[2], this.air.dice.next())
    P.put(o + 16, near, this.air.dice.next() * 6.283, extra, 0)
  }
}
