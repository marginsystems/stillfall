import { BackSide, Mesh, SphereGeometry, Vector3, Vector4 } from 'three'
import type { Color, Group, ShaderMaterial } from 'three'
import { CLOUD_ROOM, PUFFS, puffPlace, puffSize, thickOf } from '../../sim/smoke.ts'
import type { Cloud } from '../../sim/types.ts'
import { Depth } from './depth.ts'
import { COVER, LIGHT } from './glsl.ts'
import type { Air } from './light.ts'
import { overlay } from './pool.ts'
import type { Uniforms } from './pool.ts'

const SEEN = 1.5
const MARGIN = 1.9

const VERT = `
uniform vec4 uCloud, uDepth;
varying vec3 vPos;
void main() {
  vPos = uCloud.xyz + position * uCloud.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
  vec4 middle = projectionMatrix * viewMatrix * vec4(uCloud.xyz, 1.);
  if (uDepth.z == 0. && middle.w > .1) gl_Position.z = middle.z / middle.w * gl_Position.w;
}`

const FRAG =
  LIGHT +
  COVER +
  `
uniform vec4 uPuff[${PUFFS}];
uniform vec4 uCloud, uDepth;
uniform vec3 uHow, uAround, uAhead;
uniform highp sampler2D tDepth;
varying vec3 vPos;
vec3 rough(vec3 p, vec3 w) {
  return texture(tNoise, p.zy).rgb * w.x + texture(tNoise, p.xz).gbr * w.y + texture(tNoise, p.xy).brg * w.z;
}
void main() {
  vec3 eye = cameraPosition, d = safeNorm(vPos - eye), away = eye - uCloud.xyz;
  float far = 1e4;
  if (uDepth.z > 0.) {
    float z = texture(tDepth, gl_FragCoord.xy * uDepth.zw).r;
    far = uDepth.x * uDepth.y / (uDepth.y - z * (uDepth.y - uDepth.x)) / max(dot(d, uAhead), .05);
  }
  float base = max(length(away) - uCloud.w, 0.);
  float sum = 0., all = 0., front = 0.;
  vec3 n = vec3(0.);
  for (int i = 0; i < ${PUFFS}; i++) {
    vec3 to = uPuff[i].xyz - eye;
    float s = uPuff[i].w, t = dot(to, d), off = (dot(to, to) - t * t) / (s * s);
    if (off > 6.) continue;
    float tau = (exp(-off) - .00248) * s * (tanh(1.2 * (far - t) / s) + tanh(1.2 * t / s));
    if (tau <= 0.) continue;
    float e = clamp(t - s * exp(-off * .5), 0., far);
    float k = tau * exp((base - e) * 1.5);
    sum += tau; all += k; front += k * e; n += k * (d * e - to) / s;
  }
  float tau = sum * uHow.x * .8862;
  if (tau < .004) discard;
  front /= max(all, 1e-6);
  n = safeNorm(n + vec3(0., 1e-5, 0.));
  vec3 p = eye + d * front, q = p - uCloud.xyz;
  vec3 w = abs(d) + abs(n) * .2 + .05; w *= w; w /= w.x + w.y + w.z;
  vec3 drift = vec3(.012, -.02, .009) * uHow.y + uHow.z;
  vec3 a = rough(q * .085 + drift, w), b = rough(q * .23 - drift * 1.7, w), c = rough(q * .71 + drift * 2.3, w);
  vec3 bump = (a - .5) * 1.1 + (b - .5) * .8 + (c - .5) * .35;
  float body = (a.x - .5) * 1.2 + (b.y - .5) * .8 + (c.z - .5) * .4;
  float close = smoothstep(.1, 1.6, front);
  tau *= mix(1., smoothstep(-.35, .75, tau * .7 + body * 1.5), .25 + .75 * close);
  float solid = 1. - exp(-tau * ${SEEN.toFixed(1)});
  n = safeNorm(n + bump * 1.3 * close);
  float up = dot(q, uToSun) / uCloud.w;
  float lit = sunAt(p, coverAt(p.xz)) * mix(.16, 1., smoothstep(-.55, .5, up + body * .35));
  float facing = dot(n, uToSun) * .5 + .5;
  float back = pow(sat(dot(d, uToSun)), 6.) * exp(-tau * .8);
  vec3 light = uAround * (.95 + .4 * n.y) + uSun * lit * (facing * facing * .95 + back * 1.5);
  vec3 near = flashes(p);
  light += tame(near, 1., 3.) * .35;
  float fold = mix(1., mix(.62, 1.12, smoothstep(-.5, .45, body)), close);
  vec3 tint = vec3(.79, .785, .76);
  finish(light * tint * fold * solid, solid);
}`

interface Shown {
  mesh: Mesh<SphereGeometry, ShaderMaterial>
  puffs: Vector4[]
  cloud: Vector4
  how: Vector3
  around: Vector3
  id: number
}

export class Clouds {
  private readonly shown: Shown[]
  private readonly depth = new Depth()
  private readonly ahead = new Vector3()
  private readonly air: Air

  constructor(air: Air, group: Group) {
    this.air = air
    const ball = new SphereGeometry(1, 20, 14)
    const first = overlay({}, VERT, FRAG, { side: BackSide, depthTest: false })
    this.shown = Array.from({ length: CLOUD_ROOM }, () => {
      const puffs = Array.from({ length: PUFFS }, () => new Vector4(0, -99, 0, 1))
      const s = { puffs, cloud: new Vector4(0, -99, 0, 1), how: new Vector3(), around: new Vector3(), id: -1 }
      const own: Uniforms = {
        uPuff: { value: puffs },
        uCloud: { value: s.cloud },
        uHow: { value: s.how },
        uAround: { value: s.around },
        uAhead: { value: this.ahead },
      }
      const material = first.clone()
      material.uniforms = { ...air.u, ...this.depth.u, ...own }
      const mesh = new Mesh(ball, material)
      mesh.name = 'fx cloud'
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      mesh.visible = false
      this.depth.attach(mesh)
      group.add(mesh)
      return { ...s, mesh }
    })
  }

  set(list: readonly Cloud[]): void {
    const eye = this.air.eye
    const ids = new Set(list.map((c) => c.id))
    for (const s of this.shown) if (!ids.has(s.id)) s.id = -1
    for (const c of list) {
      const s = this.shown.find((x) => x.id === c.id) ?? this.shown.find((x) => x.id < 0)
      if (!s) continue
      if (s.id !== c.id) {
        s.id = c.id
        const sky: Color = this.air.ambient(c.at[0], c.at[1], c.at[2])
        s.around.set(sky.r, sky.g, sky.b)
      }
      let reach = 0
      c.puffs.forEach((p, i) => {
        const at = puffPlace(c, p)
        const size = puffSize(c, p)
        s.puffs[i].set(at[0], at[1], at[2], size)
        reach = Math.max(reach, Math.hypot(at[0] - c.at[0], at[1] - c.at[1], at[2] - c.at[2]) + size * MARGIN)
      })
      s.cloud.set(c.at[0], c.at[1], c.at[2], reach)
      s.how.set(thickOf(c.age), c.age, (c.id % 97) * 0.137)
      s.mesh.renderOrder = 33 - Math.hypot(c.at[0] - eye.x, c.at[1] - eye.y, c.at[2] - eye.z) * 1e-3
    }
    for (const s of this.shown) s.mesh.visible = s.id >= 0
  }

  look(camera: Depth['camera']): void {
    this.depth.camera = camera
    this.ahead.copy(this.air.ahead)
  }

  clear(): void {
    this.set([])
  }
}
