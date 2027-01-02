import { Quaternion, Vector3 } from 'three'
import type { BufferGeometry, Group, ShaderMaterial } from 'three'
import type { Pane, Vec3 } from '../../sim/level.ts'
import { Bodies } from './bodies.ts'
import { fracture } from './fracture.ts'
import { LIGHT } from './glsl.ts'
import type { Hang } from './bodies.ts'
import type { Air } from './light.ts'
import { overlay, Pool, shape } from './pool.ts'

function prism(): BufferGeometry {
  const p: number[] = []
  const put = (c: number, side: number, face: number): void => {
    p.push(c, side, face)
  }
  put(0, 1, 0)
  put(1, 1, 0)
  put(2, 1, 0)
  put(0, -1, 0)
  put(2, -1, 0)
  put(1, -1, 0)
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3
    const f = i + 1
    put(i, 1, f)
    put(i, -1, f)
    put(j, 1, f)
    put(j, 1, f)
    put(i, -1, f)
    put(j, -1, f)
  }
  return shape(p, [])
}

export const SHARD_V = `
uniform float uBend;
attribute vec4 iA, iB, iC, iD, iE, iF;
varying vec3 vPos, vN, vBary, vAmb;
varying vec4 vHow;
varying vec2 vLoc;
varying float vSide;
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec2 corner(float c) { return c < .5 ? iC.xy : c < 1.5 ? iC.zw : iD.xy; }
void main() {
  float c = position.x, side = position.y, face = position.z;
  float grow = iA.w * (iF.z > 0. ? clamp(.9 + distance(cameraPosition, iA.xyz) * .04, 1., 1.5) : 1.);
  vec2 k = corner(c);
  float own = iF.z > 0. ? 1. : 0.;
  float th = mix(.0014, .0004, own) * grow;
  vec3 l = vec3(k.x * grow, side * th, -k.y * grow);
  vec3 n = vec3(0., side, 0.);
  if (face > .5) {
    vec2 a = corner(face - 1.), b = corner(mod(face, 3.));
    vec2 e = safeNorm(vec3(b - a, 0.)).xy;
    n = vec3(e.y, 0., e.x);
  }
  vPos = iA.xyz + turn(iB, l);
  vBary = vec3(c < .5 ? 1. : 0., c > .5 && c < 1.5 ? 1. : 0., c > 1.5 ? 1. : 0.);
  vHow = vec4(face > .5 ? 1. : 0., iD.z, iD.w, iE.x);
  vAmb = iE.yzw;
  vLoc = (k + iF.xy) / (iF.z > 0. ? iF.z : 1.);
  if (face < .5 && own > .5) n = side * normalize(vec3(vLoc.x * uBend, 1., -vLoc.y * uBend));
  vSide = side;
  vN = turn(iB, n);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}`

export const CHIP = `
float chip(vec3 b, vec2 at, float seed) {
  vec3 h = hash3(seed * 61.);
  vec3 t = b.yzx / max(b.yzx + b.zxy, vec3(1e-4));
  t = pow(t, .6 + h.zxy);
  vec3 e = b - 4. * t * (1. - t) * h * h * .22;
  float nick = max(texture(tNoise, at * 1.3 + seed).g - .6, 0.) * .2;
  return min(e.x, min(e.y, e.z)) - nick;
}
`

const FRAG =
  LIGHT +
  `
varying vec3 vPos, vN, vBary, vAmb;
varying vec4 vHow;
varying vec2 vLoc;
void main() {
  vec3 eye = normalize(cameraPosition - vPos);
  vec3 n = normalize(vN);
  if (dot(n, eye) < 0.) n = -n;
  float wall = vHow.x, seed = vHow.y, lit = vHow.z, fresh = vHow.w;
  vec3 fw = fwidth(vBary);
  vec3 e3 = vBary / max(fw, vec3(1e-5));
  float edgePx = min(e3.x, min(e3.y, e3.z));
  float which = e3.x <= edgePx ? 0. : e3.y <= edgePx ? 1. : 2.;
  float wob = texture(tNoise, vLoc * 1.3 + seed).r - .5;
  vec3 jit = (hash3(seed * 91.) - .5) * .25;
  vec3 fn = normalize(n + jit + vec3(wob, wob * .5, -wob) * .1);
  float ndv = sat(dot(fn, eye));
  float F = .04 + .96 * pow(1. - ndv, 5.);
  vec3 R = reflect(-eye, fn);
  vec3 sun = uSun * (.15 + .85 * lit);
  float sky = smoothstep(-.1, .25, R.y);
  float az = atan(R.z, R.x);
  float var = textureLod(tNoise, vec2(az * .5, R.y * .6), 0.).r;
  float open = .35 + .65 * lit;
  vec3 env = mix(uEarth * .3 + vAmb * .2, mix(vAmb * 1.2, uSky * (.8 + 1.2 * var), open), sky);
  float s = max(dot(R, uToSun), 0.);
  float glint = pow(s, 300.) * 50. + pow(s, 30.) * .8;
  float thru = pow(max(dot(-eye, uToSun), 0.), 6.);
  vec3 key = safeNorm(vec3(-uToSun.x, .8, -uToSun.z) + (hash3(seed * 17.) - .5) * 1.2);
  float sparkle = pow(max(dot(R, key), 0.), 120.) * 10. + pow(max(dot(R, safeNorm(uToSun * vec3(1., -1., 1.) + jit * 3.)), 0.), 80.) * 6.;
  vec3 fl = tame(flashes(vPos), 2., 8.);
  vec3 tint = vec3(.7, .92, .85);
  float pick = hash1(seed * 57. + which * 3.3);
  float rim = (1. - smoothstep(.0, 1., edgePx)) * (1. - wall) * (.06 + .94 * pick * pick * pick);
  float moving = sat(fresh * 4.);
  vec3 edgeLight = (uSky * .35 * open + vAmb * .3 + sun * (.1 + thru * 1.2) + fl) * tint * mix(.45, 1., moving);
  vec3 c = vec3(0.);
  float a = 0.;
  if (wall > .5) {
    c = edgeLight * (.25 + .7 * pick) + sun * (glint * .2 + sparkle * .3);
    a = .25;
  } else {
    float refl = mix(.5, 1., moving) * (F * .6 + .03 + .08 * fract(seed * 3.7) * var);
    c = env * refl + vAmb * vec3(.02, .04, .035) + sun * (glint + sparkle * (.3 + .7 * moving)) + fl * (F * 1.5 + .03);
    c += edgeLight * rim * (.5 + .6 * moving);
    float sheen = smoothstep(.55, .8, texture(tNoise, vLoc * .8 + R.xy * .5).g) * .08;
    c += uSky * sheen * open;
    a = sat(.05 + refl * .45 + rim * .25);
  }
  c += sun * thru * rim * .8 * tint;
  finish(tame(c, 4. * uGain, 12. * uGain), a);
}`

const Y = new Vector3(0, 1, 0)

interface Own {
  material: ShaderMaterial
  name: string
  order: number
}

export class Glass {
  readonly body: Bodies
  readonly pool: Pool
  readonly form: Float32Array
  private readonly air: Air
  private readonly q = new Quaternion()
  private readonly tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2)

  constructor(air: Air, group: Group, count = 2400, own: Own | null = null) {
    this.air = air
    this.body = new Bodies(count, { bounce: 0.22, grip: 0.55, drag: 0.5, rest: 0.4, flat: 'y' })
    this.form = new Float32Array(count * 14)
    const { material, name, order } = own ?? {
      material: overlay({ ...air.u, uBend: { value: 0 } }, SHARD_V, FRAG),
      name: 'glass',
      order: 6,
    }
    this.pool = new Pool(count, 6, prism(), material, { name, order })
    group.add(this.pool.mesh)
  }

  shatter(pane: Pane, at: Vec3, dir: Vec3): void {
    const { dice, ground } = this.air
    const cos = Math.cos(pane.yaw)
    const sin = Math.sin(pane.yaw)
    const rx = at[0] - pane.c[0]
    const rz = at[2] - pane.c[2]
    const ix = rx * cos - rz * sin
    const iy = at[1] - pane.c[1]
    const shards = fracture(pane.w, pane.h, ix, iy, dice)
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1
    const dx = dir[0] / dl
    const dy = dir[1] / dl
    const dz = dir[2] / dl
    const amb = this.air.ambient(pane.c[0], pane.c[1], pane.c[2])
    const [ar, ag, ab] = [amb.r, amb.g, amb.b]
    const lit = Math.max(
      this.air.sunlit(at[0] - dx * 0.2, at[1], at[2] - dz * 0.2),
      this.air.sunlit(at[0] + dx * 0.2, at[1], at[2] + dz * 0.2),
    )
    const reach = Math.hypot(pane.w, pane.h) * 0.5
    this.q.setFromAxisAngle(Y, pane.yaw).multiply(this.tilt)
    const b = this.body
    for (const s of shards) {
      const x = pane.c[0] + s.x * cos
      const y = pane.c[1] + s.y
      const z = pane.c[2] - s.x * sin
      const ox = s.x - ix
      const oy = s.y - iy
      const ol = Math.hypot(ox, oy) || 1
      const near = Math.exp(-s.dist / (0.35 + reach * 0.25))
      const small = Math.min(1.5, 0.08 / Math.sqrt(s.area))
      const push = (0.5 + 5.5 * near * near + 1.2 * near) * dice.range(0.6, 1.4) * (0.7 + 0.4 * small)
      const out = (0.3 + 2.2 * near) * dice.range(0.5, 1.5)
      const vx = dx * push + ((ox * cos) / ol) * out + dice.signed() * 0.3
      const vy = dy * push + (oy / ol) * out + dice.range(0, 0.6)
      const vz = dz * push - ((ox * sin) / ol) * out + dice.signed() * 0.3
      const floor = ground.floor(x + dx * 0.6, y, z + dz * 0.6)
      const i = b.add(
        x,
        y,
        z,
        vx,
        vy,
        vz,
        floor,
        0.004 + dice.next() * 0.01,
        dice.range(14, 22),
        (2 + 22 * near) * dice.range(0.5, 1.5),
        dice,
      )
      this.q.toArray(b.rot, i * 4)
      b.wait[i] = Math.max(0, s.dist - 0.15) * dice.range(0.04, 0.16)
      this.form.set([s.ax, s.ay, s.bx, s.by, s.cx, s.cy, dice.next(), lit, ar, ag, ab, s.x, s.y, 0], i * 14)
    }
  }

  update(dt: number, hang?: Hang): void {
    const b = this.body
    if (!b.used && !b.dirty) return
    b.step(dt, hang)
    if (!b.dirty) return
    b.dirty = false
    const P = this.pool
    const f = this.form
    let n = 0
    for (let i = 0; i < b.used; i++) {
      if (!b.state[i]) continue
      const o = n++ * 24
      const j = i * 3
      const k = i * 14
      P.put(o, b.pos[j], b.pos[j + 1], b.pos[j + 2], Math.min(1, b.life[i] - b.age[i]))
      P.put(o + 4, b.rot[i * 4], b.rot[i * 4 + 1], b.rot[i * 4 + 2], b.rot[i * 4 + 3])
      P.put(o + 8, f[k], f[k + 1], f[k + 2], f[k + 3])
      P.put(o + 12, f[k + 4], f[k + 5], f[k + 6], f[k + 7])
      P.put(o + 16, b.state[i] === 2 ? 0 : Math.max(0.25, 1 - b.age[i] * 4), f[k + 8], f[k + 9], f[k + 10])
      P.put(o + 20, f[k + 11], f[k + 12], f[k + 13], 0)
    }
    P.show(n)
  }

  clear(): void {
    this.body.clear()
    this.update(0)
  }
}
