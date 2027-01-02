import { Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { B } from './skeleton.ts'
import { makeSolid, turn, vertex, weld } from './solids.ts'
import type { Ring } from './solids.ts'
import { GRAZE, NOISE, hook } from './surface.ts'

const EYE = new Vector3(0.0415, 1.7225, 0.1019)
const AXIS = new Vector3(0.583, 0.242, 0.776).normalize()
const BEZEL: readonly Ring[] = [
  [0.0362, -0.006, 0],
  [0.0378, 0.0012, 0],
  [0.0374, 0.0052, 1],
  [0.0352, 0.0071, 1],
  [0.0322, 0.0068, 1],
  [0.0306, 0.0052, 1],
  [0.0302, 0.002, 0],
]
const GLASS: readonly Ring[] = [
  [0.0304, 0.0028, 0],
  [0.0268, 0.0068, 0],
  [0.0222, 0.0099, 0],
  [0.0165, 0.0122, 0],
  [0.0098, 0.0138, 0],
  [0, 0.0145, 0],
]

const LOW = 1.62

export function lensGeometry(old: BufferGeometry): BufferGeometry {
  const out = makeSolid()
  const at = new Vector3()
  const up = new Vector3()
  const pos = old.getAttribute('position')
  const nor = old.getAttribute('normal')
  const index = old.getIndex()
  const count = index ? index.count : pos.count
  for (let i = 0; i < count; i += 3) {
    const tri = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k))
    if (tri.some((k) => pos.getY(k) > LOW)) continue
    for (const k of tri)
      out.index.push(vertex(out, at.fromBufferAttribute(pos, k), up.fromBufferAttribute(nor, k), [2, 0, 0, 0]))
  }
  const q = new Quaternion()
  const axis = new Vector3()
  for (const side of [1, -1]) {
    axis.set(AXIS.x * side, AXIS.y, AXIS.z)
    q.setFromUnitVectors(new Vector3(0, 0, 1), axis)
    const place = new Matrix4().compose(new Vector3(EYE.x * side, EYE.y, EYE.z), q, new Vector3(1, 1, 1))
    turn(out, BEZEL, { part: 0, around: 40 }, place)
    turn(out, GLASS, { part: 1, around: 32 }, place)
  }
  return weld([[out, B.head]])
}

export const TRACED_HEAD = `
attribute vec4 aTag;
varying vec3 sP,sN,lE;
varying vec4 lTag;`
export const TRACED = `
sP=position;sN=normal;lTag=aTag;
lE=(inverse(modelMatrix*skinMatrix)*vec4(cameraPosition,1.)).xyz;`

export interface Seat {
  shift: Vector3
  size: number
}

const n = (v: number): string => v.toFixed(6)
const moved = ({ shift, size }: Seat): string =>
  `vec3 lBy=vec3(${n(shift.x)},${n(shift.y)},${n(shift.z)});sP=(sP-lBy)/${n(size)};lE=(lE-lBy)/${n(size)};`

export const AMBER = `vec3 lAmber(float l){return mix(vec3(.6,.04,.005),vec3(1.,.43,.1),smoothstep(0.,.8,l));}`

const FRAG_HEAD = `
varying vec3 sP,sN,lE;
varying vec4 lTag;
${NOISE}
${AMBER}
const vec3 EYE=vec3(${EYE.x},${EYE.y},${EYE.z}),AXIS=vec3(${AXIS.x},${AXIS.y},${AXIS.z});
vec4 lInside(float level){
  float side=sign(sP.x);
  vec3 c=EYE*vec3(side,1.,1.),n=AXIS*vec3(side,1.,1.);
  vec3 u=normalize(cross(vec3(0.,1.,0.),n)),v=cross(n,u);
  vec3 d=refract(normalize(sP-lE),normalize(sN),.75);
  vec3 o=sP-c;
  vec3 p=vec3(dot(o,u),dot(o,v),dot(o,n)),r=vec3(dot(d,u),dot(d,v),min(dot(d,n),-.05));
  float R=.0292,F=-.021;
  vec2 q=(p+r*(F-p.z)/r.z).xy/R;
  float rho=length(q);
  float deep=1.;
  if(rho>1.){
    float a=dot(r.xy,r.xy),b=dot(p.xy,r.xy),k=dot(p.xy,p.xy)-R*R;
    float t=(-b+sqrt(max(b*b-a*k,0.)))/max(a,1e-7);
    deep=clamp((p.z+r.z*t)/F,0.,1.);
    q/=rho;rho=1.;
  }
  float coil=abs(q.y-.02-.055*sin(q.x*46.));
  float wire=(1.-smoothstep(.015,.06,coil))*(1.-smoothstep(.24,.3,abs(q.x)));
  float halo=exp(-dot(q*vec2(.9,1.2),q*vec2(.9,1.2))*5.2);
  float ribs=.55+.45*sin(deep*30.);
  float away=smoothstep(.005,.016,length(fwidth(sP)));
  float shine=mix(wire*3.2+halo*1.15+.05*deep*ribs,2.5-1.1*rho*rho,.85*away);
  return vec4(lAmber(level)*mix(vec3(1.),vec3(1.,.8,.5),away)*level*shine,mix(.05,.012,deep));
}`

const TINT = `
#include <map_fragment>
float lGlass=step(.5,lTag.x)*step(lTag.x,1.5),lSeal=step(1.5,lTag.x);
float sA=sNoise(sP*150.),sB=sNoise(sP*520.);
float lWorn=clamp(lTag.y*.75+.45*sB-.3,0.,1.);
vec4 lIn=lInside(emissive.r);
vec3 lRing=mix(vec3(.17,.1,.042),vec3(.62,.44,.21),lWorn*lWorn)*(.55+.6*sA);
#ifndef CUSTODIAN
lRing=mix(vec3(.03),vec3(.22),lWorn*lWorn);
#endif
diffuseColor.rgb=mix(lRing,vec3(lIn.a*4.),lGlass);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02),lSeal);`

export function lensMaterial(lit: boolean, seat?: Seat): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 1, emissive: 0xffffff })
  m.emissiveIntensity = lit ? 1 : 0
  m.name = 'lens'
  hook(m, {
    key: `lens${lit ? 1 : 0}${seat ? moved(seat) : ''}`,
    vertHead: TRACED_HEAD,
    vert: seat ? `${TRACED}\n${moved(seat)}` : TRACED,
    fragHead: `${lit ? '#define CUSTODIAN' : ''}\n${FRAG_HEAD}`,
    swap: [
      ['#include <map_fragment>', TINT],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.5,.24,lWorn),.045,lGlass)+.2*lSeal;'],
      ['#include <metalnessmap_fragment>', 'float metalnessFactor=mix(1.,.3,lGlass)*(1.-lSeal);'],
      ['#include <emissivemap_fragment>', 'totalEmissiveRadiance=lIn.rgb*lGlass;\n#include <emissivemap_fragment>'],
      ['#include <lights_fragment_end>', GRAZE('vec3(.05)')],
    ],
  })
  return m
}
