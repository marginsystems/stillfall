import { BufferGeometry, Float32BufferAttribute, FrontSide, ShaderMaterial } from 'three'
import { LIGHT } from './glsl.ts'
import { fragment, vertex } from './pool.ts'
import type { Uniforms } from './pool.ts'
import { TOWN } from './town.ts'

type Ring = readonly [radius: number, along: number, part: number]

export function lathe(rings: readonly Ring[], sides: number): BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const part: number[] = []
  const index: number[] = []
  const z0 = rings[0][1]
  const z1 = rings[rings.length - 1][1]
  const segN = (i: number): [number, number] => {
    const dr = rings[i + 1][0] - rings[i][0]
    const dz = rings[i + 1][1] - rings[i][1]
    const l = Math.hypot(dr, dz) || 1
    return [dz / l, -dr / l]
  }
  for (let i = 0; i < rings.length - 1; i++) {
    const base = pos.length / 3
    const own = segN(i)
    for (const k of [i, i + 1]) {
      const other = k === i ? i - 1 : i + 1
      let [nr, nz] = own
      if (other >= 0 && other < rings.length - 1) {
        const o = segN(other)
        if (o[0] * nr + o[1] * nz > 0.8) {
          nr += o[0]
          nz += o[1]
          const l = Math.hypot(nr, nz)
          nr /= l
          nz /= l
        }
      }
      const [r, z] = rings[k]
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2
        const c = Math.cos(a)
        const sn = Math.sin(a)
        pos.push(c * r, sn * r, z)
        nor.push(c * nr, sn * nr, nz)
        uv.push(s / sides, (z - z0) / (z1 - z0))
        part.push(rings[i][2])
      }
    }
    for (let s = 0; s < sides; s++) {
      const a = base + s
      const b = a + sides + 1
      index.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setAttribute('part', new Float32BufferAttribute(part, 1))
  g.setIndex(index)
  return g
}

const GIRTH = 0.128
const NOSE = 0.53
const SHOULDER = -0.03

function ogive(along: number): number {
  const arc = (GIRTH * GIRTH + NOSE * NOSE) / (2 * GIRTH)
  return Math.sqrt(arc * arc - along * along) + GIRTH - arc
}

export function bulletRings(detail: number): Ring[] {
  const R = GIRTH
  const rings: Ring[] = [
    [0, -0.485, 1],
    [R * 0.5, -0.485, 1],
    [R * 0.56, -0.492, 0],
    [R * 0.62, -0.5, 0],
    [R * 0.72, -0.5, 0],
    [R * 0.78, -0.494, 0],
    [R * 0.8, -0.484, 0],
    [R * 0.985, -0.372, 0],
    [R, -0.356, 0],
    [R, -0.215, 0],
    [R * 0.99, -0.208, 2],
    [R * 0.945, -0.202, 2],
    [R * 0.945, -0.162, 2],
    [R * 0.99, -0.156, 2],
    [R, -0.149, 0],
    [R, SHOULDER, 0],
  ]
  const tip = 0.87
  for (let i = 1; i <= detail; i++) {
    const t = (i / detail) * tip
    rings.push([ogive(t * NOSE), SHOULDER + t * NOSE, 0])
  }
  const mouth = ogive(tip * NOSE)
  const z = SHOULDER + tip * NOSE
  rings.push([mouth * 0.93, z + 0.002, 3])
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 0.5
    rings.push([mouth * 0.93 * Math.cos(a), z + 0.002 + Math.sin(a) * 0.052, 3])
  }
  return rings
}

export const CASING: Ring[] = [
  [0, -0.5, 1],
  [0.05, -0.5, 1],
  [0.055, -0.5, 0],
  [0.12, -0.5, 0],
  [0.12, -0.47, 0],
  [0.1, -0.46, 0],
  [0.1, -0.43, 0],
  [0.118, -0.41, 0],
  [0.112, 0.25, 0],
  [0.085, 0.35, 0],
  [0.085, 0.5, 0],
  [0.072, 0.5, 2],
  [0.072, 0.1, 2],
  [0, 0.1, 2],
]

const VERT = `
attribute float part;
attribute vec4 iA, iB, iC, iD;
varying vec3 vPos, vN, vT, vAx, vLocal, vAmb;
varying vec2 vUv;
varying vec4 vHow;
varying float vPart;
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 sc = vec3(iC.x, iC.x, iA.w);
  vec3 w = iA.xyz + turn(iB, position * sc);
  vPos = w;
  vN = turn(iB, normal);
  vAx = turn(iB, vec3(0., 0., 1.));
  vT = turn(iB, safeNorm(vec3(-position.y, position.x, 0.) + vec3(1e-6, 0., 0.)));
  vLocal = position;
  vUv = uv;
  vPart = part;
  vHow = vec4(iC.yzw, iD.x);
  vAmb = iD.yzw;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`

const FRAG =
  LIGHT +
  TOWN +
  `
uniform vec3 uAlloy;
uniform float uKind;
varying vec3 vPos, vN, vT, vAx, vLocal, vAmb;
varying vec2 vUv;
varying vec4 vHow;
varying float vPart;
void main() {
  vec3 n = normalize(vN);
  vec3 eye = normalize(cameraPosition - vPos);
  vec3 T = normalize(vT), A = normalize(vAx);
  float lit = vHow.x, heat = vHow.y, detail = vHow.z, seed = vHow.w;
  float size = length(fwidth(vLocal));
  float close_ = (1. - smoothstep(.004, .02, size));
  vec3 alloy = uAlloy;
  float rough = .28;
  float metal = 1.;
  float z = vLocal.z;
  float ang = atan(vLocal.y, vLocal.x) / 6.2832 + .5;
  float coarse = max(log2(size * 1200.), 0.);
  float broad = textureLod(tNoise, vec2(ang, z * 1.3) + seed * 3., coarse).r;
  float fine = textureLod(tNoise, vec2(ang * 2., z * 5.) + seed, coarse + 1.).b;
  if (uKind < .5) {
    rough = .1 + .1 * broad;
    alloy *= .9 + .2 * fine;
    float bare = (1. - smoothstep(.8, .97, length(vLocal.xy) / .128));
    if (vPart < .5) {
      float zone = smoothstep(-.37, -.33, z) * (1. - smoothstep(-.05, .02, z));
      float lane = fract(ang * 6. + z * .9);
      float soft = max(.03, size * 9.);
      float cut = smoothstep(.12 - soft, .12 + soft, lane) * (1. - smoothstep(.46 - soft, .46 + soft, lane)) * zone;
      float lip = (exp(-sq((lane - .12) / soft)) - exp(-sq((lane - .46) / soft))) * zone * .03 / soft;
      n = normalize(n + T * lip * .5 * detail);
      alloy *= mix(vec3(1.), vec3(.86, .8, .78), cut * .8);
      rough += cut * .12;
      float soot = (1. - smoothstep(-.5, -.3, z)) * (.35 + .65 * broad);
      alloy = mix(alloy, vec3(.2, .12, .08), soot * .55);
      rough += soot * .18;
      alloy *= mix(vec3(1.), vec3(1.02, 1.08, 1.12), bare * smoothstep(0., .3, z) * .5);
    } else if (vPart < 1.5) {
      alloy = vec3(.2, .19, .19) * (.7 + .6 * fine);
      rough = .42;
    } else if (vPart < 2.5) {
      float knurl = sin(ang * 6.2832 * 34.);
      n = normalize(n + T * knurl * .3 * detail * close_);
      alloy *= .74 + .1 * knurl * close_;
      rough = .26;
    } else {
      alloy = vec3(.47, .47, .48) * (.85 + .3 * broad);
      rough = .17 + .1 * fine;
    }
  } else {
    rough = .2 + .14 * broad;
    alloy *= .85 + .3 * fine;
    alloy = mix(alloy, vec3(.3, .18, .09), smoothstep(.2, .5, z) * .5 * broad);
    if (vPart > 1.5) { alloy = vec3(.03); metal = 0.; rough = .9; }
    else if (vPart > .5) alloy = vec3(.6, .58, .55);
  }
  rough = clamp(rough + (1. - close_) * .06, .06, 1.);
  float ndv = max(dot(n, eye), 1e-3);
  float star = mix(.7, 1., step(.9, detail)) * step(uKind, .5);
  alloy = mix(alloy, pow(alloy, vec3(1.15)), star);
  vec3 F = alloy + (1. - alloy) * pow(1. - ndv, 5.) * (1. - rough) * mix(1., .4, star);
  vec3 sun = uSun * lit;
  vec3 seen = town(reflect(-eye, n), rough, vAmb);
  vec3 calm = mix(seen, vec3(luma(seen)), .4) * mix(.5, 1.05, lit);
  seen = mix(seen, tame(calm, mix(.35, .9, lit) * uGain, mix(1.5, 4., lit) * uGain), star);
  F *= mix(1., mix(.5, 1., smoothstep(0., .32, ndv)), star);
  vec3 c = (seen * F + sunSpark(n, eye, ndv, rough) * lit * F) * metal;
  c += alloy * (vAmb + sun * max(dot(n, uToSun), 0.)) * (1. - metal * .96);
  c += lampSpark(vPos, n, eye, 30.) * alloy;
  if (heat > 0.) c += (vec3(1., .42, .12) * (1. - smoothstep(-.5, -.4, z)) * 4. + vec3(1., .2, .03) * ((1. - smoothstep(-.5, .1, z)) * .5 + .04)) * heat * uGain;
  finish(tame(c, 5. * uGain, 24. * uGain), 1.);
}`

export function metal(u: Uniforms, alloy: [number, number, number], kind: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...u, uAlloy: { value: alloy }, uKind: { value: kind } },
    vertexShader: vertex(VERT),
    fragmentShader: fragment(FRAG),
    side: FrontSide,
  })
}
