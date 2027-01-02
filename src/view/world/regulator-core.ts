import {
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector3,
} from 'three'
import type { IUniform, Texture } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import { CORE } from './land.ts'
import { SKY_LOOKUP } from './storm-sky.ts'
import { BOLT_TINT, SKY_ORDER } from './storm.ts'

interface Piece {
  at: Vec3
  span: number
}

interface Hands {
  span: number
  foot: number
  wide: number
  hour: number
  minute: number
}

export interface CoreInfo {
  hub: Vec3
  hands: Hands
  pieces: Piece[]
  face: [Vec3, Vec3, Vec3]
}

interface Card {
  at: Vector3
  across: Vector3
  up: Vector3
  art: [number, number, number, number]
  kind: number
  phase: number
  turned?: boolean
}

const ART = { wide: 2048, tall: 3328 }
const BODY = { foot: -20, size: 640 }
const AHEAD = new Vector3(CORE[0], 0, CORE[2]).normalize()
const RIGHT = new Vector3(-AHEAD.z, 0, AHEAD.x)
const UP = new Vector3(0, 1, 0)

export const upright = (across: number, height: number, nearer = 0): Vector3 =>
  new Vector3(CORE[0], height, CORE[2]).addScaledVector(RIGHT, across).addScaledVector(AHEAD, -nearer)

const placed = ([x, y, z]: Vec3): Vector3 => new Vector3(CORE[0] + x, z, CORE[2] - y)
const turned = ([x, y, z]: Vec3): Vector3 => new Vector3(x, z, -y)

const VERTEX = `
attribute vec3 pivot;
attribute vec3 kind;
uniform vec2 hands;
uniform vec3 face,ahead;
uniform float run,alive;
varying vec2 vUv;
varying vec3 vAt;
varying float vBody;
vec3 spin(vec3 v,vec3 k,float a){return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.-cos(a));}
void main(){
  vec3 p=position;
  if(kind.x>1.5)p=pivot+spin(p-pivot,face,-(kind.x<2.5?hands.x:hands.y));
  else if(kind.x>.5){
    float s=run+kind.y*40.;
    vec3 sway=vec3(sin(s*.31)-sin(kind.y*40.*.31),sin(s*.43)-sin(kind.y*40.*.43),0.);
    p=pivot+spin(p-pivot,ahead,alive*sway.x*.16)+alive*sway*vec3(3.,5.,0.);
  }
  vUv=uv;vAt=p;vBody=kind.z;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  gl_Position.z=gl_Position.w*.9999999;
}`

const FRAGMENT = `
uniform sampler2D art,photo;
uniform vec3 span;
uniform float flash;
varying vec2 vUv;
varying vec3 vAt;
varying float vBody;
${SKY_LOOKUP}
void main(){
  vec4 c=texture2D(art,vUv);
  if(c.a<.02)discard;
  c.rgb*=2.5;
  vec2 own=vBody*texture2D(art,vec2(vUv.x*.5,(vUv.y*.5)+.6153846)).rg*c.a;
  c.rgb*=vec3(1.,.93,.84)/(1.+.55*c.rgb);
  c.rgb=c.rgb*(1.-.7*own.g)+vec3(1.,.60,.25)*own.g*2.5+${BOLT_TINT}*own.r*.7*flash;
  vec3 d=normalize(vAt-cameraPosition);
  vec3 air=skyBlur(photo,d+vec3(0.,.03,0.),6.);
  float l=dot(air,vec3(.2126,.7152,.0722));
  air*=min(1.,.62/max(l,1e-3));
  float clear=mix(.72,.96,smoothstep(40.,330.,vAt.y));
  c.rgb=c.rgb*clear+air*(1.-clear)*c.a;
  gl_FragColor=c;
}`

function cards(info: CoreInfo): Card[] {
  const list: Card[] = []
  const pieces = info.pieces.map((p, i): Card => {
    const at = placed(p.at)
    return {
      at,
      across: RIGHT.clone().multiplyScalar(p.span),
      up: UP.clone().multiplyScalar(p.span),
      art: [1024 + (i % 4) * 256, 2048 + Math.floor(i / 4) * 256, 256, 256],
      kind: 1,
      phase: i / info.pieces.length,
    }
  })
  const behind = (c: Card): boolean => c.at.z < CORE[2]
  list.push(...pieces.filter(behind))
  list.push({
    at: upright(0, BODY.foot + BODY.size / 2),
    across: RIGHT.clone().multiplyScalar(BODY.size),
    up: UP.clone().multiplyScalar(BODY.size),
    art: [0, 0, 2048, 2048],
    kind: 0,
    phase: 0,
  })
  const [x, y] = info.face.map(turned)
  const hub = placed(info.hub)
  ;[info.hands.hour, info.hands.minute].forEach((clock, i) => {
    const a = (clock * Math.PI) / 180
    const along = x.clone().multiplyScalar(Math.sin(a)).addScaledVector(y, Math.cos(a))
    const side = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, -Math.sin(a))
    list.push({
      at: hub.clone().addScaledVector(along, info.hands.foot + info.hands.span / 2),
      across: side.multiplyScalar(info.hands.wide),
      up: along.multiplyScalar(info.hands.span),
      art: [i * 1024, 3072, 1024, 256],
      kind: 2 + i,
      phase: 0,
      turned: true,
    })
  })
  list.push(...pieces.filter((c) => !behind(c)))
  return list
}

function geometry(info: CoreInfo): BufferGeometry {
  const at: number[] = []
  const uv: number[] = []
  const pivot: number[] = []
  const kind: number[] = []
  const index: number[] = []
  const hub = placed(info.hub)
  const p = new Vector3()
  cards(info).forEach((c, n) => {
    for (let i = 0; i < 4; i++) {
      const u = i % 2
      const v = i < 2 ? 0 : 1
      p.copy(c.at)
        .addScaledVector(c.across, u - 0.5)
        .addScaledVector(c.up, v - 0.5)
      at.push(...p.toArray())
      const [s, t] = c.turned ? [v, u] : [u, 1 - v]
      uv.push((c.art[0] + s * c.art[2]) / ART.wide, (c.art[1] + t * c.art[3]) / ART.tall)
      pivot.push(...(c.kind > 1 ? hub : c.at).toArray())
      kind.push(c.kind, c.phase, c.kind === 0 ? 1 : 0)
    }
    index.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 2, n * 4 + 1, n * 4 + 3)
  })
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(at, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('pivot', new Float32BufferAttribute(pivot, 3))
  geo.setAttribute('kind', new Float32BufferAttribute(kind, 3))
  geo.setIndex(index)
  return geo
}

export function createRegulator(shared: Record<string, IUniform>, art: Texture, info: CoreInfo): Mesh {
  art.anisotropy = 4
  const material = new ShaderMaterial({
    side: DoubleSide,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms: {
      art: { value: art },
      photo: shared.wSkyPhoto,
      span: shared.wSkySpan,
      face: { value: turned(info.face[2]) },
      ahead: { value: AHEAD },
      hands: shared.wStormHands,
      run: shared.wStormRun,
      alive: shared.wStormAlive,
      flash: shared.wStormFlash,
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  })
  const mesh = new Mesh(geometry(info), material)
  mesh.name = 'regulator'
  mesh.userData.sky = true
  mesh.renderOrder = SKY_ORDER + 1
  mesh.matrixAutoUpdate = false
  mesh.frustumCulled = false
  return mesh
}
