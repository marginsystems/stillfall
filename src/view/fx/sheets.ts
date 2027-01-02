import { Vector3 } from 'three'
import type { Group, Texture } from 'three'
import { LIGHT, MOTION } from './glsl.ts'
import type { Air } from './light.ts'
import { grid, overlay, Pool } from './pool.ts'

const PAGES = 12
export const JET = 4

const VERT =
  MOTION +
  `
attribute vec4 iA, iB, iC, iD, iE;
varying vec2 vAt;
varying vec4 vCut, vHow, vOne;
varying vec3 vPos, vX, vY;
void main() {
  vAt = position.xy * .5 + .5; vCut = vHow = vOne = vec4(0.); vPos = vX = vY = vec3(0.);
  float t = uNow - iA.w;
  if (t < 0. || t > iB.w || iB.w <= 0.) { gl_Position = GONE; return; }
  float x = -.12 + 1.16 * vAt.x, y = 1.16 * (vAt.y - .5);
  float sp = length(iB.xyz), s = sp * iD.z;
  vec3 n = safeNorm(cross(iB.xyz, iC.xyz) + 1e-5);
  vec3 v = iB.xyz * x + iC.xyz * y + n * s * (y * y * 2.4 + x * (x - .5) * .7);
  vec3 p = path(iA.xyz, v, 2.6, 9.8, t);
  vX = safeNorm(iB.xyz + n * s * (1.4 * x - .35));
  vY = safeNorm(iC.xyz + n * s * 4.8 * y);
  vPos = p;
  vec4 mv = viewMatrix * vec4(p, 1.);
  float e = (1. - exp(-2.6 * t)) / 2.6;
  float on = max(e * iC.w / .168, 1.);
  float h = 1.3 * sqrt(max(1. - 1. / (on * on), 0.));
  vCut = vec4(.38 * sqrt(h / (h + 6.)), sp * e * 1.16 / 256., min(exp(-2.6 * t) * uShut * .008 / max(e, 1e-3), .3), iE.x);
  float page = sat(log(max(e, 1e-4) * iC.w / .028) / 1.792) * 11.;
  vHow = vec4(iD.y + page, iD.x, iD.w * smoothstep(.15, .6, -mv.z), iE.y);
  vOne = vec4(page / 11., fract(iD.z * 37.7 + iA.w * 5.3) * 60., smoothstep(.45, 1., t / iB.w), 0.);
  gl_Position = nearer(projectionMatrix * mv, mv.xyz, .1);
}`

const FRAG =
  LIGHT +
  `
uniform sampler2D tBook;
varying vec2 vAt;
varying vec4 vCut, vHow, vOne;
varying vec3 vPos, vX, vY;
float page(vec2 q, float n, vec2 gx, vec2 gy) { return textureGrad(tBook, (vec2(mod(n, 8.), 7. - floor(n / 8.)) + clamp(q, .004, .996)) / 8., gx, gy).r; }
float both(vec2 q, vec2 gx, vec2 gy) {
  float f = min(vHow.x, floor(vHow.x / 12. + .001) * 12. + 10.999);
  float n = floor(f);
  return mix(page(q, n, gx, gy), page(q, n + 1., gx, gy), f - n);
}
float high(float v) { float t = max(v - .5, 0.) * 2.; t = min(t * t, .9); return 6. * t / (1. - t); }
void main() {
  vec2 dx = dFdx(vAt), dy = dFdy(vAt), gx = dx / 8., gy = dy / 8.;
  vec2 q = vAt - vec2(.103, .5), go = q * vCut.z;
  float old = vOne.x, me = vOne.y, r = length(q);
  bool blood = vHow.y > .5;
  vec2 at = vAt + (texture(tNoise, vAt * .8 + me).xy - .5) * .05 * old;
  float mm = vCut.y * 1000.;
  float wide = blood ? min(4. / max(mm, .02), 16.) : 0.;
  if (wide > 2048. * max(length(gx), length(gy))) { gx = vec2(wide / 2048., 0.); gy = gx.yx; }
  float v = both(at, gx, gy);
  float e = max(fwidth(v), .02);
  float nz = texture(tNoise, at * 2.3 + me).b;
  float cut = .5 + .6 * smoothstep(-.1, .1, vOne.z * 1.25 - .12 - nz) + vCut.x * (.55 + .9 * nz) + .14 * old * smoothstep(.4, .7, texture(tNoise, vAt + me).r);
  cut += .4 * (1. - smoothstep(0., .25 * old + .01, r));
  float a = sat((v - cut) / e + .5);
  if (dot(go, go) * 65536. > 1.) {
    for (int i = 1; i < 4; i++) a += sat((both(at - go * float(i) * .3, gx, gy) - cut) / e + .5);
    a *= .25;
  }
  float d = max(max(1.2, wide * .4) / 256., (length(dx) + length(dy)) * .5);
  if (vPos.y < vCut.w || a * vHow.z < .01) discard;
  float h = high(v);
  vec2 g = (vec2(high(both(at + vec2(d, 0.), gx, gy)), high(both(at + vec2(0., d), gx, gy))) - h) / (d * 256.);
  g += (texture(tNoise, vAt * 3. + me).xy - .5) * .8 * min(h * .5, 1.);
  g /= 1. + .25 * length(g);
  vec3 eye = normalize(cameraPosition - vPos);
  vec3 f = safeNorm(cross(vX, vY));
  if (dot(f, eye) < 0.) f = -f;
  vec3 n = safeNorm(f - vX * g.x - vY * g.y);
  vec3 sun = uSun * vHow.w;
  float spec = pow(max(dot(n, safeNorm(uToSun + eye)), 0.), 60.);
  float fwd = phase(dot(-eye, uToSun), .6);
  float rim = 1. - max(dot(n, eye), 0.);
  rim *= rim;
  vec3 fl = tame(flashes(vPos), 1., 3.);
  float k = a * min(vHow.z, 1.);
  if (!blood) {
    vec3 c = sun * (min(spec * 5., 5.) + min(fwd, 5.) * (.1 + .4 * rim) + .12) + hemi(n) * (.5 + .7 * rim) + uAmb * .4 + fl * .5;
    finish(c * vec3(.92, .97, 1.) * k * .8, k * .3);
  } else {
    vec3 skin = vec3(.09, .006, .005);
    vec3 c = skin * (uAmb * 1.3 + sun * (.5 + .5 * max(dot(n, uToSun), 0.)) + fl) + sun * spec * .5 + hemi(n) * rim * .06;
    k *= .9;
    finish(c * k, k);
  }
}`

export class Sheets {
  readonly pool: Pool
  private readonly air: Air
  private readonly e = new Vector3()
  private readonly d = new Vector3()
  private readonly s = new Vector3()
  private readonly n = new Vector3()

  constructor(air: Air, book: Texture, group: Group) {
    this.air = air
    this.pool = new Pool(48, 5, grid(5), overlay({ ...air.u, tBook: { value: book } }, VERT, FRAG), {
      name: 'sheets',
      order: 28,
    })
    group.add(this.pool.mesh)
  }

  add(
    blood: boolean,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    speed: number,
    wide: number,
    which: number,
    life: number,
    thick: number,
    floor: number,
    lit: number,
    wait = 0,
    turn = 1,
  ): void {
    const r = this.air.dice
    const e = this.e.set(this.air.eye.x - x, this.air.eye.y - y, this.air.eye.z - z).normalize()
    const d = this.d.set(dx, dy, dz).normalize()
    d.addScaledVector(e, -d.dot(e) * 0.6).normalize()
    const s = this.s.crossVectors(e, d)
    if (s.lengthSq() < 1e-6) s.set(0, 1, 0)
    s.normalize()
    const a = r.signed() * 0.65 * turn
    const c = Math.cos(a) * (r.next() < 0.5 ? -1 : 1)
    const sn = Math.sin(a)
    const n = this.n.crossVectors(d, s)
    const w = speed * wide
    const t = this.air.now + wait
    const P = this.pool
    const o = P.take(t + life)
    P.put(o, x, y, z, t)
    P.put(o + 4, d.x * speed, d.y * speed, d.z * speed, life)
    P.put(o + 8, (s.x * c + n.x * sn) * w, (s.y * c + n.y * sn) * w, (s.z * c + n.z * sn) * w, 1)
    P.put(o + 12, blood ? 1 : 0, (which < 0 ? r.int(4) : which) * PAGES, (c < 0 ? -1 : 1) * r.range(0.1, 0.5), thick)
    P.put(o + 16, floor + 0.002, lit, 0, 0)
  }
}
