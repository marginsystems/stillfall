import type { Group } from 'three'
import { HEAT, MOTION, STREAK } from './glsl.ts'
import type { Air } from './light.ts'
import { grid, overlay, Pool } from './pool.ts'
import type { Books } from './textures.ts'
import type { Rgb } from './util.ts'

export interface Book {
  first: number
  last: number
  pace: number
}
export const BURST: Book = { first: 0, last: 23, pace: 0.6 }
export const FLAME: Book = { first: 2, last: 23, pace: 1.5 }
export const ROLL: Book = { first: 24, last: 39, pace: 0.7 }
export const WISP: Book = { first: 40, last: 55, pace: 1 }

const VERT =
  MOTION +
  `
attribute vec4 iA, iB, iC, iD, iE, iF, iG, iH, iI;
varying vec4 vCell, vMix, vAt, vUse, vWall;
varying vec3 vR, vL, vT, vB, vF, vK, vPos, vTint, vHot;
vec3 mid, amb, sun;
vec3 side(vec3 n) {
  vec3 c = amb * (.72 + .32 * n.y) * 1.35;
  float d = max(dot(n, uToSun) * .9 + .1, 0.);
  c += sun * d * d * 1.8;
  for (int i = 0; i < 4; i++) {
    vec3 l = uFlashAt[i].xyz - mid;
    float q = dot(l, l);
    float e = max(dot(n, l) / sqrt(q + 1e-3), 0.);
    c += tame(uFlashCol[i] / (q + 1.), 1., 2.5) * e * e * .8;
  }
  return c;
}
vec2 cell(float n) { return n < 23.5 ? vec2(mod(n, 8.) / 8., .75 - floor(n / 8.) * .25) : vec2(mod(n - 24., 16.) / 16., .125 - floor((n - 24.) / 16.) * .125); }
float zoom(float n) { return .30 + .62 * pow(clamp(n / 23., 0., 1.), .68); }
void main() {
  vCell = vMix = vAt = vUse = vWall = vec4(0.);
  vR = vL = vT = vB = vF = vK = vPos = vTint = vHot = vec3(0.);
  float t = uNow - iA.w, u = t / max(iB.w, 1e-4);
  if (t < 0. || u >= 1. || iB.w <= 0.) { gl_Position = GONE; return; }
  vec2 at = position.xy;
  float big = step(iD.x, 23.5);
  float mode = iH.w;
  float low = step(1.5, mode);
  float e = (1. - exp(-iE.x * t)) / iE.x;
  float s = mix(iC.x, iC.y, 1. - pow(max(1. - u, 0.), iD.y));
  vec3 p = iA.xyz + iB.xyz * e + vec3(0., iE.y * t * t / (1. + t), 0.);
  p += uWind * .35 * t * t / (1. + t);
  mid = p; amb = iG.rgb; sun = uSun * iG.w * mix(1., .55, sat(1. - luma(iF.rgb) * 4.));
  vec3 eye = normalize(cameraPosition - p);
  vec3 right = safeNorm(cross(vec3(0., 1., 0.), eye) + vec3(1e-5, 0., 0.));
  vec3 up = cross(eye, right);
  if (low > .5) up = vec3(0., 1., 0.);
  float a = iC.z + iC.w * e;
  float flip = fract(iC.z * 13.7 + iA.w * 3.1) > .5 ? -1. : 1.;
  float aspect = iI.w;
  if (mode > .5) {
    vec2 d = vec2(dot(iH.xyz, right), dot(iH.xyz, up));
    float seen = length(d);
    if (low > .5) { flip = d.x < 0. ? -1. : 1.; a = 0.; aspect *= mix(.55, 1., abs(d.x)); }
    else {
      a = (seen > 1e-3 ? atan(d.y, d.x) : 0.) + (fract(iC.z) - .5) * .5 + iC.w * e;
      aspect *= mix(.6, 1., sat(seen * 1.2));
    }
  }
  vec3 x = right * cos(a) + up * sin(a), y = up * cos(a) - right * sin(a);
  if (low > .5 || mode < .5) x *= flip; else y *= flip;
  float all = (big > .5 ? 23. : iD.x < 39.5 ? 39. : 55.) - iD.x;
  float f = clamp(pow(max(u, 1e-5), iD.z) * all, 0., all - .001), n = floor(f);
  float w0 = mix(1., zoom(iD.x + n), big), w1 = mix(1., zoom(iD.x + n + 1.), big);
  vec2 from = vec2(big > .5 ? .33 : iD.x < 39.5 ? .20 : .5, low > .5 ? 0. : .5);
  vec2 q = from + (at * .5 + .5 - from) * w1;
  vec3 w = p + (x * (q.x - from.x) * 2. * aspect + y * (q.y - from.y) * mix(2., 1., low) / sqrt(aspect)) * s;
  float floorY = iE.w + .02;
  float under = floorY - w.y;
  float soft = 1.;
  if (under > 0.) {
    soft = low > .5 ? 1. : 1. - sat(under / (s * .45 + .05));
    w.y = floorY + under * .03;
    w += safeNorm(vec3(eye.x, 0., eye.z) + 1e-4) * under * .8;
  }
  vec3 wn = iI.xyz;
  if (dot(wn, wn) > .5) {
    float into = .03 - dot(w - iA.xyz, wn);
    if (into > 0.) { w += wn * into; soft *= 1. - .4 * sat(into / (s * .6 + .05)); }
  }
  vec4 mv = viewMatrix * vec4(w, 1.);
  vPos = w; vTint = iF.rgb;
  gl_Position = nearer(projectionMatrix * mv, mv.xyz, iE.z);
  vAt = vec4(q, fract(vec2(iA.w * 7.31 + iC.x * 31.7, iA.x * 5.17 + iC.y * 19.3)));
  vUse = vec4(w0, w1, from.x, big);
  vCell = vec4(cell(iD.x + n), cell(iD.x + n + 1.));
  float nearFade = smoothstep(.08 + s * .15, .3 + s * .9, -mv.z);
  float fadeIn = smoothstep(0., big > .5 ? .015 : .06, u);
  vMix = vec4(f - n, soft, iD.w * fadeIn * (1. - smoothstep(.65, 1., u)) * nearFade, u);
  vWall = vec4(low, iF.w > 0. ? 1. : 0., sat(1. - luma(iF.rgb) * 4.), 0.);
  vR = side(x) * iF.rgb; vL = side(-x) * iF.rgb; vT = side(y) * iF.rgb; vB = side(-y) * iF.rgb;
  vF = side(eye) * iF.rgb; vK = side(-eye) * iF.rgb * 1.1;
  vHot = vec3(iF.w * (1. - smoothstep(.6, .95, u)), 1. - smoothstep(.15, .85, u), s);
}`

const FRAG =
  HEAT +
  STREAK +
  `
uniform sampler2D tSolid, tLitA, tLitB;
varying vec4 vCell, vMix, vAt, vUse, vWall;
varying vec3 vR, vL, vT, vB, vF, vK, vPos, vTint, vHot;
void main() {
  float low = vWall.x, age = vMix.w, big = vUse.w;
  vec4 n = texture(tNoise, vAt.xy * .55 + vAt.zw);
  vec4 m = texture(tNoise, vAt.xy * 1.7 + vAt.wz);
  vec4 g = texture(tNoise, vAt.xy * 5.3 + vAt.zw * 3.);
  vec2 from = vec2(vUse.z, .5 - .5 * low);
  vec2 q = vAt.xy + (n.xy - .5) * vec2(.10, .10 - low * .03) * mix(1., .5, big) + (m.xy - .5) * mix(.035, .024, big) + (g.xy - .5) * .011 * big;
  vec2 size = mix(vec2(.0625, .125), vec2(.125, .25), big) * vec2(1., 1. - low * .5);
  vec2 q0 = vCell.xy + clamp(from + (q - from) / vUse.x, .012, .988) * size;
  vec2 q1 = vCell.zw + clamp(from + (q - from) / vUse.y, .012, .988) * size;
  vec2 a = mix(texture(tSolid, q0).rg, texture(tSolid, q1).rg, vMix.x);
  a *= a;
  float thin = smoothstep(0., 1., vMix.y);
  float tear = age * mix(.85, 1.3, big) - .25 + (n.x - .5) * .6;
  float k = vMix.z * thin * smoothstep(tear, tear + mix(.8, .55, big), sqrt(a.r) + (m.y - .5) * .35 + (g.x - .5) * .2 * big);
  k *= mix(1., smoothstep(-.005, .02, vAt.y) * smoothstep(0., .05 + .12 * n.x, vAt.y - .1 * smoothstep(.4, .66, m.x)) * (1. - smoothstep(.5, .98, vAt.y + (n.z - .5) * .5)), low);
  if (a.r * k < .003 && (vHot.x <= 0. || a.r * vMix.z < .01)) discard;
  float raw = a.r;
  a.r = mix(a.r, smoothstep(.04, .7, a.r * (1. + (m.y - .5) * .6 + (g.y - .5) * .4)), big * mix(.45, .8, vWall.y));
  vec3 la = mix(texture(tLitA, q0).rgb, texture(tLitA, q1).rgb, vMix.x);
  vec3 lb = mix(texture(tLitB, q0).rgb, texture(tLitB, q1).rgb, vMix.x);
  la *= la; lb *= lb;
  vec3 c = (vR * la.r + vL * la.g + vT * la.b + vB * lb.b + vK * lb.g) * .7 + vF * lb.r * .5;
  float deep = sat((la.r + la.g + la.b) / max(lb.r * 2.6, .02));
  c *= mix(mix(.55, .4, vWall.z), 1.15, deep * deep);
  c += (vR + vL + vT + vF) * .03 * (1. - vWall.z);
  c += vK * lb.g * lb.g * .6;
  c *= mix(1., 1.3, low);
  vec3 fire = vec3(0.);
  float body = mix(a.r, min(a.r * 1.7, 1.), vWall.z * (1. - big * .5)) * min(k, 1.);
  if (vHot.x > 0.) {
    float far = length((q - from) * vec2(1., 1. - low * .5));
    float core = 1. - smoothstep(.05, .5, far + (n.y - .5) * .25);
    float inner = sat(1. - (la.r + la.g + la.b + lb.b) * .55);
    float billow = m.a * .6 + n.a * .4;
    float relief = sat(la.b * .6 + lb.r * .5 + la.r * .3);
    float veins = texture(tNoise, q * 1.1 + vAt.zw * 2. + (n.xy - .5) * .3).a;
    float h = a.g * 1.1 + smoothstep(.05, .8, raw) * (.4 + .65 * core) * (.5 + .8 * inner) * (.3 + 1.3 * veins * (.6 + billow)) * (.6 + .8 * relief);
    float cool = 1. - vHot.y;
    h = max(h - cool * (.5 + .6 * n.g + .3 * m.x) - .16, 0.) * 1.35;
    float fold = texture(tNoise, q * vec2(1.3, 2.9) + vAt.wz * 5.).x;
    fold = 1. - min(abs(fold - .5) * 3., 1.);
    h *= .7 + .6 * fold * fold;
    float seam = smoothstep(.36, .7, billow + (veins - .5) * .7 + (g.x - .5) * .25);
    h *= mix(1., .12 + 1.25 * seam, .35 + .6 * smoothstep(.03, .4, age));
    float cap = mix(1.15, .9, smoothstep(.02, .3, age));
    h = cap * (1. - exp(-h * 1.3 / cap));
    float burn = smoothstep(.06, .34, h) * thin * min(vMix.z * 1.5, 1.);
    fire = ember(h * 1.1) * burn * vHot.x * 1.05 * uGain;
    body = max(body, burn * .9 * sat(raw * 3.));
    c *= 1. - burn * .8;
    c += flame(.35) * vHot.x * vHot.y * raw * .15 * uGain * (.3 + inner);
  }
  if (body < .003 && fire.r < .003) discard;
  finish(c * body + fire, body);
}`

export interface Puff {
  kind: Book
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  s0: number
  s1: number
  solid: number
  tint: Rgb
  shade: number
  heat: number
  drag: number
  lift: number
  near: number
  grow: number
  from: number
  long: number
  spin: number
  wait: number
  mode: number
  dx: number
  dy: number
  dz: number
  floor: number
  wx: number
  wy: number
  wz: number
  rush: number
}

const DEFAULTS: Puff = {
  kind: WISP,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  life: 2,
  s0: 0.2,
  s1: 0.6,
  solid: 0.6,
  tint: [0.5, 0.5, 0.5],
  shade: 1,
  heat: 0,
  drag: 3,
  lift: 0,
  near: 0.2,
  grow: 2.6,
  from: 0,
  long: 1,
  spin: 0.3,
  wait: 0,
  mode: 0,
  dx: 1,
  dy: 0,
  dz: 0,
  floor: 0,
  wx: 0,
  wy: 0,
  wz: 0,
  rush: 0,
}

export class Smoke {
  readonly pool: Pool
  readonly p: Puff = { ...DEFAULTS }
  live = 0
  private readonly air: Air
  private readonly store: Float32Array
  private readonly keys: Float32Array
  private readonly order: Uint16Array
  private readonly rush: Float32Array
  private next = 0
  private until = -1
  private ar = 0.3
  private ag = 0.3
  private ab = 0.3
  private lit = 1
  private ground = 0

  constructor(air: Air, books: Books, group: Group, count: number, mirrored: boolean) {
    this.air = air
    const material = overlay(
      { ...air.u, tSolid: { value: books.solid }, tLitA: { value: books.litA }, tLitB: { value: books.litB } },
      VERT,
      FRAG,
    )
    this.pool = new Pool(count, 9, grid(6), material, { name: mirrored ? 'blast smoke' : 'smoke', order: 20, mirrored })
    this.store = new Float32Array(count * this.pool.stride)
    this.keys = new Float32Array(count)
    this.order = new Uint16Array(count)
    this.rush = new Float32Array(count)
    group.add(this.pool.mesh)
  }

  site(x: number, y: number, z: number, floor?: number): void {
    const a = this.air.ambient(x, y, z)
    this.ar = a.r
    this.ag = a.g
    this.ab = a.b
    this.lit = this.air.sunlit(x, y, z)
    this.ground = floor ?? this.air.ground.floor(x, y, z)
  }

  begin(kind: Book, x: number, y: number, z: number): Puff {
    const p = Object.assign(this.p, DEFAULTS)
    p.kind = kind
    p.x = x
    p.y = y
    p.z = z
    p.floor = this.ground
    return p
  }

  emit(): void {
    const p = this.p
    const d = this.store
    const r = this.air.dice
    const o = this.next * this.pool.stride
    this.rush[this.next] = p.rush
    this.next = (this.next + 1) % this.pool.count
    const t = this.air.now + p.wait
    this.until = Math.max(this.until, t + p.life)
    const put = (i: number, a: number, b: number, c: number, e: number): void => {
      d[o + i] = a
      d[o + i + 1] = b
      d[o + i + 2] = c
      d[o + i + 3] = e
    }
    put(0, p.x, p.y, p.z, t)
    put(4, p.vx, p.vy, p.vz, p.life)
    put(8, p.s0, p.s1, r.next() * 6.283, p.spin * r.signed())
    put(12, Math.min(p.kind.first + p.from, p.kind.last - 1), p.grow, p.kind.pace, p.solid)
    put(16, p.drag, p.lift, p.near, p.floor)
    put(20, p.tint[0] * p.shade, p.tint[1] * p.shade, p.tint[2] * p.shade, p.heat)
    put(24, this.ar, this.ag, this.ab, this.lit)
    put(28, p.dx, p.dy, p.dz, p.mode)
    put(32, p.wx, p.wy, p.wz, p.long)
  }

  flush(lag = 0): void {
    const now = this.air.now
    if (now > this.until) {
      this.live = 0
      this.pool.show(0)
      return
    }
    const d = this.store
    const s = this.pool.stride
    const { eye, ahead } = this.air
    let live = 0
    for (let i = 0; i < this.pool.count; i++) {
      const j = i * s
      const life = d[j + 7]
      if (this.rush[i]) d[j + 3] -= lag * this.rush[i]
      const t = now - d[j + 3]
      if (life <= 0 || t < 0 || t >= life) continue
      const k = d[j + 16]
      const q = (1 - Math.exp(-k * t)) / k
      const key =
        (d[j] + d[j + 4] * q - eye.x) * ahead.x +
        (d[j + 1] + d[j + 5] * q - eye.y) * ahead.y +
        (d[j + 2] + d[j + 6] * q - eye.z) * ahead.z
      this.keys[i] = key
      let m = live++
      while (m > 0 && this.keys[this.order[m - 1]] < key) {
        this.order[m] = this.order[m - 1]
        m--
      }
      this.order[m] = i
    }
    const to = this.pool.data
    for (let m = 0; m < live; m++) {
      let a = this.order[m] * s
      for (let b = m * s, end = b + s; b < end;) to[b++] = d[a++]
    }
    this.live = live
    this.pool.show(live)
  }

  clear(): void {
    this.store.fill(0)
    this.next = 0
    this.until = -1
    this.live = 0
    this.pool.show(0)
  }
}
