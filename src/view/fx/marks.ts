import { CustomBlending, DstColorFactor, OneFactor, SrcColorFactor, ZeroFactor } from 'three'
import type { DataTexture, Group } from 'three'
import { MOTION } from './glsl.ts'
import type { Air } from './light.ts'
import { overlay, Pool, quad } from './pool.ts'
import { smoothTexture } from './textures.ts'
import { clamp, hash2, smooth } from './util.ts'
import type { Rgb } from './util.ts'

export const MARK = { concrete: 0, concrete2: 1, plaster: 2, brick: 3, metal: 4, wood: 5, soil: 6, scorch: 7 } as const

const N = 256
const COLS = 4
const ROWS = 2

function noise(x: number, y: number, s: number): number {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const f = x - i
  const g = y - j
  const u = f * f * (3 - 2 * f)
  const v = g * g * (3 - 2 * g)
  return (
    (hash2(i, j, s) * (1 - u) + hash2(i + 1, j, s) * u) * (1 - v) +
    (hash2(i, j + 1, s) * (1 - u) + hash2(i + 1, j + 1, s) * u) * v
  )
}
function fbm(x: number, y: number, s: number, turns = 4): number {
  let a = 0.5
  let sum = 0
  let all = 0
  for (let i = 0; i < turns; i++) {
    sum += noise(x, y, s + i) * a
    all += a
    a *= 0.5
    x = x * 2.07 + 3.1
    y = y * 2.07 + 1.7
  }
  return sum / all
}
const around = (a: number, f: number, s: number): number => noise(Math.cos(a) * f + 10, Math.sin(a) * f + 10, s)

function cracks(x: number, y: number, r: number, arms: number, s: number, reach: number): number {
  let v = 0
  for (let i = 0; i < arms; i++) {
    const a = ((i + hash2(i, 5, s) * 0.8) / arms) * Math.PI * 2
    const along = x * Math.cos(a) + y * Math.sin(a)
    if (along <= 0) continue
    const len = reach * (0.5 + 0.5 * hash2(i, 6, s))
    if (along > len) continue
    const off = -x * Math.sin(a) + y * Math.cos(a) + (fbm(along * 6 + 4, i * 3.3, s, 3) - 0.5) * 0.35 * along
    const w = 0.012 * (1 - along / len) + 0.003
    v = Math.max(v, smooth(w + 0.008, w * 0.3, Math.abs(off)) * smooth(len, len * 0.5, r))
  }
  return v
}

type Painter = (x: number, y: number) => number

function crater(s: number, core: number, rim: number, fresh: number, arms: number, dust: number): Painter {
  return (x, y) => {
    const r = Math.hypot(x, y)
    const a = Math.atan2(y, x)
    const n = fbm(x * 5 + 9, y * 5 + 9, s)
    const g = noise(x * 40 + 50, y * 40 + 50, s + 7)
    const edge = rim * (0.72 + 0.5 * around(a, 1.8, s) + 0.18 * around(a, 6, s + 1)) + (n - 0.5) * 0.12
    const hole = core * (0.85 + 0.3 * around(a, 3, s + 2))
    const halo = smooth(0.98, edge, r + (n - 0.5) * 0.5)
    let v = 1 + (dust - 1) * halo * (0.5 + g * 0.6)
    v *= 1 - 0.6 * cracks(x, y, r, arms, s, 0.95)
    if (r < edge + 0.02) {
      const depth = clamp((r - hole) / Math.max(edge - hole, 0.01))
      const facet = fbm(x * 11 + 3, y * 11 + 3, s + 4, 3)
      const bowl = 0.35 + (fresh - 0.35) * Math.pow(depth, 0.7)
      const shade = 1 + (-y / Math.max(r, 0.01)) * 0.25 * (1 - depth * 0.5)
      const inside = bowl * shade * (0.7 + 0.6 * facet) * (0.85 + 0.3 * g)
      v = v + (inside - v) * smooth(edge + 0.02, edge - 0.02, r)
    }
    const pit = smooth(hole * 1.25, hole * 0.8, r + (n - 0.5) * 0.04)
    return v + (0.04 - v) * pit
  }
}

const painters: Painter[] = [
  crater(3, 0.1, 0.36, 1.45, 5, 1.12),
  crater(14, 0.12, 0.42, 1.35, 7, 0.85),
  crater(21, 0.1, 0.4, 1.6, 9, 1.2),
  crater(27, 0.12, 0.45, 1.5, 3, 1.15),
  (x, y) => {
    const r = Math.hypot(x, y)
    const a = Math.atan2(y, x)
    const n = fbm(x * 4 + 5, y * 4 + 5, 8)
    const rays = around(a, 9, 3)
    const soot = smooth(0.95, 0.1, r + (n - 0.5) * 0.5 - (rays - 0.5) * 0.3)
    let v = 1 - 0.8 * soot * soot * (0.7 + 0.5 * n)
    const lip = 0.2 + 0.05 * around(a, 4, 9)
    const bright = smooth(lip + 0.06, lip, r) * (0.75 + 0.5 * noise(x * 30 + 40, y * 30 + 40, 2))
    v = v + (1.5 * (0.8 + 0.4 * (y / 0.25)) - v) * clamp(bright) * 0.8
    return v + (0.03 - v) * smooth(0.13, 0.1, r)
  },
  (x, y) => {
    const fib = noise(x * 45 + 60, y * 3 + 5, 6)
    const fib2 = noise(x * 90 + 90, y * 6 + 5, 7)
    const r = Math.hypot(x * 1.9, y * 0.85)
    const n = fbm(x * 6 + 9, y * 3 + 9, 12)
    const edge = 0.32 + (fib - 0.5) * 0.45 + (n - 0.5) * 0.2
    let v = 1 - 0.25 * smooth(0.7, 0.3, r)
    const torn = smooth(edge + 0.03, edge - 0.03, r)
    v = v + ((0.9 + 1.0 * fib2) * (0.6 + 0.5 * clamp(r / edge)) - v) * torn
    const split = smooth(0.02, 0.004, Math.abs(x + (n - 0.5) * 0.05)) * smooth(0.95, 0.3, Math.abs(y))
    v *= 1 - 0.7 * split
    return v + (0.04 - v) * smooth(0.2, 0.14, Math.hypot(x * 1.3, y) + (fib - 0.5) * 0.06)
  },
  (x, y) => {
    const r = Math.hypot(x, y)
    const n = fbm(x * 4 + 9, y * 4 + 9, 40)
    const g = noise(x * 35 + 40, y * 35 + 40, 41)
    const rr = r + (n - 0.5) * 0.4
    const pit = smooth(0.4, 0.05, rr)
    const lip = Math.exp(-(((rr - 0.45) * 7) ** 2))
    return 1 - 0.75 * pit - 0.2 * smooth(0.95, 0.4, rr) * g + 0.2 * lip * (g - 0.4)
  },
  (x, y) => {
    const r = Math.hypot(x, y)
    const a = Math.atan2(y, x)
    const n = fbm(x * 3 + 9, y * 3 + 9, 33, 5)
    const rays = around(a, 5, 4) * 0.6 + around(a, 14, 5) * 0.4
    const rr = r + (n - 0.5) * 0.55 + (rays - 0.5) * 0.5 * smooth(0.2, 0.7, r)
    const k = smooth(0.95, 0.25, rr)
    return 1 - 0.93 * k * (0.8 + 0.3 * fbm(x * 12, y * 12, 50, 3))
  },
]

function markAtlas(): DataTexture {
  const W = N * COLS
  const data = new Uint8Array(W * N * ROWS * 4)
  painters.forEach((paint, t) => {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N) * 2 - 1
        const y = ((j + 0.5) / N) * 2 - 1
        const edge = smooth(1, 0.85, Math.hypot(x, y))
        const v = 1 + (paint(x, y) - 1) * edge
        const o = ((Math.floor(t / COLS) * N + j) * W + (t % COLS) * N + i) * 4
        const b = Math.round(clamp(v / 2) * 255)
        data[o] = data[o + 1] = data[o + 2] = b
        data[o + 3] = 255
      }
  })
  const tex = smoothTexture(data, W, N * ROWS, false)
  tex.anisotropy = 8
  return tex
}

const VERT =
  MOTION +
  `
attribute vec4 iA, iB, iC, iD;
varying vec2 vUv;
varying vec4 vTint;
void main() {
  vec3 n = iB.xyz;
  vec3 t = abs(n.y) > .7 ? vec3(1., 0., 0.) : normalize(vec3(n.z, 0., -n.x));
  vec3 b = normalize(cross(n, t));
  t = cross(b, n);
  float s = sin(iB.w), c = cos(iB.w);
  float age = uNow - iC.y;
  float grow = iC.z > 0. ? .3 + .7 * sqrt(sat(age / iC.z)) : 1.;
  vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iA.w * grow;
  vec3 w = iA.xyz + n * (.004 + iA.w * .004) + t * q.x + b * q.y;
  vec2 tile = vec2(mod(iC.x, ${COLS}.), floor(iC.x / ${COLS}.));
  vUv = (tile + clamp(position.xy * .5 + .5, .01, .99)) / vec2(${COLS}., ${ROWS}.);
  vTint = vec4(iD.rgb, iD.a * (iC.z > 0. ? sat(age / iC.z) : 1.));
  vec4 mv = viewMatrix * vec4(w, 1.);
  gl_Position = nearer(projectionMatrix * mv, mv.xyz, iA.w > 1. ? .02 : .04);
}`

const FRAG = `
uniform sampler2D tMarks;
varying vec2 vUv;
varying vec4 vTint;
void main() {
  float v = texture(tMarks, vUv).r * 2.;
  vec3 m = v < 1. ? mix(vec3(1.), v * mix(vTint.rgb, vec3(1.), v * v), 1.) : vec3(1.) + (v - 1.) * vTint.rgb;
  m = mix(vec3(1.), m, vTint.a);
  gl_FragColor = vec4(m * .5, 1.);
}`

export class Marks {
  readonly pool: Pool
  private readonly air: Air

  constructor(air: Air, group: Group, count = 160) {
    this.air = air
    const material = overlay({ ...air.u, tMarks: { value: markAtlas() } }, VERT, FRAG, {
      blending: CustomBlending,
      blendSrc: DstColorFactor,
      blendDst: SrcColorFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    })
    this.pool = new Pool(count, 4, quad(), material, { name: 'marks', order: 2 })
    group.add(this.pool.mesh)
  }

  add(
    tile: number,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    size: number,
    tint: Rgb,
    strength = 1,
    grow = 0,
    angle = this.air.dice.next() * 6.283,
  ): void {
    const P = this.pool
    const o = P.take(Infinity)
    P.put(o, x, y, z, size)
    P.put(o + 4, nx, ny, nz, angle)
    P.put(o + 8, tile, this.air.now, grow, 0)
    P.put(o + 12, tint[0], tint[1], tint[2], strength)
  }
}
