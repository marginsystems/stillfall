import { BufferGeometry, Float32BufferAttribute, FrontSide, ShaderMaterial } from 'three'
import { LIGHT } from './glsl.ts'
import { fragment, vertex } from './pool.ts'
import type { Uniforms } from './pool.ts'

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

export function bulletRings(detail: number): Ring[] {
  const R = 0.135
  const rings: Ring[] = [
    [0, -0.49, 1],
    [R * 0.45, -0.49, 1],
    [R * 0.5, -0.5, 0],
    [R * 0.74, -0.5, 0],
    [R * 0.8, -0.492, 0],
    [R * 0.97, -0.37, 0],
    [R, -0.35, 0],
    [R, -0.2, 0],
    [R * 0.95, -0.19, 2],
    [R * 0.95, -0.15, 2],
    [R, -0.14, 0],
    [R, -0.02, 0],
  ]
  const steps = detail
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const z = -0.02 + t * 0.52
    const r = R * Math.sqrt(Math.max(0, 1 - t * t * 0.985)) * (1 - 0.12 * t * t)
    rings.push([Math.max(r, R * 0.1), z, 0])
  }
  rings.push([R * 0.06, 0.503, 0], [0, 0.504, 0])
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
  vec3 alloy = uAlloy;
  float rough = .28;
  float metal = 1.;
  float z = vLocal.z;
  float ang = atan(vLocal.y, vLocal.x) / 6.2832 + .5;
  float fine = texture(tNoise, vec2(ang * 2., z * 9.) + seed).b;
  float broad = texture(tNoise, vec2(ang, z * 1.3) + seed * 3.).r;
  float lines = texture(tNoise, vec2(ang * .5, z * 40.)).g;
  if (uKind < .5) {
    float groove = fract(ang * 6. + z * 1.6);
    float zone = smoothstep(-.4, -.34, z) * smoothstep(.1, .0, z);
    float cut = smoothstep(.0, .06, groove) * smoothstep(.42, .36, groove) * zone;
    float lip = (exp(-sq((groove - .03) * 30.)) - exp(-sq((groove - .39) * 30.))) * zone;
    float scratch = texture(tNoise, vec2(ang * 12. + z * 3.2, z * .6)).b;
    n = normalize(n + T * lip * .9 * detail + A * (lines - .5) * .12 * detail + T * (scratch - .5) * .25 * cut * detail);
    rough = mix(.2, .38, cut) + (broad - .5) * .12;
    alloy *= mix(vec3(.9, .82, .78), vec3(1.08, 1.12, 1.15), cut);
    alloy *= .85 + .3 * fine;
    float soot = smoothstep(-.25, -.5, z) * (.5 + .5 * broad);
    alloy = mix(alloy, vec3(.12, .08, .06), soot * .6);
    rough += soot * .2;
    if (vPart > 1.5) {
      float knurl = sin(ang * 6.2832 * 48.);
      n = normalize(n + T * knurl * .5 * detail);
      alloy *= .6;
      rough = .5;
    } else if (vPart > .5) {
      alloy = vec3(.13, .13, .14) * (.7 + .6 * fine);
      rough = .5;
    }
  } else {
    rough = .3 + (broad - .5) * .15;
    alloy *= .85 + .25 * lines;
    alloy = mix(alloy, vec3(.2, .14, .08), smoothstep(.2, .5, z) * .5 * broad);
    if (vPart > 1.5) { alloy = vec3(.03); metal = 0.; rough = .9; }
    else if (vPart > .5) alloy = vec3(.6, .58, .55);
  }
  rough = clamp(rough, .08, 1.);
  float ndv = max(dot(n, eye), 1e-3);
  vec3 R = reflect(-eye, n);
  vec3 F = alloy + (1. - alloy) * pow(1. - ndv, 5.) * .45 * (1. - rough * .7);
  float indoor = sat(luma(vAmb) / max(luma(uSky), .05) * 1.6);
  float bw = .03 + rough * .25;
  float hz = R.y + .05;
  float az = atan(R.z, R.x);
  float blocks = textureLod(tNoise, vec2(az * .6, .21), 1.).r;
  float skyline = (blocks - .45) * .5;
  vec3 upper = mix(vec3(luma(uSky)) * 1.5 + uSun * .3, uSky * .45, smoothstep(.0, .6, hz));
  upper *= .6 + .8 * textureLod(tNoise, R.xz / (abs(R.y) + .3) * .25, 1. + rough * 3.).g;
  float toS = max(dot(R, uToSun), 0.);
  upper += uSun * (pow(toS, 8.) * 1.2 + pow(toS, 60.) * 6.) * (.3 + .7 * lit);
  vec3 lower = uEarth * mix(.18, .7, smoothstep(-.05, -.8, hz)) + uSun * .05 * lit * smoothstep(-.6, -.1, hz);
  vec3 env = mix(lower, upper, smoothstep(-bw, bw, hz - skyline));
  env += (vec3(luma(uSky)) + uSun * .6) * exp(-sq((hz - skyline - .06) * 14.)) * .5;
  vec3 room = vAmb * mix(.25, 1.8, smoothstep(-.3, .6, R.y)) * (.4 + 1.2 * smoothstep(.4, .7, textureLod(tNoise, vec2(az * .5, R.y * .5), 1.).b));
  env = mix(room, env, .3 + .7 * indoor);
  vec3 sun = uSun * lit;
  vec3 H = safeNorm(uToSun + eye);
  float a2 = rough * rough * rough * rough + .0005;
  float nh = max(dot(n, H), 0.);
  float D = a2 / (3.1416 * sq(nh * nh * (a2 - 1.) + 1.));
  float nl = max(dot(n, uToSun), 0.);
  vec3 spec = sun * 3.1416 * min(D * .25 / max(ndv, .2), 60.) * nl * F;
  vec3 c = (env * F * 1.2 + spec) * metal + alloy * (vAmb + sun * nl) * (1. - metal * .95);
  for (int i = 0; i < 4; i++) {
    vec3 l = uFlashAt[i].xyz - vPos;
    float d2 = dot(l, l);
    vec3 L = l / sqrt(d2 + 1e-4);
    c += tame(uFlashCol[i] / (d2 + .2), 2., 6.) * alloy * (pow(max(dot(n, safeNorm(L + eye)), 0.), 30.) * 3. + max(dot(n, L), 0.) * .3);
  }
  float rim = pow(1. - ndv, 3.);
  c += alloy * (uSky * .3 + sun * .5) * rim * detail;
  if (heat > 0.) {
    float tail = smoothstep(-.3, -.5, z);
    c += vec3(1., .38, .1) * heat * (tail * 6. + rim * 2. + .1) * uGain;
  }
  finish(c, 1.);
}`

export function metal(u: Uniforms, alloy: [number, number, number], kind: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...u, uAlloy: { value: alloy }, uKind: { value: kind } },
    vertexShader: vertex(VERT),
    fragmentShader: fragment(FRAG),
    side: FrontSide,
  })
}
