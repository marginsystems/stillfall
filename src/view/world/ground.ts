import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
} from 'three'
import type { IUniform, Texture } from 'three'
import { UNMIRRORED_LAYER } from '../assets.ts'
import type { Box, SurfaceInfo } from './format.ts'
import type { Loader } from './load.ts'
import { APPLY, patch } from './shade.ts'

export async function groundMaps(load: Loader, names: string[], aniso: number): Promise<Record<string, IUniform>> {
  const out: Record<string, IUniform> = {}
  await Promise.all(
    names.flatMap((n) =>
      ['c', 'd'].map(async (k) => {
        const t = await load.texture(`surfaces/${n}_${k}.${k === 'c' ? 'webp' : 'jpg'}`, k === 'c')
        t.wrapS = t.wrapT = RepeatWrapping
        t.anisotropy = aniso
        out[`g_${n}_${k}`] = { value: t }
      }),
    ),
  )
  return out
}

const RIPPLES = `
vec2 wDrop(vec2 p,float t,float scale){
  vec2 g=p*scale;vec2 id=floor(g);vec2 f=fract(g)-.5;
  float h=wHash(id);
  float ph=t*(.8+h*.6)+h*7.;
  float cyc=floor(ph);float age=fract(ph);
  vec2 o=(vec2(wHash(id+cyc*1.7),wHash(id+cyc*3.1+9.))-.5)*.4;
  vec2 d=f-o;float r=length(d)+1e-4;
  float front=r-age*.32;
  float env=exp(-front*front*900.)*(1.-age)*(1.-age);
  return d/r*cos(front*160.)*env;
}
vec2 wRain(vec2 p,float t){
  return wDrop(p,t,2.3)+wDrop(p+3.7,t*1.13,3.1)+wDrop(p.yx+8.1,t*.91,1.7).yx;
}`

const HEAD = `
uniform sampler2D g_asphalt_c,g_asphalt_d,g_dirt_c,g_dirt_d,g_paving_c,g_paving_d,gMask,gLight,wMirror;
uniform mat4 wMirrorAt;uniform float wMirrorOn,gHalf;uniform vec2 wRange;uniform vec3 gScale;
${RIPPLES}
float gWave(vec2 p){return wNoise(p)*.7+wNoise(mat2(.6,.8,-.8,.6)*p*2.1+7.)*.3;}
float gLobe(vec2 p){vec2 q=p+vec2(wNoise(p*.8+3.),wNoise(p*.8+17.))*.9;return wNoise(q)*.6+wNoise(mat2(.6,.8,-.8,.6)*q*2.3+7.)*.28+wNoise(q*4.7+1.)*.12;}
vec4 gTap(sampler2D t,vec2 uv,float k){
  vec4 a=texture2D(t,uv);
  vec4 b=texture2D(t,mat2(.8,.6,-.6,.8)*uv*.73+.37);
  return mix(a,b,k);
}`

const COLOR = `
vec2 gp=wPos.xz;
vec2 gm=(gp+gHalf)/(2.*gHalf);
vec4 mask=texture2D(gMask,gm);
float dist=length(wPos-cameraPosition);
float n1=wFbm(gp*.09),n2=wFbm(gp*.7+11.);
float sw=smoothstep(.4,.6,wNoise(gp*.23+5.));
vec2 ua=gp/gScale.x,ud=gp/gScale.y,up=gp/gScale.z;
vec3 ca=gTap(g_asphalt_c,ua,sw).rgb,da=gTap(g_asphalt_d,ua,sw).rgb;
vec3 cd=gTap(g_dirt_c,ud,sw).rgb,dd=gTap(g_dirt_d,ud,sw).rgb;
vec3 cp=texture2D(g_paving_c,up).rgb,dp=texture2D(g_paving_d,up).rgb;
float ha=wLum(texture2D(g_asphalt_c,ua,3.).rgb)*6.,hp=wLum(texture2D(g_paving_c,up,3.).rgb)*3.;
float road=smoothstep(.4,.6,mask.r+(n2-.5)*.4+(ha-.6)*.12);
float pave=smoothstep(.4,.6,mask.g+(n2-.5)*.3+(hp-.8)*.08);
cd=mix(cd,cd*vec3(.8,.82,.86)+vec3(.01),mask.a*.7);
cd*=mix(.75,1.2,n1);
float rut=mask.a*smoothstep(.55,.75,wNoise(vec2(gp.x*.8,gp.y*.8)));
vec3 alb=mix(cd,ca*mix(.7,1.05,n2),road);
vec3 dat=mix(dd,da,road);
alb=mix(alb,cp*mix(.8,1.1,n1),pave);
dat=mix(dat,dp,pave);
float lane=(1.-smoothstep(.06,.09,abs(gp.x)))*step(.5,fract(gp.y/6.))*road*step(abs(gp.y),80.);
lane*=smoothstep(.35,.6,wFbm(gp*1.5))*(1.-pave);
alb=mix(alb,vec3(.36,.31,.22),lane*.5);
float hard=max(road,pave);
alb=mix(alb,vec3(.096,.092,.089)*mix(.7,1.05,n2),.2*road*(1.-pave));
float level=mask.b+(gLobe(gp*.55+11.)-.5)*.42*smoothstep(.05,.4,mask.b);
float edge=clamp(fwidth(level)*1.5,.025,.12);
float pool=smoothstep(.65-edge,.65+edge,level);
float shore=smoothstep(.4,.66,level);
float film=smoothstep(.45,.85,gWave(gp*.3+40.))*(.3+.7*hard);
float wet=clamp(.55+shore*.45+film*.3+rut*.2,0.,1.);
alb*=mix(1.,mix(.6,.55,1.-road),wet);
alb*=1.-pool*.6;
float grain=mix(dat.b,.8,.4*road*(1.-pave));
float rgh=mix(grain,grain*mix(.88,.8,hard),wet);
rgh=mix(rgh,.4,max(shore*.45,film*.35));
rgh=max(rgh,mix(.3,.45,smoothstep(4.,40.,dist)));
rgh=mix(rgh,.06,pool);
diffuseColor.rgb=alb;`

const NORMAL = `
float relief=mix(mix(1.,.75,road),.95,pave)*mix(1.,.6,smoothstep(6.,35.,dist));
vec2 tn=(dat.rg*2.-1.)*relief*mix(1.,.6,shore);
vec2 slope=-tn*vec2(1.,-1.);
float near=1.-smoothstep(5.,18.,dist);
vec2 rain=near>0.&&pool+film>.01?wRain(gp,wTime)*near:vec2(0.);
vec2 calm=vec2(wNoise(gp*2.+wTime*.3),wNoise(gp*2.6-wTime*.25))-.5;
vec2 water=rain*.16+calm*.02;
slope=mix(slope,water,pool);
vec3 wN=normalize(vec3(-slope.x,1.,-slope.y));
normal=normalize((viewMatrix*vec4(wN,0.)).xyz);`

const LIGHT = `
vec3 baked=pow(texture2D(gLight,gm).rgb,vec3(wRange.y))*wRange.x;
${APPLY('baked', '0.', 'wSwitch.x')}
float refl=0.;vec3 mirrored=vec3(0.);
if(wMirrorOn>.5){
  vec4 mc=wMirrorAt*vec4(wPos,1.);
  vec2 muv=mc.xy/mc.w;
  vec3 V=normalize(cameraPosition-wPos);
  vec2 bend=(viewMatrix*vec4(wN.x,0.,wN.z,0.)).xy;
  float damp=max(shore*shore*.35,film*.2)*(1.-smoothstep(.3,.62,rgh));
  float gloss=mix(damp,1.,pool);
  vec2 flatBend=(viewMatrix*vec4(water.x,0.,water.y,0.)).xy;
  bend=mix(bend*.3+flatBend,bend,pool);
  muv=clamp(muv+vec2(-bend.x,bend.y)*mix(.2,.1,pool)*clamp(8./dist,.3,1.5),.001,.999);
  mirrored=texture2D(wMirror,muv).rgb;
  if(gloss>.01){
    vec2 o=mix(vec2(.005,.016),vec2(.0008,.0022),pool);
    mirrored=(mirrored*2.+texture2D(wMirror,muv+o).rgb+texture2D(wMirror,muv-o).rgb+texture2D(wMirror,muv+vec2(o.x,-o.y*1.5)).rgb+texture2D(wMirror,muv+vec2(-o.x,o.y*1.5)).rgb)/6.;
  }
  float facing=clamp(mix(V.y,dot(wN,V),pool),0.,1.);
  float fres=.02+.98*pow(1.-facing,5.);
  fres=mix(min(fres,.5),clamp(fres,.28,.8),pool);
  refl=gloss*fres;
  radiance*=1.-gloss;
}
radiance*=mix(.6,1.,max(pool,shore));`

export function createGround(
  shared: Record<string, IUniform>,
  maps: Record<string, IUniform>,
  info: Record<string, SurfaceInfo>,
  mask: ArrayBuffer,
  half: number,
  size: number,
  light: Texture,
  holes: Box[],
): Mesh {
  const m = new DataTexture(softenPools(new Uint8Array(mask), size), size, size, RGBAFormat)
  m.magFilter = LinearFilter
  m.minFilter = LinearMipmapLinearFilter
  m.generateMipmaps = true
  m.needsUpdate = true
  const mat = new MeshStandardMaterial({ roughness: 1 })
  patch(mat, shared, {
    key: 'ground',
    fhead: HEAD,
    uniforms: {
      ...maps,
      gMask: { value: m },
      gLight: { value: light },
      gHalf: { value: half },
      gScale: { value: [info.asphalt.metres, info.dirt.metres, info.paving.metres] },
    },
    swap: [
      ['#include <map_fragment>', COLOR],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;'],
      ['#include <normal_fragment_maps>', NORMAL],
      ['#include <lights_fragment_maps>', LIGHT],
      [
        '#include <opaque_fragment>',
        `{vec3 sp=reflectedLight.directSpecular;float sl=wLum(sp);outgoingLight-=sp*(1.-1./(1.+sl*mix(2.4,.5,pool)));}
outgoingLight=max(outgoingLight,0.)*(1.-refl)+mirrored*refl;\n#include <opaque_fragment>`,
      ],
    ],
  })
  const geo = cutPlane(half, holes)
  const mesh = new Mesh(geo, mat)
  mesh.receiveShadow = true
  mesh.layers.set(UNMIRRORED_LAYER)
  mesh.name = 'ground'
  return mesh
}

function softenPools(data: Uint8Array, size: number): Uint8Array {
  const a = new Float32Array(size * size)
  const b = new Float32Array(size * size)
  for (let i = 0; i < a.length; i++) a[i] = data[i * 4 + 2]
  const r = 3
  const pass = (from: Float32Array, to: Float32Array, step: number, line: number): void => {
    for (let j = 0; j < size; j++) {
      const o = j * line
      let sum = 0
      for (let k = -r; k <= r; k++) sum += from[o + Math.min(size - 1, Math.max(0, k)) * step]
      for (let i = 0; i < size; i++) {
        to[o + i * step] = sum / (2 * r + 1)
        sum += from[o + Math.min(size - 1, i + r + 1) * step] - from[o + Math.max(0, i - r) * step]
      }
    }
  }
  for (let n = 0; n < 2; n++) {
    pass(a, b, 1, size)
    pass(b, a, size, 1)
  }
  for (let i = 0; i < a.length; i++) data[i * 4 + 2] = Math.round(Math.min(255, Math.max(0, a[i])))
  return data
}

function cutPlane(half: number, holes: Box[]): BufferGeometry {
  const cut = holes.map((b) => [b[0] + 0.15, b[2] + 0.15, b[3] - 0.15, b[5] - 0.15])
  const axis = (k: number): number[] =>
    [...new Set([-half, half, ...cut.flatMap((c) => [c[k], c[k + 2]])])].sort((a, b) => a - b)
  const xs = axis(0)
  const zs = axis(1)
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2
      const cz = (zs[j] + zs[j + 1]) / 2
      if (cut.some((c) => cx > c[0] && cx < c[2] && cz > c[1] && cz < c[3])) continue
      const o = pos.length / 3
      pos.push(xs[i], 0, zs[j + 1], xs[i + 1], 0, zs[j + 1], xs[i + 1], 0, zs[j], xs[i], 0, zs[j])
      nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0)
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}
