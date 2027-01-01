import type { Group } from 'three'
import { GRAB, HEAT, LIGHT, MOTION } from './glsl.ts'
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
  float s = mix(iC.x, iC.y, 1. - pow(max(1. - u, 0.), 3.));
  vec3 p = iA.xyz;
  vec3 eye = normalize(cameraPosition - p);
  vec3 right = safeNorm(cross(vec3(0., 1., 0.), eye) + vec3(1e-5, 0., 0.));
  vec3 up = cross(eye, right);
  float facing = 1.;
  vec3 w;
  float c = cos(iE.y), sn = sin(iE.y);
  vec2 rot = vec2(at.x * c - at.y * sn, at.x * sn + at.y * c);
  if (kind > 1.5 && kind < 2.5) {
    vec3 d = iB.xyz;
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
  LIGHT +
  GRAB +
  `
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
    vec2 q = p;
    float tear = (fbm(q * 3. + seed) - .5) * .7 * smoothstep(.05, .4, r);
    float h = smoothstep(.75, .05, r + tear) * (1. - u);
    h = max(h - u * .6 * vnoise(q * 6. + seed), 0.);
    c = flame(h * 1.25) * (h * 1.5 + 5. * h * h * h) * vCol.rgb + vCol.rgb * vec3(1., .6, .3) * exp(-r * 5.) * .2 * (1. - u) * smoothstep(1., .6, r);
  } else if (kind < 1.5) {
    float arms = 5. + floor(fract(seed * .37) * 3.);
    float ang = atan(p.y, p.x) + (vnoise(p * 4. + seed) - .5) * .35 * r;
    float part = (ang / 6.2832 + .5) * arms;
    float h = 0.;
    for (int j = -1; j <= 1; j++) {
      float cellI = floor(part) + float(j);
      float id = mod(cellI, arms);
      float jit = (hash1(id * 1.7 + seed) - .5) * .5;
      float f = (part - cellI - .5 - jit) / arms * 6.2832;
      float len = .4 + .58 * hash1(id + seed);
      float along = r / len;
      float across_ = abs(sin(f)) * r;
      float wid = (.07 + .09 * hash1(id * 3.1 + seed)) * pow(sat(1. - along), .7) * smoothstep(-.1, .25, along) + .015;
      float tear = fbm(vec2(along * 5. - u * 2. + id * 3., f * 6.) + seed);
      float t = smoothstep(wid, wid * .1, across_ + (tear - .5) * wid * 1.6) * step(0., cos(f)) * (1. - smoothstep(.6, 1., along));
      h = max(h, t * (1.05 - along * .75) * (.7 + .6 * tear));
    }
    float core = exp(-r * r * 90.);
    float inner = exp(-r * r * 22.) * (.6 + .6 * vnoise(p * 8. + seed));
    h = (max(h, inner * .8) + core * .5) * (1. - u * u);
    c = flame(h * 1.2) * smoothstep(.05, .3, h) * (h * 2. + 6. * h * h * h) * vCol.rgb;
    c += vec3(1., .45, .15) * exp(-r * 5.) * .18 * (1. - u) * smoothstep(1., .5, r);
  } else if (kind < 2.5) {
    float x = p.x * .5 + .5;
    float y = p.y + (vnoise(vec2(x * 4. + seed, u * 3.)) - .5) * .35 * x;
    float n = fbm(vec2(x * 6. - u * 3. + seed, y * 3. + seed));
    float fine = vnoise(vec2(x * 14. + seed, y * 8.));
    float jet = exp(-sq(y / (.07 + .1 * x))) * (1. - smoothstep(.1, .45, x));
    float bx = sat((x - .12) / .88);
    float prof = pow(sin(3.1416 * pow(bx, .55)), .8) * .8;
    float petals = .65 + .35 * cos(y * 9. + seed);
    float body = smoothstep(prof, prof * .1, abs(y) + (n - .5) * .8 * (.3 + bx)) * step(.001, prof) * petals;
    float h = max(jet * 1.1, body * (1.1 - bx * .8) * (.65 + .7 * n) * (.85 + .3 * fine));
    h *= (1. - u * u) * smoothstep(1., .8, abs(p.y));
    c = flame(h * 1.2) * smoothstep(.05, .3, h) * (h * 2. + 6. * h * h * h) * vCol.rgb;
  } else if (kind < 3.5) {
    vec4 nz = texture(tNoise, p * .35 + seed);
    float nz2 = texture(tNoise, p * 1.1 + seed * 2.).g;
    float rr = r + (nz.r - .5) * .07 + (nz2 - .5) * .015;
    float R = .8;
    float env = exp(-sq((rr - R + .1) * 7.));
    float wave = sin((rr - R) * 32. + nz.g) * env;
    float breakup = smoothstep(.25, .7, nz.g * .7 + nz2 * .5);
    float k = (1. - u) * (1. - u) * smoothstep(1., .88, r) * (.3 + .7 * breakup);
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
    float band = exp(-sq((r - R) * 22.)) * smoothstep(.4, .8, n * .7 + m * .5);
    float inner = smoothstep(R, R - .4, r) * smoothstep(.2, R, r) * .25 * smoothstep(.4, .8, m);
    float k = (band + inner) * (1. - u) * (1. - u) * power;
    if (uGrab.z > .5) {
      vec2 uv = gl_FragCoord.xy * uGrab.xy;
      float push = (r - R) * 9.;
      vec2 g2 = vec2(dFdx(r), dFdy(r));
      g2 /= max(length(g2), 1e-6);
      vec2 off = g2 * push * exp(-push * push) * .025 * (1. - u) * power;
      vec3 seen = behind(uv - off);
      float cover = sat(exp(-push * push * .5) * 1.5) * (1. - u);
      finish(seen * cover + vCol.rgb * k * .35 * uGain, cover);
      return;
    }
    finish(vCol.rgb * k * .6 * uGain, k * .15);
    return;
  } else {
    float g = exp(-r * r * 5.) * smoothstep(1., .5, r);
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
