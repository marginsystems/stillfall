import {
  Matrix4,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Quaternion,
  RGBADepthPacking,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import type { BufferGeometry, IUniform, Material, Mesh, WebGLProgramParametersWithUniforms } from 'three'
import type { Part } from '../../sim/kinds.ts'
import type { Vec3 } from '../../sim/level.ts'
import type { Bore } from '../contract.ts'
import type { Rig } from './rig.ts'
import { B } from './skeleton.ts'

interface Posed {
  id: number
  rig: Rig
  world: Matrix4
}

interface Skin {
  meshes: readonly Mesh[]
}

export interface Tunnel {
  bore: Bore
  bone: number
  at: Vector3
  dir: Vector3
  heat: IUniform<number>
  back: Matrix4
  anim: Posed
  time: number
}

interface Shell {
  tris: Float32Array
  centre: Vector3
  size: number
}

interface Cut {
  from: number
  to: number
}

const shells = new WeakMap<BufferGeometry, Map<number, Shell>>()
const BONE: Partial<Record<Part, number>> = { head: B.head, chest: B.chest, gut: B.spine }

function gather(g: BufferGeometry, bone: number, out: number[], lo: Vector3, hi: Vector3): void {
  const pos = g.getAttribute('position')
  const joints = g.getAttribute('skinIndex')
  const weights = g.getAttribute('skinWeight')
  const index = g.getIndex()
  const mine = new Uint8Array(pos.count)
  const p = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    let best = 0
    for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, best)) best = k
    const j = joints.getComponent(i, best)
    const near = bone === B.head ? j === bone : j >= B.spine && j <= B.chest
    if (!near) continue
    mine[i] = 1
    p.fromBufferAttribute(pos, i)
    lo.min(p)
    hi.max(p)
  }
  const count = index ? index.count : pos.count
  for (let i = 0; i < count; i += 3) {
    const a = index ? index.getX(i) : i
    const b = index ? index.getX(i + 1) : i + 1
    const c = index ? index.getX(i + 2) : i + 2
    if (mine[a] + mine[b] + mine[c] < 2) continue
    for (const v of [a, b, c]) out.push(pos.getX(v), pos.getY(v), pos.getZ(v))
  }
}

function shellOf(g: BufferGeometry, bone: number, extra: BufferGeometry[]): Shell {
  let known = shells.get(g)
  if (!known) {
    known = new Map<number, Shell>()
    shells.set(g, known)
  }
  const had = known.get(bone)
  if (had) return had
  const lo = new Vector3(Infinity, Infinity, Infinity)
  const hi = new Vector3(-Infinity, -Infinity, -Infinity)
  const p = new Vector3()
  const out: number[] = []
  gather(g, bone, out, lo, hi)
  const centre = lo.clone().add(hi).multiplyScalar(0.5)
  let size = Math.min(hi.x - lo.x, hi.z - lo.z) * 0.5
  if (bone === B.head && out.length) {
    const floor = hi.y - (hi.y - lo.y) * 0.6
    lo.set(Infinity, Infinity, Infinity)
    hi.set(-Infinity, -Infinity, -Infinity)
    for (let i = 0; i < out.length; i += 3)
      if (out[i + 1] > floor) {
        p.set(out[i], out[i + 1], out[i + 2])
        lo.min(p)
        hi.max(p)
      }
    size = Math.min(hi.x - lo.x, hi.z - lo.z) * 0.5
    centre.set((lo.x + hi.x) * 0.5, hi.y - size * 1.22, (lo.z + hi.z) * 0.5)
  }
  for (const e of extra) gather(e, bone, out, lo, hi)
  const shell = { tris: new Float32Array(out), centre, size }
  known.set(bone, shell)
  return shell
}

function slice(tris: Float32Array, o: Vector3, d: Vector3, reach: number): Cut | null {
  let from = Infinity
  let to = -Infinity
  for (let i = 0; i < tris.length; i += 9) {
    const ax = tris[i]
    const ay = tris[i + 1]
    const az = tris[i + 2]
    const e1x = tris[i + 3] - ax
    const e1y = tris[i + 4] - ay
    const e1z = tris[i + 5] - az
    const e2x = tris[i + 6] - ax
    const e2y = tris[i + 7] - ay
    const e2z = tris[i + 8] - az
    const px = d.y * e2z - d.z * e2y
    const py = d.z * e2x - d.x * e2z
    const pz = d.x * e2y - d.y * e2x
    const det = e1x * px + e1y * py + e1z * pz
    if (Math.abs(det) < 1e-12) continue
    const tx = o.x - ax
    const ty = o.y - ay
    const tz = o.z - az
    const u = (tx * px + ty * py + tz * pz) / det
    if (u < -1e-4 || u > 1.0001) continue
    const qx = ty * e1z - tz * e1y
    const qy = tz * e1x - tx * e1z
    const qz = tx * e1y - ty * e1x
    const v = (d.x * qx + d.y * qy + d.z * qz) / det
    if (v < -1e-4 || u + v > 1.0001) continue
    const t = (e2x * qx + e2y * qy + e2z * qz) / det
    if (Math.abs(t) > reach) continue
    from = Math.min(from, t)
    to = Math.max(to, t)
  }
  return from < to ? { from, to } : null
}

const whole = (c: Cut | null): c is Cut => !!c && c.from < -0.02 && c.to > 0.02

const RIMS = 16

const VERT_HEAD = `varying vec3 boreP;varying vec3 boreEye;uniform mat4 boreBack;`
const VERT = `boreP=position;boreEye=(boreBack*vec4(cameraPosition,1.)).xyz;`

const FRAG_HEAD = `
varying vec3 boreP;varying vec3 boreEye;
uniform vec4 boreO,boreD,boreS;uniform vec3 boreU,boreV;uniform float boreHeat;uniform vec2 boreRim[${RIMS}];
float boreHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float boreNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(boreHash(i),boreHash(i+vec2(1,0)),f.x),mix(boreHash(i+vec2(0,1)),boreHash(i+vec2(1,1)),f.x),f.y);}
vec3 boreLocal(vec3 p){vec3 q=p-boreO.xyz;return vec3(dot(q,boreU),dot(q,boreV),dot(q,boreD.xyz));}
float boreR(vec3 l){
  float s=clamp((l.z-boreS.x)/(boreS.y-boreS.x),0.,1.);
  vec2 c=l.xy/max(length(l.xy),1e-5);
  float n=boreNoise(c*2.2+boreS.w)+.5*boreNoise(c*6.+boreS.w*3.);
  return boreO.w*mix(.9,1.12,s*s)*(.96+.055*n);
}
vec2 boreSpan(vec2 q){
  float a=(atan(q.y,q.x)/6.2831853+.5)*${RIMS}.;
  int i=int(mod(floor(a),${RIMS}.));
  int j=int(mod(floor(a)+1.,${RIMS}.));
  return mix(boreRim[i],boreRim[j],fract(a));
}`

const CUT = `
vec3 boreL=boreLocal(boreP);
float boreLen=length(boreL.xy);
bool boreIn=boreL.z>boreS.x-boreS.z&&boreL.z<boreS.y+boreS.z&&boreLen<boreO.w*3.;
float boreEdge=9.;
vec3 boreWall=vec3(0.);
bool boreInside=false;
if(boreIn){
  float R=boreR(boreL);
  boreEdge=boreLen/R;
  if(boreEdge<1.){
    vec3 rd=normalize(boreL-boreLocal(boreEye));
    float a=dot(rd.xy,rd.xy);
    if(a<1e-6)discard;
    float b=dot(boreL.xy,rd.xy);
    float c=boreLen*boreLen-R*R;
    float t=(-b+sqrt(max(b*b-a*c,0.)))/a;
    vec3 h=boreL+rd*t;
    vec2 lim=boreSpan(h.xy);
    float span=max(lim.y-lim.x,.02);
    float s=(h.z-lim.x)/span;
    if(s<-.02||s>1.02)discard;
    vec2 ring=h.xy/max(length(h.xy),1e-5);
    float n=boreNoise(ring*4.+vec2(h.z*30.,boreS.w))*.65+boreNoise(ring*11.+h.z*90.)*.35;
    float lip=max(min(s,1.-s),0.);
    float open=1.-smoothstep(0.,.45,lip);
    float up=dot(ring,vec2(boreU.y,boreV.y));
    vec3 coal=mix(vec3(.014,.013,.012),vec3(.05,.046,.043),n)*(.3+1.2*open*open)*(.75-.35*up);
    float glow=1.-smoothstep(0.,.06+.14*n,lip);
    float veins=smoothstep(.62,.85,n)*(.25+.75*open);
    vec3 ember=mix(vec3(1.,.3,.06),vec3(1.,.72,.38),boreHeat*glow);
    boreWall=coal*boreD.w+ember*(glow*glow*1.8+veins*.8+.03)*boreHeat*boreHeat;
    boreInside=true;
  }
}`

const SCORCH = `
if(boreIn&&!boreInside){
  vec2 ring=boreL.xy/max(boreLen,1e-5);
  float n=boreNoise(ring*5.+boreS.w+boreL.z*20.);
  float burn=1.-smoothstep(1.,1.35+n*.4,boreEdge);
  diffuseColor.rgb*=mix(1.,.06,burn);
  float hot=(1.-smoothstep(1.,1.07+n*.09,boreEdge));
  totalEmissiveRadiance+=mix(vec3(1.,.32,.07),vec3(1.,.7,.35),hot*boreHeat)*hot*hot*2.3*boreHeat*boreHeat;
}`

const WALL = `
if(boreInside)outgoingLight=boreWall;
#include <opaque_fragment>`

function chain(m: Material, u: Record<string, IUniform>, key: string, swaps: [string, string][]): void {
  const before = m.onBeforeCompile.bind(m)
  const had = m.customProgramCacheKey.bind(m)()
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms, r) => {
    before(s, r)
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${VERT}`)
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
    for (const [a, b] of swaps) f = f.replace(a, b)
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => `${had}|${key}`
  m.needsUpdate = true
}

export function detach(m: MeshStandardMaterial): MeshStandardMaterial {
  if (m.userData.shared !== true) return m
  const copy = m.clone()
  copy.userData.shared = false
  const before = m.onBeforeCompile.bind(m)
  const key = m.customProgramCacheKey.bind(m)
  copy.onBeforeCompile = (s, r) => before(s, r)
  copy.customProgramCacheKey = () => key()
  return copy
}

const SOLID: [string, string][] = [
  ['#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${CUT}`],
  ['#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SCORCH}`],
  ['#include <opaque_fragment>', WALL],
]
const THIN: [string, string][] = [
  ['#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${CUT}\nif(boreInside)discard;`],
  ['#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SCORCH}`],
]
const SHADE: [string, string][] = [
  ['#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${CUT}\nif(boreInside)discard;`],
]

const inv = new Matrix4()
const q = new Quaternion()
const arr = (v: Vector3): Vec3 => [v.x, v.y, v.z]

function place(anim: Posed, bone: number, local: Vector3, out: Vector3): Vector3 {
  return out.copy(local).applyQuaternion(anim.rig.wq[bone]).add(anim.rig.wp[bone]).applyMatrix4(anim.world)
}

export function drill(figure: Skin, anim: Posed, part: Part, way: Vec3, toward?: Vec3): Tunnel | null {
  const bone = BONE[part]
  const body = figure.meshes.find((m) => m.name === 'body')
  if (bone === undefined || !body) return null
  const shell = shellOf(
    body.geometry,
    bone,
    figure.meshes.filter((m) => m.name === 'lens').map((m) => m.geometry),
  )
  if (!shell.tris.length) return null
  const rest = anim.rig.rest[bone]
  const head = bone === B.head
  const o = head
    ? shell.centre.clone()
    : rest.clone().add(part === 'chest' ? new Vector3(0, 0.1 * anim.rig.scale, 0) : new Vector3(0, 0.06, 0))
  let dir = way
  if (toward) {
    const mid = place(anim, bone, o.clone().sub(rest), new Vector3())
    dir = arr(new Vector3(toward[0], toward[1], toward[2]).sub(mid).normalize())
  }
  q.setFromRotationMatrix(inv.copy(anim.world).invert())
  const d = new Vector3(dir[0], dir[1], dir[2])
    .normalize()
    .applyQuaternion(q)
    .applyQuaternion(q.copy(anim.rig.wq[bone]).invert())
    .normalize()
  const reach = head ? shell.size * 2.2 : 0.4
  const r = (head ? Math.min(shell.size * 0.44, 0.052) : 0.045) * (toward ? 1.2 : 1)
  const u = new Vector3(0, 1, 0)
  if (Math.abs(d.y) > 0.9) u.set(1, 0, 0)
  u.cross(d).normalize()
  const v = new Vector3().crossVectors(d, u)
  const rim: Vector2[] = []
  const probe = new Vector3()
  const cuts: (Cut | null)[] = []
  for (let i = 0; i < RIMS; i++) {
    const a = (i / RIMS - 0.5) * Math.PI * 2
    probe
      .copy(o)
      .addScaledVector(u, Math.cos(a) * r * 0.95)
      .addScaledVector(v, Math.sin(a) * r * 0.95)
    cuts.push(slice(shell.tris, probe, d, reach))
  }
  const guess = head ? shell.size : 0.13
  const core = slice(shell.tris, o, d, reach)
  const fronts = cuts.filter(whole).map((c) => c.from)
  const backs = cuts.filter(whole).map((c) => c.to)
  const mean = (l: number[], or: number): number => (l.length ? l.reduce((x, y) => x + y, 0) / l.length : or)
  const cut: Cut = {
    from: core && core.from < -0.02 ? core.from : mean(fronts, -guess),
    to: core && core.to > 0.02 ? core.to : mean(backs, guess),
  }
  let lo = cut.from
  let hi = cut.to
  for (const found of cuts) {
    const c = {
      from: found && found.from < -0.02 ? found.from : cut.from,
      to: found && found.to > 0.02 ? found.to : cut.to,
    }
    const mid = (cut.from + cut.to) / 2
    const from = Math.min(Math.max(c.from, cut.from - 0.025), mid - 0.01)
    const to = Math.max(Math.min(c.to, cut.to + 0.025), mid + 0.01)
    rim.push(new Vector2(from, to))
    lo = Math.min(lo, from)
    hi = Math.max(hi, to)
  }
  const raw = rim.map((p) => p.clone())
  rim.forEach((p, i) => {
    const l = raw[(i + RIMS - 1) % RIMS]
    const n = raw[(i + 1) % RIMS]
    p.set(Math.max(p.x, (l.x + n.x) / 2) + 0.004, Math.min(p.y, (l.y + n.y) / 2) - 0.004)
  })
  const heat: IUniform<number> = { value: 1 }
  const back = new Matrix4()
  const uniforms: Record<string, IUniform> = {
    boreO: { value: new Vector4(o.x, o.y, o.z, r) },
    boreD: { value: new Vector4(d.x, d.y, d.z, 1.2) },
    boreS: { value: new Vector4(lo, hi, head ? 0.1 : 0.08, (anim.id % 17) * 1.37) },
    boreRim: { value: rim },
    boreU: { value: u },
    boreV: { value: v },
    boreHeat: heat,
    boreBack: { value: back },
  }
  const shade = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
  shade.userData.bore = true
  chain(shade, uniforms, 'bore-shade', SHADE)
  const replaced = new Set<Material>()
  for (const m of figure.meshes) {
    if (!(m.material instanceof MeshStandardMaterial)) continue
    const solid = m === body
    const mat = detach(m.material)
    m.material = mat
    chain(mat, uniforms, solid ? 'bore' : 'bore-thin', solid ? SOLID : THIN)
    if (m.customDepthMaterial && m.customDepthMaterial.userData.bore === true) replaced.add(m.customDepthMaterial)
    m.customDepthMaterial = shade
  }
  for (const old of replaced) old.dispose()
  const at = o
    .clone()
    .addScaledVector(d, (cut.from + cut.to) / 2)
    .sub(rest)
  const entry = place(anim, bone, o.clone().addScaledVector(d, cut.from).sub(rest), new Vector3())
  const exit = place(anim, bone, o.clone().addScaledVector(d, cut.to).sub(rest), new Vector3())
  const t: Tunnel = {
    bore: { entry: arr(entry), exit: arr(exit), dir: [dir[0], dir[1], dir[2]] },
    bone,
    at,
    dir: d,
    heat,
    back,
    anim,
    time: 0,
  }
  age(t, 0)
  return t
}

export function follow(t: Tunnel, anim: Posed, at: Vector3, dir: Vector3): boolean {
  place(anim, t.bone, t.at, at)
  dir.copy(t.dir).applyQuaternion(anim.rig.wq[t.bone]).transformDirection(anim.world)
  return true
}

const ONE = new Vector3(1, 1, 1)
const shift = new Vector3()

export function age(t: Tunnel, dt: number): void {
  const { rig, world } = t.anim
  shift.copy(rig.rest[t.bone]).applyQuaternion(rig.wq[t.bone]).negate().add(rig.wp[t.bone])
  t.back.compose(shift, rig.wq[t.bone], ONE).premultiply(world).invert()
  t.time += dt
  t.heat.value = 0.2 + 0.8 * Math.exp(-t.time * 0.4)
}
