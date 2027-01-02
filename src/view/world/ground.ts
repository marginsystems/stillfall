import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  RGBAFormat,
  Vector3,
} from 'three'
import type { IUniform, Texture } from 'three'
import { UNMIRRORED_LAYER } from '../assets.ts'
import type { Box, SurfaceInfo } from './format.ts'
import { HEAPS } from './dress-stone.ts'
import { APPLY, patch } from './shade.ts'
import { fileOf, sheet, stack } from './slabs.ts'
import type { Slabs } from './slabs.ts'
import { BLOCKS } from './surfaces.ts'
import { FOREST_COLOR, FOREST_HEAD } from './woodland-floor.ts'
import type { WoodlandFloor } from './woodland-floor.ts'

export async function nearGround(slabs: Slabs, aniso: number): Promise<Record<string, IUniform>> {
  const names = ['trail', 'grit', 'broken']
  const [gNearC, gNearD] = await Promise.all([
    slabs.lay(stack(names, 'c', 1024, aniso)),
    slabs.lay(stack(names, 'd', 1024, aniso)),
  ])
  return { gNearC, gNearD }
}

export async function groundMaps(
  slabs: Slabs,
  names: readonly string[],
  info: Record<string, SurfaceInfo>,
  aniso: number,
): Promise<Record<string, IUniform>> {
  const all = names.flatMap((name) => ['c', 'd'].map((kind) => ({ name, kind })))
  const laid = await Promise.all(
    all.map(({ name, kind }) =>
      slabs.lay({
        size: info[name].size,
        layers: 0,
        srgb: kind === 'c',
        aniso,
        sheets: [sheet(`surfaces/${fileOf(name, kind)}`)],
      }),
    ),
  )
  return Object.fromEntries(all.map(({ name, kind }, i) => [`g_${name}_${kind}`, laid[i]]))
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
uniform highp sampler2DArray gNearC,gNearD;
uniform vec4 wBlocks[${BLOCKS}];uniform vec3 gHeaps[${HEAPS.length}];
uniform mat4 wMirrorAt;uniform float wMirrorOn,gHalf;uniform vec2 wRange;uniform vec3 gScale;uniform vec3 gMean;
${RIPPLES}
float gBell(float x,float w){return exp(-x*x/(w*w));}
float gWave(vec2 p){return wNoise(p)*.7+wNoise(mat2(.6,.8,-.8,.6)*p*2.1+7.)*.3;}
float gLobe(vec2 p){vec2 q=p+vec2(wNoise(p*.8+3.),wNoise(p*.8+17.))*.9;return wNoise(q)*.6+wNoise(mat2(.6,.8,-.8,.6)*q*2.3+7.)*.28+wNoise(q*4.7+1.)*.12;}
float gFoot(vec2 p){
  float d=9.;
  for(int i=0;i<${BLOCKS};i++){vec4 b=wBlocks[i];d=min(d,length(max(max(b.xy-p,p-b.zw),0.)));}
  return d;
}
float gHeap(vec2 p){
  float k=0.;
  for(int i=0;i<${HEAPS.length};i++)k=max(k,1.-length(p-gHeaps[i].xy)/(gHeaps[i].z*1.9));
  return k;
}
vec4 gTap(sampler2D t,vec2 uv,float k,float soft){
  vec4 a=texture2D(t,uv,soft);
  vec4 b=texture2D(t,mat2(.8,.6,-.6,.8)*uv*.73+.37,soft);
  return mix(a,b,k);
}`

const COORDS = `
vec2 gp=wPos.xz;
vec2 gm=(gp+gHalf)/(2.*gHalf);
vec4 mask=texture2D(gMask,gm);
float dist=length(wPos-cameraPosition);
float n1=wFbm(gp*.09),n2=wFbm(gp*.7+11.);`

const STREET = `
float sw=smoothstep(.4,.6,wNoise(gp*.23+5.));
vec2 ua=gp/gScale.x,ud=gp/gScale.y,up=gp/gScale.z;
vec3 ca=gTap(g_asphalt_c,ua,sw,0.).rgb,da=gTap(g_asphalt_d,ua,sw,1.1).rgb;
vec3 cd=gTap(g_dirt_c,ud,sw,0.).rgb,dd=gTap(g_dirt_d,ud,sw,0.).rgb;
vec3 cp=texture2D(g_paving_c,up).rgb,dp=texture2D(g_paving_d,up).rgb;
float ha=wLum(texture2D(g_asphalt_c,ua,3.).rgb)*6.,hp=wLum(texture2D(g_paving_c,up,3.).rgb)*3.;
float hd=.5/gMean.y,hr=.5/gMean.x,hv=.5/gMean.z;
float road=smoothstep(.4,.6,mask.r+(n2-.5)*.4+(ha-.6)*.12);
float pave=smoothstep(.4,.6,mask.g+(n2-.5)*.3+(hp-.8)*.08);
float close=1.-smoothstep(9.,17.,dist);
float lined=step(8.,gp.y)+step(gp.y,-22.);
float off=abs(gp.x)-5.2;
float hc=wLum(cd)*hd;
vec2 un=gp*.5;
vec2 ndx=dFdx(un),ndy=dFdy(un);
float soil=(1.-road)*(1.-pave);
float crumble=road*(1.-pave);if(crumble>0.)crumble*=max(max(lined*gBell(min(off+.1,0.),.62),4.*mask.r*(1.-mask.r)*.9)*smoothstep(.34,.6,wNoise(gp*.62+3.)*.6+n2*.4+.1),smoothstep(.62,.74,wNoise(gp*.27+71.)*.75+n2*.25));
float gk=0.;float hg=.5;vec3 cg=vec3(0.),dg=vec3(.5,.5,.9);
if(close>0.){
  if(soil>.004){
    vec3 V0=normalize(cameraPosition-wPos);
    vec2 slant=V0.xz/max(V0.y,.4)*.018*(1.-smoothstep(4.,9.,dist));
    float rough=.5*log2(max(dot(ndx,ndx),dot(ndy,ndy)))+log2(float(textureSize(gNearC,0).x))-1.;
    vec2 ut=un+slant*(textureLod(gNearC,vec3(un,0.),rough).a-.45);
    ut=un+slant*(textureLod(gNearC,vec3(ut,0.),rough).a-.45);
    vec4 tr=textureGrad(gNearC,vec3(ut,0.),ndx,ndy);
    float own=close*(1.-.35*smoothstep(.55,.75,wNoise(gp*.9+31.))*(1.-tr.a));
    cd=mix(cd,tr.rgb*vec3(1.3,1.12,.98),own);
    dd=mix(dd,textureGrad(gNearD,vec3(ut,0.),ndx,ndy).rgb,own);
    hc=mix(hc,tr.a,own);
  }
  float want=max(lined*(off>0.?1.05*exp(-max(off-.1,0.)*2.6):.95*exp(-max(-off-.1,0.)*4.6)),.85*exp(-gFoot(gp)*3.2));
  want=max(want,smoothstep(0.,.75,gHeap(gp))*1.1);
  want=want*(.5+.75*n2)+(wNoise(gp*3.1+9.)-.5)*.3;
  if(want>.33||crumble>.37){
    vec2 uk=un*1.37+.21;
    vec4 gr=textureGrad(gNearC,vec3(uk,1.),ndx*1.37,ndy*1.37);
    cg=gr.rgb*vec3(2.1,1.9,1.64)*mix(.75,1.2,n2);
    dg=textureGrad(gNearD,vec3(uk,1.),ndx*1.37,ndy*1.37).rgb;
    hg=gr.a;
    gk=close*smoothstep(.5,.66,want+(hg-.5)*.34);
  }
}
cd=mix(cd,cd*vec3(.8,.82,.86)+vec3(.01),mask.a*.7);
cd*=mix(.75,1.2,n1);
float rut=mask.a>0.?mask.a*smoothstep(.55,.75,wNoise(vec2(gp.x*.8,gp.y*.8))):0.;
vec3 alb=mix(cd,ca*mix(.7,1.05,n2),road);
vec3 dat=mix(dd,da,road);
alb=mix(alb,cp*mix(.8,1.1,n1),pave);
dat=mix(dat,dp,pave);
float lane=(1.-smoothstep(.06,.09,abs(gp.x)))*step(.5,fract(gp.y/6.))*road*step(abs(gp.y),80.);
if(lane>0.)lane*=smoothstep(.35,.6,wFbm(gp*1.5))*(1.-pave);
alb=mix(alb,vec3(.36,.31,.22),lane*.5);
float hard=max(road,pave);
alb=mix(alb,vec3(.096,.092,.089)*mix(.7,1.05,n2),.2*road*(1.-pave));
float gh=clamp(mix(mix(hc,wLum(ca)*hr,road),wLum(cp)*hv,pave),0.,1.);
if(crumble>.05&&dist<30.){
  mat2 turn=mat2(.96,.28,-.28,.96)*1.12;
  vec2 ub=turn*un+vec2(.37,.11);
  vec2 bdx=turn*ndx,bdy=turn*ndy;
  vec4 br=textureGrad(gNearC,vec3(ub,2.),bdx,bdy);
  float k=smoothstep(.2,.55,crumble+(br.a-.5)*.3)*(1.-smoothstep(20.,30.,dist));
  float split=(1. - smoothstep(.05, .34, br.a))*k;
  alb=mix(alb,br.rgb*vec3(.98,.95,.91)*mix(.8,1.08,n2),k)*(1.-.6*split);
  dat=mix(dat,textureGrad(gNearD,vec3(ub,2.),bdx,bdy).rgb,k);
  gh=mix(gh,br.a*.9,k);
  gk=max(gk,close*smoothstep(.72,.95,crumble+(wNoise(gp*2.6+13.)-.5)*.7)*(1. - smoothstep(.38, .62, br.a)));
}
alb=mix(alb,cg,gk);
dat=mix(dat,dg,gk);
gh=mix(gh,hg,gk);
alb*=1.-lined*.42*gBell(max(abs(off)-.1,0.),.045)*close;
float drift=abs(gp.x+(n1-.5)*.9);
float track=road*(1.-pave)*max(gBell(drift-1.75,.36),gBell(drift-3.5,.36))*(.35+.9*n2);`

const WET = `
float low=.5-gh;
float fade=1.-smoothstep(5.,24.,dist);
float level=mask.b;if(mask.b>.05)level+=(gLobe(gp*.55+11.)-.5)*.42*smoothstep(.05,.4,mask.b);if(mask.b>.15)level+=(wNoise(gp*2.7+3.)-.5)*.12*smoothstep(.15,.5,mask.b);
float edge=clamp(fwidth(level)*1.8,.055,.15);
float pool=smoothstep(-edge,edge,level-.65+low*.17*fade);
float shore=smoothstep(.16,.62,level);
float gap=(1. - smoothstep(.2, .55, mix(ha*.5,hp*.5,pave)));
float spread=gWave(gp*.21+40.)*.7+n2*.3;
float film=clamp(.04+.5*track+.4*gap+.75*smoothstep(.38,.66,spread)+rut*.25,0.,1.)*mix(.4,1.,hard);
film=max(film,shore*mix(.75,1.,low+.5));
float grit=gBell(level-.57,.07)*fade;grit=grit>.0005?grit*smoothstep(.42,.7,wNoise(gp*7.3)*.6+wNoise(gp*23.)*.4):0.;
alb*=mix(.8,1.16,smoothstep(.2,.8,gh));
alb*=mix(1.,mix(.66,.5,hard),film);
alb=mix(alb,cd*vec3(.62,.56,.48),grit*.75);
alb*=1.-pool*.55;
float grain=mix(dat.b,.85,.5*road*(1.-pave));
float rgh=mix(grain,mix(.62,.42,hard),film*(1.-grit));
rgh=max(rgh,mix(.3,.45,smoothstep(4.,40.,dist)));
rgh=mix(rgh,.06,pool);
diffuseColor.rgb=alb;`

const STREET_NORMAL = `
float relief=mix(mix(mix(1.2,1.25,close),1.3,road),1.5,pave)*mix(1.,.55,smoothstep(8.,40.,dist));
relief=mix(relief,1.5,gk);
vec2 tn=(dat.rg*2.-1.)*relief;
vec2 uax=dFdx(ua)*6.66,uay=dFdy(ua)*6.66;
if(dist<5.)tn+=(textureGrad(g_asphalt_d,ua*4.1+.31,uax,uay).rg*2.-1.)*.75*(1.-smoothstep(1.5,5.,dist))*(1.-pave*.6)*mix(.35,1.,road)*(1.-gk);`

const WOOD_NORMAL = 'vec2 tn=(dat.rg*2.-1.)*mix(1.1,.52,smoothstep(7.,35.,dist));'
const WATER_NORMAL = `
tn*=mix(1.,.6,shore);
vec2 slope=-tn*vec2(1.,-1.);
float near=1.-smoothstep(5.,18.,dist);
if(pool>0.){vec2 rain=near>0.&&pool+film>.3?wRain(gp,wTime)*near*max(pool,film*.5):vec2(0.);
vec2 calm=vec2(wNoise(gp*2.+wTime*.3),wNoise(gp*2.6-wTime*.25))-.5;
vec2 water=rain*.16+calm*.02;
slope=mix(slope,water,smoothstep(0.,.55,pool));}
vec3 wN=normalize(vec3(-slope.x,1.,-slope.y));
normal=normalize((viewMatrix*vec4(wN,0.)).xyz);`

const LIGHT = `
vec3 baked=pow(texture2D(gLight,gm).rgb,vec3(wRange.y))*wRange.x;
baked*=clamp(1.+dot(wN.xz,normalize(wToSun.xz))*1.35,.4,1.8)*mix(.74,1.1,smoothstep(.1,.6,max(gh,pool)));
${APPLY('baked', '0.', 'wSwitch.x')}
float refl=0.;vec3 mirrored=vec3(0.);
if(wMirrorOn>.5){
  vec4 mc=wMirrorAt*vec4(wPos,1.);
  vec2 muv=mc.xy/mc.w;
  vec3 V=normalize(cameraPosition-wPos);
  vec2 bend=(viewMatrix*vec4(wN.x,0.,wN.z,0.)).xy;
  vec2 mat=clamp(muv+vec2(-bend.x,bend.y*1.8)*.085*clamp(6./dist,.25,1.),.001,.999);
  vec2 still=clamp(muv+vec2(-bend.x,bend.y)*.1*clamp(8./dist,.3,1.5),.001,.999);
  float soft=1.-pool;
  float finer=wMirrorOn-1.;
  float blur=mix(3.,4.6,rgh)-finer;
  vec3 sheen=vec3(0.);
  if(soft>.01)sheen=textureLod(wMirror,mat,blur).rgb*.4+(textureLod(wMirror,mat+vec2(0.,.035),blur+.6).rgb+textureLod(wMirror,mat-vec2(0.,.035),blur+.6).rgb)*.3;
  mirrored=mix(sheen,textureLod(wMirror,still,max((pool>.97?0.:.8)-finer,0.)).rgb,pool);
  float facing=clamp(mix(V.y,dot(wN,V),pool),0.,1.);
  float fres=.02+.98*pow(1.-facing,5.);
  refl=mix(film*(1.-grit*.7)*min(fres,.62)*mix(.9,.45,rgh)*mix(.3,1.,smoothstep(.15,.7,low+.5)),clamp(fres,mix(.26,.055,smoothstep(.28,.55,V.y)),.8),pool);
  radiance*=.35*(1.-max(pool,film));
}else radiance*=mix(.5,1.,max(pool,film));`

export function createGround(
  shared: Record<string, IUniform>,
  maps: Record<string, IUniform>,
  info: Record<string, SurfaceInfo>,
  mask: ArrayBuffer,
  half: number,
  size: number,
  light: Texture,
  holes: Box[],
  near: Record<string, IUniform>,
  woodland?: WoodlandFloor,
): Mesh {
  const m = new DataTexture(softenPools(new Uint8Array(mask), size), size, size, RGBAFormat)
  m.magFilter = LinearFilter
  m.minFilter = LinearMipmapLinearFilter
  m.generateMipmaps = true
  m.needsUpdate = true
  const mat = new MeshStandardMaterial({ roughness: 1 })
  patch(mat, shared, {
    key: woodland ? 'wood-soil' : 'ground',
    fhead: woodland ? HEAD + FOREST_HEAD : HEAD,
    uniforms: {
      ...maps,
      ...near,
      ...woodland,
      gHeaps: { value: HEAPS.map((h) => new Vector3(...h)) },
      gMask: { value: m },
      gLight: { value: light },
      gHalf: { value: half },
      gScale: { value: [info.asphalt.metres, info.dirt.metres, info.paving.metres] },
      gMean: { value: [info.asphalt, info.dirt, info.paving].map(brightness) },
    },
    swap: [
      ['#include <map_fragment>', COORDS + (woodland ? FOREST_COLOR : STREET) + WET],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;'],
      ['#include <normal_fragment_maps>', (woodland ? WOOD_NORMAL : STREET_NORMAL) + WATER_NORMAL],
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

const brightness = ({ mean: [r, g, b] }: SurfaceInfo): number => 0.2126 * r + 0.7152 * g + 0.0722 * b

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
