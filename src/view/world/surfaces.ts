import { Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, Vector2, Vector3 } from 'three'
import type { IUniform, Texture } from 'three'
import type { SurfaceInfo } from './format.ts'
import { PROBE_GLSL } from './probes.ts'
import { APPLY, FRAME, NORMAL_W, patch } from './shade.ts'
import { stack } from './slabs.ts'
import type { Slabs } from './slabs.ts'
import { SWAY } from './spans.ts'

interface SurfaceSet {
  uniforms: Record<string, IUniform>
  remap: Uint8Array
}

export async function loadSurfaces(
  slabs: Slabs,
  names: string[],
  info: Record<string, SurfaceInfo>,
  aniso: number,
): Promise<SurfaceSet> {
  const big = names.filter((n) => info[n].size > 1024)
  const small = names.filter((n) => info[n].size <= 1024)
  const remap = new Uint8Array(256)
  big.forEach((n, i) => (remap[names.indexOf(n)] = i))
  small.forEach((n, i) => (remap[names.indexOf(n)] = 128 + i))
  const [wBigC, wBigD, wSmallC, wSmallD] = await Promise.all([
    slabs.lay(stack(big, 'c', 2048, aniso)),
    slabs.lay(stack(big, 'd', 2048, aniso)),
    slabs.lay(stack(small, 'c', 1024, aniso)),
    slabs.lay(stack(small, 'd', 1024, aniso)),
  ])
  const metal = new Array<number>(32).fill(0)
  small.forEach((n, i) => (metal[i] = info[n].metal))
  const known = new Vector3(128 + small.indexOf('enamel'), 128 + small.indexOf('iron'), big.indexOf('terrazzo'))
  return {
    remap,
    uniforms: {
      wBigC,
      wBigD,
      wSmallC,
      wSmallD,
      wMetal: { value: metal },
      wKnown: { value: known },
      wWall: { value: new Vector2(big.indexOf('plaster'), big.indexOf('worn')) },
    },
  }
}

const DEPTH_STEP = 2 ** -23

const LIFTED = `gl_Position.z-=aInfo.w*${DEPTH_STEP}*gl_Position.w;`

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
}
${LIFTED}`

export const STATIC_FHEAD = `varying vec4 vTint;varying vec2 vTex;varying vec2 vLm;varying vec4 vCell;flat varying vec3 vInfo;varying float vNear;`

export const BLOCKS = 8

const PATTERNS = `
float wCorner(vec2 p){
  float d=9.;
  for(int i=0;i<${BLOCKS};i++){vec4 b=wBlocks[i];d=min(d,length(min(abs(p-b.xy),abs(p-b.zw))));}
  return d;
}
vec2 wRoof(vec3 n,float fine,inout vec3 alb,inout float rgh,inout float wet){
  vec2 fall=normalize(n.xz);
  float along=dot(wPos.xz,vec2(-fall.y,fall.x))+40.,down=dot(wPos.xz,fall)+80.;
  vec2 sheet=vec2(floor(along/.96),0.);
  float shift=wHash(sheet+3.1);
  sheet.y=floor(down/2.3+shift);
  float a=wHash(sheet),b=wHash(sheet+17.3);
  vec2 f=vec2(fract(along/.96),fract(down/2.3+shift));
  float run=wFbm(vec2(along*6.5,down*.55+a*9.));
  float blot=wFbm(vec2(along,down)*1.15+b*5.);
  float far=(1. - smoothstep(0., .7, fwidth(along*6.5)));
  float rust=smoothstep(.46,.68,blot*.55+run*.4*mix(.6,1.,far)+(a-.5)*.1+.17*smoothstep(.6,1.,f.y)+.07*(1. - smoothstep(0., .15, f.y)));
  float column=floor(along/.24),lower=step(.52,f.y);
  float below=(f.y-mix(.43,.93,lower))*2.3;
  below=below<0.&&lower<.5?below+1.15:below;
  float own=wHash(vec2(column,sheet.y*2.+lower+.5));
  float aside=(fract(along/.24)-.5)*.24;
  float nail=(1. - smoothstep(.009, .019, length(vec2(aside,below))))*far;
  float gone=step(own,.16);
  float weep=step(.5,own)*(1. - smoothstep(0., .035+.03*own, abs(aside+(run-.5)*.03)))*smoothstep(-.02,.03,below)*exp(-max(below,0.)*mix(3.2,1.4,own));
  rust=max(rust,weep*.85*(1. - smoothstep(.2, 1.6, fwidth(along*6.5))));
  float seam=max(smoothstep(.975,.992,f.x),smoothstep(.985,.996,f.y));
  float l=wLum(alb);
  vec3 zinc=vec3(.94,.98,1.02)*l*mix(.84,1.1,a)*(.78+.42*fine);
  vec3 iron=mix(vec3(.3,.128,.052),vec3(.15,.066,.032),smoothstep(.35,.7,run))*(.6+l*2.4);
  alb=mix(zinc,iron,rust*.88);
  alb*=(1.-.66*seam)*(1.-nail*mix(.35,.95,gone));
  rgh=mix(mix(.5,.6,b),.84,rust);
  wet*=mix(.5,.1,rust)*mix(.5,1.,smoothstep(.45,.7,run));
  vec2 q=vec2(along,down)*1.9+a*13.;
  float deep=smoothstep(.35,.8,b)*1.1+.25;
  float h=wNoise(q);
  return vec2(wNoise(q+vec2(.12,0.))-h,wNoise(q+vec2(0.,.12))-h)*deep*2.1;
}
vec2 wTiles(vec2 p,float macro,float fine,inout vec3 alb,inout float rgh){
  vec2 q=p/.48+.25,w=max(fwidth(q),1e-4);
  vec2 cell=floor(q),f=fract(q);
  vec2 tri=2.*(abs(fract((q-.5*w)*.5)-.5)-abs(fract((q+.5*w)*.5)-.5))/w;
  float dark=.5-.5*tri.x*tri.y;
  float own=wHash(cell);
  float worn=smoothstep(.42,.75,wFbm(p*.55+4.)*.7+fine*.3);
  vec2 gap=min(f,1.-f);
  float line=1.-smoothstep(.008,.02+.7*max(w.x,w.y),min(gap.x,gap.y));
  line*=1./(1.+20.*max(w.x,w.y));
  float l=wLum(alb);
  vec3 stone=alb*mix(vec3(1.34,1.28,1.14),vec3(.3,.335,.315),dark)*(.86+.26*own);
  alb=mix(stone,vec3(l)*vec3(.8,.74,.64),worn*.42);
  alb*=mix(1.,.42,line);
  rgh=mix(mix(.3,.24,dark),.62,worn)+.12*fine;
  rgh=mix(rgh,.9,line);
  return (step(f,vec2(.5))*2.-1.)*line*step(gap,gap.yx)*.3;
}`

const ARRAYS = `
uniform highp sampler2DArray wBigC,wBigD,wSmallC,wSmallD;
uniform float wMetal[32];
uniform vec3 wKnown;
uniform vec2 wWall;
uniform vec4 wBlocks[${BLOCKS}];
${FRAME}
vec3 wAlbedo(vec2 uv,vec2 dx,vec2 dy){return vInfo.x<127.5?textureGrad(wBigC,vec3(uv,vInfo.x),dx,dy).rgb:textureGrad(wSmallC,vec3(uv,vInfo.x-128.),dx,dy).rgb;}
vec3 wData(vec2 uv,vec2 dx,vec2 dy){return vInfo.x<127.5?textureGrad(wBigD,vec3(uv,vInfo.x),dx,dy).rgb:textureGrad(wSmallD,vec3(uv,vInfo.x-128.),dx,dy).rgb;}
${PATTERNS}`

const WEATHER = `
vec2 st=vec2(vTex.x,-vTex.y);
vec2 sdx=dFdx(st),sdy=dFdy(st);
vec3 gN=inverseTransformDirection(normalize(vNormal),viewMatrix);
vec3 alb=wAlbedo(st,sdx,sdy);
vec3 dat=wData(st,sdx,sdy);
vec2 broad=abs(gN.y)>.7?wPos.xz:vec2(wPos.x+wPos.z,wPos.y);
float macro=wFbm(broad*.21+3.1);
float fine=wFbm(broad*1.3);
if(vInfo.x==wWall.x&&vInfo.y<.5&&abs(gN.y)<.5){
  float corner=wCorner(wPos.xz+wPos.y*.02);
  float foot=wPos.y-vInfo.z;
  float patchy=wFbm(broad*.62+166.);
  float bare=.95*exp(-corner*2.6)*(.55+.9*patchy)+.42*exp(-max(foot-.45,0.)*1.9)*smoothstep(.42,.62,patchy)+.62*smoothstep(.61,.72,patchy);
  if(bare>.12){
    vec2 os=st*2.162+vec2(.31,.17);
    vec3 old=textureGrad(wBigC,vec3(os,wWall.y),sdx*2.162,sdy*2.162).rgb;
    float red=smoothstep(.07,.19,old.r-old.b);
    float k=smoothstep(.42,.56,bare+(red-.5)*.34+(wFbm(broad*6.3)-.5)*.22);
    float rim=k*(1.-k)*4.;
    vec3 tone=mix(vec3(1.22),mix(vec3(1.35),vec3(1.05,.95,.88)/max(vTint.rgb,.2),.75),red);
    alb=mix(alb,old*tone,k)*(1.-.34*rim);
    dat=mix(dat,textureGrad(wBigD,vec3(os,wWall.y),sdx*2.162,sdy*2.162).rgb,k);
  }
}
float chip=vInfo.x==wKnown.x?1.-smoothstep(.05,.34,alb.g+alb.b-alb.r):0.;
alb*=mix(vTint.rgb,vec3(1.),chip)*mix(vec3(.8,.79,.78),vec3(1.14,1.12,1.08),macro)*(.93+.14*fine);
float grime=vTint.a;
float up=wPos.y-vInfo.z;
float wall=1.-smoothstep(.5,.8,abs(gN.y));
float damp=(1.-smoothstep(.0,1.1+macro*.8,up+(fine-.5)*.6))*wall*grime;
float outside=1.-vInfo.y;
float streak=outside*wall*grime>0.?wFbm(vec2((wPos.x+wPos.z)*2.3,wPos.y*.25)):0.;
alb=mix(alb,alb*vec3(.55,.47,.4),damp*.75);
alb*=mix(1.,.72+.4*streak,wall*grime*outside*.8);
if(outside*wall*grime>.01){
  float side=abs(gN.x)>abs(gN.z)+.004?wPos.z:wPos.x;
  float runs=smoothstep(.5,.78,wNoise(vec2(side*9.1,wPos.y*.42+wNoise(vec2(side*1.3,3.))*5.))*.75+wNoise(vec2(side*31.,wPos.y*.9))*.25)*smoothstep(.35,.62,wFbm(vec2(side*.6,wPos.y*.35)+7.));
  alb*=mix(vec3(1.),vec3(.56,.5,.43),runs*wall*min(1.,grime*1.5)*.75);
}
float rgh=dat.b;
float wet=outside*smoothstep(.3,.9,gN.y)*.8+outside*wall*.25;
vec2 joint=vec2(0.);
if(vInfo.x==wKnown.y&&gN.y>.3&&gN.y<.995&&outside>.5)joint=wRoof(gN,fine,alb,rgh,wet);
if(vInfo.x==wKnown.z&&gN.y>.8&&outside<.5)joint=wTiles(wPos.xz,macro,fine,alb,rgh);
alb*=1.-.3*wet;
rgh=mix(rgh,rgh*.55,wet);
diffuseColor.rgb=alb;`

const NORMALS = `
vec3 tn=wUnpack(dat.rg);
tn.xy+=joint;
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

export const LATE = '#include <lights_fragment_end>'

export const FOUND: [string, string] = [
  '#include <lights_fragment_maps>',
  `${NORMAL_W}
  vec3 wG=inverseTransformDirection(nonPerturbedNormal,viewMatrix);
  int zone=wFind(wPos+wG*.15);
  float inside=zone>=0?1.:0.;
  vec3 baked=wIrradiance(wCell(wPos+wG*mix(.3,.15,inside),zone),inside,wN);
  ${APPLY('baked', 'inside', 'wSwitch.y')}`,
]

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
      .replace('#include <common>', '#include <common>\nattribute vec4 aTint;attribute vec4 aInfo;varying vec3 vGlow;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n${LIFTED}`)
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
    move: `float sway=aTint.a*(1.-(uv.y-floor(aInfo.x/2.)*.5)*2.);transformed.xz+=vec2(sin(wTime*1.7+position.x*.7),cos(wTime*1.3+position.z*.6))*${SWAY}*sway;`,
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
