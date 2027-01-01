import { Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import type { DataArrayTexture, IUniform, Texture, WebGLRenderer } from 'three'
import type { SurfaceInfo } from './format.ts'
import { layers } from './load.ts'
import type { Loader } from './load.ts'
import { PROBE_GLSL } from './probes.ts'
import { APPLY, FRAME, NORMAL_W, patch } from './shade.ts'

interface SurfaceSet {
  uniforms: Record<string, IUniform>
  remap: Uint8Array
}

export async function loadSurfaces(
  load: Loader,
  renderer: WebGLRenderer,
  names: string[],
  info: Record<string, SurfaceInfo>,
  aniso: number,
): Promise<SurfaceSet> {
  const big = names.filter((n) => info[n].size > 1024)
  const small = names.filter((n) => info[n].size <= 1024)
  const remap = new Uint8Array(256)
  big.forEach((n, i) => (remap[names.indexOf(n)] = i))
  small.forEach((n, i) => (remap[names.indexOf(n)] = 128 + i))
  const set = async (list: string[], kind: string, size: number): Promise<DataArrayTexture> => {
    const images = await Promise.all(
      list.map((n) => load.bitmap(`surfaces/${n}_${kind}.${kind === 'c' ? 'webp' : 'jpg'}`)),
    )
    const t = layers(
      renderer,
      size,
      images.map((image) => ({ image, x: 0, y: 0 })),
      kind === 'c',
      aniso,
    )
    images.forEach((i) => i.close())
    return t
  }
  const [bc, bd, sc, sd] = await Promise.all([
    set(big, 'c', 2048),
    set(big, 'd', 2048),
    set(small, 'c', 1024),
    set(small, 'd', 1024),
  ])
  const metal = new Array<number>(32).fill(0)
  small.forEach((n, i) => (metal[i] = info[n].metal))
  return {
    remap,
    uniforms: {
      wBigC: { value: bc },
      wBigD: { value: bd },
      wSmallC: { value: sc },
      wSmallD: { value: sd },
      wMetal: { value: metal },
    },
  }
}

export const STATIC_VHEAD = `
attribute vec4 aTint;attribute vec4 aInfo;attribute vec2 aLm;
varying vec4 vTint;varying vec2 vTex;varying vec2 vLm;varying vec4 vCell;flat varying vec3 vInfo;varying float vNear;
${PROBE_GLSL}`

export const STATIC_VERT = `
vTint=vec4(aTint.rgb*2.,aTint.a);vTex=uv;vLm=aLm;
int zone=int(aInfo.y+.5)-1;
vInfo=vec3(aInfo.x,zone>=0?1.:0.,aInfo.z/20.);
vec3 wOut=normalize(mat3(modelMatrix)*objectNormal);
vCell=vec4(wCell(wPos+wOut*(zone>=0?.2:.35)+vec3(0.,.1,0.),zone),zone>=0?1.:0.);
vNear=1.;
if(zone>=0){
  vec3 lo=texelFetch(wZones,ivec2(0,zone),0).xyz, hi=texelFetch(wZones,ivec2(1,zone),0).xyz;
  vec3 q=wPos+wOut*.12;
  vec2 gap=min(q.xz-lo.xz,hi.xz-q.xz);
  float up=wPos.y-lo.y;
  float wallGap=min(gap.x,gap.y);
  vNear=mix(.5,1.,smoothstep(0.,.7,up+max(wOut.y,0.)*.25))*mix(.62,1.,smoothstep(.05,.7,wallGap))*mix(.85,1.,smoothstep(0.,.3,hi.y-wPos.y));
}`

export const STATIC_FHEAD = `varying vec4 vTint;varying vec2 vTex;varying vec2 vLm;varying vec4 vCell;flat varying vec3 vInfo;varying float vNear;`

const ARRAYS = `
uniform highp sampler2DArray wBigC,wBigD,wSmallC,wSmallD;
uniform float wMetal[32];
${FRAME}
vec3 wAlbedo(vec2 uv,vec2 dx,vec2 dy){return vInfo.x<127.5?textureGrad(wBigC,vec3(uv,vInfo.x),dx,dy).rgb:textureGrad(wSmallC,vec3(uv,vInfo.x-128.),dx,dy).rgb;}
vec3 wData(vec2 uv,vec2 dx,vec2 dy){return vInfo.x<127.5?textureGrad(wBigD,vec3(uv,vInfo.x),dx,dy).rgb:textureGrad(wSmallD,vec3(uv,vInfo.x-128.),dx,dy).rgb;}`

const WEATHER = `
vec2 st=vec2(vTex.x,-vTex.y);
vec2 sdx=dFdx(st),sdy=dFdy(st);
vec3 gN=inverseTransformDirection(normalize(vNormal),viewMatrix);
vec3 alb=wAlbedo(st,sdx,sdy);
vec3 dat=wData(st,sdx,sdy);
vec2 broad=abs(gN.y)>.7?wPos.xz:vec2(wPos.x+wPos.z,wPos.y);
float macro=wFbm(broad*.21+3.1);
float fine=wFbm(broad*1.3);
alb*=vTint.rgb*mix(vec3(.8,.79,.78),vec3(1.14,1.12,1.08),macro)*(.93+.14*fine);
float grime=vTint.a;
float up=wPos.y-vInfo.z;
float wall=1.-smoothstep(.5,.8,abs(gN.y));
float damp=(1.-smoothstep(.0,1.1+macro*.8,up+(fine-.5)*.6))*wall*grime;
float streak=wFbm(vec2((wPos.x+wPos.z)*2.3,wPos.y*.25));
float outside=1.-vInfo.y;
alb=mix(alb,alb*vec3(.55,.47,.4),damp*.75);
alb*=mix(1.,.72+.4*streak,wall*grime*outside*.8);
float rgh=dat.b;
float wet=outside*smoothstep(.3,.9,gN.y)*.8+outside*wall*.25;
alb*=1.-.3*wet;
rgh=mix(rgh,rgh*.55,wet);
diffuseColor.rgb=alb;`

const NORMALS = `
vec3 tn=wUnpack(dat.rg);
normal=normalize(wFrame(-vViewPosition,normal,vTex)*tn);`

const ROUGH: [string, string][] = [
  ['#include <map_fragment>', WEATHER],
  ['#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(rgh,.08,1.);'],
  ['#include <metalnessmap_fragment>', 'float metalnessFactor=vInfo.x<127.5?0.:wMetal[int(vInfo.x-127.5)]*(1.2-rgh);'],
  ['#include <normal_fragment_maps>', NORMALS],
]

const DECODE = `uniform sampler2D wLight;uniform vec2 wRange;vec3 wDecode(vec3 c){return pow(c,vec3(wRange.y))*wRange.x;}`

export function mappedMaterial(shared: Record<string, IUniform>, set: SurfaceSet): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1 })
  m.shadowSide = DoubleSide
  patch(m, shared, {
    key: 'mapped',
    uniforms: set.uniforms,
    vhead: STATIC_VHEAD,
    vert: STATIC_VERT,
    fhead: STATIC_FHEAD + ARRAYS + DECODE,
    swap: [
      ...ROUGH,
      [
        '#include <lights_fragment_maps>',
        `${NORMAL_W}
        vec3 baked=wDecode(texture2D(wLight,vLm).rgb);
        float relief=1.+(dot(wN,gN)-1.)*.8+(wN.y-gN.y)*.35;
        if(vInfo.y>.5){
          wIrradiance(vCell.xyz,1.,wN);
          relief=1.+clamp(dot(wN-normalize(gN),wKey)*2.5*wKeyShare,-.35,.35)+(dot(wN,gN)-1.)*.6;
        }
        baked*=relief;
        ${APPLY('max(baked,0.)', 'vInfo.y', 'wSwitch.x')}`,
      ],
    ],
  })
  return m
}

export const PROBED: [string, string] = [
  '#include <lights_fragment_maps>',
  `${NORMAL_W}\nvec3 baked=wIrradiance(vCell.xyz,vCell.w,wN);\n${APPLY('baked', 'vCell.w', 'wSwitch.y')}`,
]

const GROUNDED: [string, string] = [
  '#include <lights_fragment_maps>',
  `${NORMAL_W}\nvec3 baked=wIrradiance(vCell.xyz,vCell.w,wN)*vNear;\n${APPLY('baked', 'vCell.w', 'wSwitch.y')}`,
]

export function probedMaterial(shared: Record<string, IUniform>, set: SurfaceSet): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1 })
  patch(m, shared, {
    key: 'probed',
    uniforms: set.uniforms,
    vhead: STATIC_VHEAD,
    vert: STATIC_VERT,
    fhead: STATIC_FHEAD + ARRAYS,
    swap: [...ROUGH, GROUNDED],
  })
  return m
}

export const FAR_LIGHT = `
uniform vec3 wCore,wHaze;uniform float wInMirror;
vec3 wFar(vec3 p,vec3 n,vec3 alb){
  float sun=max(dot(n,wToSun),0.);
  vec3 c=alb*(wOpen(n)*.85+wSunLight*sun/3.14159);
  vec3 toCore=vec3(wCore.x,clamp(p.y,60.,500.),wCore.z)-p;
  float d=length(toCore);
  c+=alb*vec3(.45,.9,1.)*max(dot(n,toCore/d)*.8+.2,0.)*2.2/(1.+d*d/30000.);
  if(wInMirror>.5){
    vec3 v=p-cameraPosition;float l=length(v);
    float toward=pow(max(dot(v/l,wToSun),0.),4.);
    float air=min(1.-exp(-max(l-80.,0.)*.0009),.7);
    c=mix(c,wHaze*.65*(1.+toward*vec3(1.,.7,.35)),air);
  }
  return c;
}`

export function farMaterial(shared: Record<string, IUniform>, set: SurfaceSet): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1 })
  patch(m, shared, {
    key: 'far',
    uniforms: set.uniforms,
    vhead: STATIC_VHEAD,
    vert: STATIC_VERT,
    fhead: STATIC_FHEAD + ARRAYS + FAR_LIGHT,
    swap: [
      [
        '#include <map_fragment>',
        `
      vec2 st=vec2(vTex.x,-vTex.y)*.25;vec2 sdx=dFdx(st),sdy=dFdy(st);
      vec3 gN=inverseTransformDirection(normalize(vNormal),viewMatrix);
      float far=length(wPos-cameraPosition);
      vec2 broad=vec2(wPos.x+wPos.z,wPos.y);
      vec3 alb=wAlbedo(st,sdx,sdy)*vTint.rgb;
      float k=mix(1.,.08,smoothstep(200.,800.,far));
      alb*=mix(.8,1.12,wFbm(broad*.15*k))*(.88+.22*wFbm(vec2(broad.x*.8,broad.y*.08)*k));
      float huge=smoothstep(500.,900.,length(wPos.xz));
      vec2 cellq=vec2(atan(wPos.z-wCore.z,wPos.x-wCore.x)*40.,wPos.y/14.);
      vec2 cf=abs(fract(cellq)-.5);
      float seam=smoothstep(.44,.5,max(cf.x,cf.y));
      alb*=mix(1.,(.68+.1*wHash(floor(cellq)))*(1.-.15*seam)*(.82+.25*wNoise(vec2(cellq.x*.5,wPos.y*.008))),huge);
      alb*=mix(.7,1.,smoothstep(0.,6.,wPos.y));
      diffuseColor.rgb=alb;`,
      ],
      [
        '#include <opaque_fragment>',
        `outgoingLight=wFar(wPos,normalize(gN),diffuseColor.rgb);\n#include <opaque_fragment>`,
      ],
    ],
  })
  return m
}

export function glowMaterial(shared: Record<string, IUniform>): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color: new Color(1, 1, 1) })
  m.onBeforeCompile = (s) => {
    s.uniforms.wTime = shared.wTime
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aTint;varying vec3 vGlow;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvec3 gc=aTint.rgb*2.;vGlow=gc.b>gc.r*1.5?vec3(.3,.85,1.)*aTint.a*1.8:gc*aTint.a*6.;',
      )
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb=vGlow;')
  }
  m.customProgramCacheKey = () => 'stillfall|glow'
  return m
}

export function decalMaterial(shared: Record<string, IUniform>, map: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    map,
    roughness: 0.8,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  })
  patch(m, shared, {
    key: 'decal',
    vhead: STATIC_VHEAD,
    vert: STATIC_VERT,
    fhead: STATIC_FHEAD,
    swap: [
      [
        '#include <color_fragment>',
        'diffuseColor.rgb*=vTint.rgb;diffuseColor.a*=vTint.a;if(diffuseColor.a<.01)discard;',
      ],
      PROBED,
    ],
  })
  return m
}

export function leafMaterial(shared: Record<string, IUniform>, map: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map, roughness: 0.9, alphaTest: 0.4, side: DoubleSide, alphaToCoverage: true })
  patch(m, shared, {
    key: 'leaf',
    move: 'float sway=aTint.a*(1.-(uv.y-floor(aInfo.x/2.)*.5)*2.);transformed.xz+=vec2(sin(wTime*1.7+position.x*.7),cos(wTime*1.3+position.z*.6))*.04*sway;',
    vhead: STATIC_VHEAD + '\nuniform float wTime;',
    vert: STATIC_VERT,
    fhead: STATIC_FHEAD,
    swap: [
      ['#include <color_fragment>', 'diffuseColor.rgb*=vTint.rgb;'],
      [
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nif(vTint.a>.5)normal=normalize((viewMatrix*vec4(normalize(vec3(0.,1.,0.)+normalize(cameraPosition-wPos)*.5),0.)).xyz);',
      ],
      PROBED,
      [
        '#include <opaque_fragment>',
        `if(vTint.a>.5){vec3 V=normalize(wPos-cameraPosition);outgoingLight+=reflectedLight.directDiffuse*1.5*pow(max(dot(V,wToSun),0.),3.);}\n#include <opaque_fragment>`,
      ],
    ],
  })
  return m
}
