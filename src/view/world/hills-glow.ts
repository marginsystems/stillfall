import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  Sphere,
  Vector3,
} from 'three'
import type { IUniform } from 'three'
import type { V } from './hills-kit.ts'

const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1]

function quads(n: number): BufferGeometry {
  const g = new BufferGeometry()
  const corner = new Float32Array(n * 8)
  const idx: number[] = []
  for (let i = 0; i < n; i++) {
    corner.set(CORNERS, i * 8)
    const o = i * 4
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  g.setAttribute('aCorner', new BufferAttribute(corner, 2))
  g.setIndex(idx)
  g.boundingSphere = new Sphere(new Vector3(), 3000)
  return g
}

function spread(list: number[], size: number): BufferAttribute {
  const n = list.length / size
  const out = new Float32Array(n * 4 * size)
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 4; c++) for (let k = 0; k < size; k++) out[(i * 4 + c) * size + k] = list[i * size + k]
  return new BufferAttribute(out, size)
}

const AIR = `
uniform vec3 wHaze,wToSun,wSunLight,wSky;uniform float wInMirror,hTime;
float hThrough(float l){float d=l*l/(l+60.);return exp(-min(d*.0006,1.3));}`

export class Glows {
  at: number[] = []
  tint: number[] = []
  mode: number[] = []
  live: BufferAttribute | null = null

  add(p: V, tint: V, size: number, period = 0, phase = 0): number {
    this.at.push(p[0], p[1], p[2])
    this.tint.push(tint[0], tint[1], tint[2])
    this.mode.push(size, period, phase)
    return this.at.length / 3 - 1
  }

  move(i: number, p: V): void {
    if (!this.live) return
    for (let c = 0; c < 4; c++) this.live.setXYZ(i * 4 + c, p[0], p[1], p[2])
    this.live.needsUpdate = true
  }

  mesh(shared: Record<string, IUniform>, time: IUniform<number>): Mesh {
    const g = quads(this.at.length / 3)
    this.live = spread(this.at, 3)
    this.live.setUsage(DynamicDrawUsage)
    g.setAttribute('position', this.live)
    g.setAttribute('aTint', spread(this.tint, 3))
    g.setAttribute('aMode', spread(this.mode, 3))
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        wHaze: shared.wHaze,
        wToSun: shared.wToSun,
        wSunLight: shared.wSunLight,
        wSky: shared.wSky,
        wInMirror: shared.wInMirror,
        hTime: time,
      },
      vertexShader: `${AIR}
attribute vec2 aCorner;attribute vec3 aTint,aMode;varying vec2 vC;varying vec3 vT;
void main(){
  vC=aCorner;
  vec4 mv=viewMatrix*vec4(position,1.);
  float l=length(mv.xyz);
  float px=l/projectionMatrix[1][1]*.0032;
  float s=max(min(aMode.x*.6,px*2.2),px);
  float on=1.;
  if(aMode.y>0.){float f=fract(hTime/aMode.y+aMode.z);on=.06+.94*smoothstep(0.,.12,f)*(1.-smoothstep(.38,.55,f));}
  vT=aTint*on*mix(.45,1.,hThrough(l))*clamp(aMode.x/s*.8,.35,1.);
  mv.xyz-=normalize(mv.xyz)*min(s,6.);
  mv.xy+=aCorner*s;
  gl_Position=projectionMatrix*mv;
}`,
      fragmentShader: `varying vec2 vC;varying vec3 vT;
void main(){float r=length(vC);float a=exp(-r*r*14.)*1.8+exp(-r*r*5.)*.12;a*=1.-smoothstep(.7,1.,r);gl_FragColor=vec4(vT*a,1.);}`,
    })
    const mesh = new Mesh(g, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = 4
    mesh.name = 'hills-glow'
    return mesh
  }
}

export interface Plume {
  at: V
  size: number
  rise: number
  puffs: number
  tone: number
}

export function smoke(plumes: Plume[], shared: Record<string, IUniform>, time: IUniform<number>): Mesh {
  const at: number[] = []
  const mode: number[] = []
  plumes.forEach((p, n) => {
    for (let i = 0; i < p.puffs; i++) {
      at.push(...p.at)
      mode.push(p.size, p.rise, i / p.puffs + n * 0.137, p.tone)
    }
  })
  const g = quads(at.length / 3)
  g.setAttribute('position', spread(at, 3))
  g.setAttribute('aMode', spread(mode, 4))
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    uniforms: {
      wHaze: shared.wHaze,
      wToSun: shared.wToSun,
      wSunLight: shared.wSunLight,
      wSky: shared.wSky,
      wInMirror: shared.wInMirror,
      hTime: time,
      hWind: { value: new Vector3(0.85, 0, 0.5) },
      hTone: { value: new Color(0.5, 0.48, 0.46) },
    },
    vertexShader: `${AIR}
uniform vec3 hWind;attribute vec2 aCorner;attribute vec4 aMode;varying vec2 vC;varying vec4 vS;varying float vL;
void main(){
  float life=aMode.y*.25+14.;
  float age=fract(hTime/life+aMode.z);
  float seed=fract(aMode.z*7.31);
  vec3 p=position+vec3(0.,aMode.y*(1.-(1.-age)*(1.-age)),0.)+hWind*aMode.y*1.6*age*age;
  p+=vec3(sin(seed*40.),0.,cos(seed*31.))*aMode.x*age*1.2;
  float s=aMode.x*(.7+age*3.4);
  float a=seed*6.28+age*1.5;
  vec2 c=mat2(cos(a),sin(a),-sin(a),cos(a))*aCorner;
  vC=c;vS=vec4(smoothstep(0.,.08,age)*(1.-smoothstep(.35,1.,age)),seed,aMode.w,aCorner.y);
  vec4 mv=viewMatrix*vec4(p,1.);
  vL=length(mv.xyz);
  mv.xy+=aCorner*s;
  gl_Position=projectionMatrix*mv;
}`,
    fragmentShader: `${AIR}
uniform vec3 hTone;varying vec2 vC;varying vec4 vS;varying float vL;
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
void main(){
  float r=length(vC);
  vec2 q=vC*2.2+vS.y*50.;
  float n=ns(q)*.6+ns(q*2.3)*.4;
  float a=(1. - smoothstep(.1, 1., r+(n-.5)*.6))*vS.x*.26;
  vec3 alb=hTone*vS.z;
  vec3 c=alb*(wSky*.9+wSunLight/3.14159*(.25+.2*vS.w));
  if(wInMirror>.5)c=mix(c,wHaze*.65,min(1.-exp(-max(vL-80.,0.)*.0009),.7));
  gl_FragColor=vec4(c,a);
}`,
  })
  const mesh = new Mesh(g, mat)
  mesh.renderOrder = 3
  mesh.name = 'hills-smoke'
  return mesh
}
