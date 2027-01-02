import { SEWN } from './sewn.ts'
import type { IUniform, Material, MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three'

interface Hooks {
  key: string
  vertHead: string
  vert: string
  fragHead: string
  swap: readonly (readonly [string, string])[]
  time?: IUniform<number>
}

export function hook(m: Material, h: Hooks): void {
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${h.vertHead}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${h.vert}`)
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${h.fragHead}`)
    for (const [a, b] of h.swap) f = f.replace(a, b)
    s.fragmentShader = f
    if (h.time) s.uniforms.uTime = h.time
  }
  m.customProgramCacheKey = () => h.key
}

export const NOISE = `
float sHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float sNoise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(
    mix(mix(sHash(i),sHash(i+vec3(1,0,0)),f.x),mix(sHash(i+vec3(0,1,0)),sHash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(sHash(i+vec3(0,0,1)),sHash(i+vec3(1,0,1)),f.x),mix(sHash(i+vec3(0,1,1)),sHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
vec3 sBump(vec3 p,vec3 n,float h){
  vec3 sx=dFdx(p),sy=dFdy(p);
  vec3 r1=cross(sy,n),r2=cross(n,sx);
  float det=dot(sx,r1);
  vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  return normalize(max(abs(det),1e-12)*n-g);
}
vec2 sFlat(vec3 p,vec3 n){
  n=abs(n);
  return n.z>n.x&&n.z>n.y?p.xy:n.x>n.y?p.zy:p.xz;
}
vec3 sBead(vec2 p){
  vec2 i=floor(p),f=fract(p)-.5;
  float a=sHash(vec3(i,3.)),b=sHash(vec3(i,9.)),c=sHash(vec3(i,17.));
  vec2 o=f-(vec2(a,b)-.5)*.5;
  float r=mix(.09,.27,c*c),d=length(o)/r;
  return vec3(o/r*(1.-smoothstep(.5,1.,d)),step(.38,c)*(1.-smoothstep(.82,1.,d)));
}`

export const GRAZE = (sheen: string): string => `
float sGraze=pow(1.-clamp(dot(geometryNormal,geometryViewDir),0.,1.),3.2);
reflectedLight.indirectDiffuse+=irradiance*RECIPROCAL_PI*sGraze*${sheen};
#include <lights_fragment_end>`

const VERT_HEAD = `varying vec3 sP,sN;`
const VERT = `sP=position;sN=normal;`

const CLASS = `
float sClass(vec4 tex,vec2 uv,vec3 p,float metal){
#ifdef CUSTODIAN
  return abs(p.x)>.42&&abs(p.x)<.588&&p.y>1.2?1.:tex.a;
#else
  vec2 c=floor(uv*vec2(3.,2.));
  float k=c.x+c.y*3.;
  if(metal>.5)return .5;
  if(k<1.5)return 1.;
  if(k<3.5)return .7;
  if(k>4.5)return .86;
  float side=abs(p.x);
  return p.y<.405&&side<.3?.72:side>.66?.86:side>.585?.72:1.;
#endif
}`

const TINT = `
#include <map_fragment>
float sPx=length(fwidth(sP));
float sNear=(1.-smoothstep(.001,.0045,sPx)),sFine=(1.-smoothstep(.0003,.0012,sPx));
float sMetal=texture2D(metalnessMap,vMetalnessMapUv).b;
float sG=sClass(sampledDiffuseColor,vMapUv,sP,sMetal);
float sBrass=(1.-smoothstep(.54,.62,sG));
float sRub=(1.-smoothstep(.74,.8,sG))*(1.-sBrass);
float sHide=(1.-smoothstep(.885,.915,sG))*(1.-sRub)*(1.-sBrass);
float sCloth=1.-max(max(sBrass,sRub),sHide);
float sA=sNoise(sP*34.),sB=sNoise(sP*110.+7.),sC=sNoise(sP*330.+3.);
diffuseColor.rgb*=mix(1.,.74+.52*sB,.6*sNear*(1.-sBrass));
diffuseColor.rgb*=mix(1.,.8+.4*sC,.5*sFine);
vec2 sCell=floor(vMapUv*vec2(3.,2.));
float sSuit=step(abs(sCell.x+sCell.y*3.-4.),.5),sRise=0.;
#ifdef PANELS
Sewn sS=sSewn(sP,normalize(sN));
float sIn=sSuit*(abs(sP.x)>.72?max(sCloth,sHide):sCloth);
vec3 sDye=mix(mix(vec3(.98,.95,.93),vec3(.66,.185,.18),sS.ox),vec3(.56,.55,.55),sS.hood);
diffuseColor.rgb*=mix(vec3(1.),sDye,sIn);
diffuseColor.rgb*=1.-.62*sS.seam*sIn;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.245,.16)*(.6+.7*sC),.9*sS.thread*sIn);
sRise=sS.rise*sIn;
#endif
float sWeave=0.;
if(sCloth>.3&&sPx<.0014){
  vec2 w=sFlat(sP,sN)*2700.;
  float slub=sNoise(vec3(w.x*.09,w.y*.9,1.))+sNoise(vec3(w.x*.9,w.y*.09,5.))-1.;
  float fade=(1.-smoothstep(.0006,.0014,sPx));
  sWeave=(sin(w.x)*sin(w.y)*.5+.5)*fade;
  diffuseColor.rgb*=1.+sCloth*(.34*slub*fade-.3*sWeave);
}
float sArm=smoothstep(.6,.625,abs(sP.x)),sBoot=(1.-smoothstep(.39,.42,sP.y))*(1.-sArm);
float sCrease=0.;
if(sNear>0.&&sHide+sRub>.1){
  vec3 q=sP*(sArm>.5?vec3(104.,17.,17.):vec3(17.,104.,17.))+1.8*sA;
  float k=abs(2.*sNoise(q)-1.)+1.4*(1.-smoothstep(.4,.56,sNoise(q*.47+11.)));
  float where=sArm*(1.-.5*smoothstep(.72,.76,abs(sP.x)))+sBoot*smoothstep(.07,.11,sP.y)*(1.-smoothstep(.22,.36,sP.y));
  sCrease=sSuit*(1.-smoothstep(0.,.46,k))*where*(sHide+sRub);
  diffuseColor.rgb*=1.-.4*sCrease*sNear;
}
float sLip=sSuit*max(smoothstep(.36,.385,sP.y)*step(sP.y,.46)*smoothstep(.2,.6,normalize(sN).y)*(1.-sArm)*(1.-sCloth),.8*smoothstep(.556,.576,abs(sP.x))*step(abs(sP.x),.6)*sCloth);
diffuseColor.rgb*=1.-.85*sLip;
float sTop=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))+1e-4;
float sGrey=(1.-smoothstep(.25,.5,1.-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))/sTop));
diffuseColor.rgb*=mix(1.,min(1.,.055/sTop),sRub*sGrey);
float sMud=(1.-sBrass)*(1.-smoothstep(.02,.3,sP.y+.22*(sA-.5)+.1*(sB-.5)))*(.45+.55*sC);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.088,.07,.05)*(.6+.8*sB),.72*sMud);
float sDust=sCloth*smoothstep(.2,.95,normalize(sN).y)*smoothstep(.3,.7,sB*.5+sC*.5)*.35;
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.7+vec3(.022,.019,.014),sDust);`

const ROUGH = `
#include <roughnessmap_fragment>
roughnessFactor=mix(roughnessFactor,sCloth*(.68+.16*sA-.1*sB+.1*sWeave)+sHide*(.68-.16*sA)+sRub*(.64-.14*sA)+sBrass*(.34+.16*sB),mix(.8,1.,sCloth));
roughnessFactor=mix(roughnessFactor,.9,max(sDust,.7*sMud));`

const METAL = `
#include <metalnessmap_fragment>
metalnessFactor=sBrass*.94;`

const NORMAL = `
#include <normal_fragment_maps>
float sRib=sRub*smoothstep(.05,.08,sP.x)*step(sP.x,.32)*step(1.43,sP.y)*step(sP.y,1.64);
normal=normalize(mix(normal,nonPerturbedNormal,max(.38*sCloth,.66*sRib)));
float sH=sCloth*(.00055*abs(2.*sNoise(sP*vec3(52.,30.,52.)+sA)-1.)+.0003*sC*sFine+.00016*sWeave)
  -.0013*sCrease+sRise+sHide*(.0003*sB+.00035*sC*sFine)+sRub*.0001*sB+sBrass*.0001*sC*sFine;
float sTight=clamp(length(fwidth(vViewPosition))/max(sPx,1e-6),0.,1.);
normal=sBump(-vViewPosition,normal,sH*sNear*sTight*sTight);
float sUp=inverseTransformDirection(normal,viewMatrix).y;
float sRun=sNoise(vec3(sP.x*150.,sP.y*9.,sP.z*150.));
float sWet=clamp(smoothstep(-.15,.7,sUp)*(.5+.7*sA)+.55*smoothstep(.62,.74,sRun)*smoothstep(-.6,0.,sUp),0.,1.);
sWet*=(1.-.72*sCloth)*(1.-sLip)*(1.-.6*sRib);
diffuseColor.rgb*=mix(1.,.72,sWet*(1.-sBrass)*(1.-.5*sRub));
roughnessFactor=mix(roughnessFactor,sCloth*.62+sHide*.46+sRub*.47+sBrass*.22,sWet*.85);
if(sPx<.0011){
  vec3 b=sBead(sFlat(sP,sN)*155.);
  float k=b.z*(1.-smoothstep(.0005,.0011,sPx))*smoothstep(-.55,.1,sUp)*(1.-.85*sCloth)*(1.-sLip);
  vec3 t=normalize(cross(normal,vec3(0.,1.,.01)));
  normal=normalize(normal+k*.9*(t*b.x+cross(normal,t)*b.y));
  roughnessFactor=mix(roughnessFactor,.07,k);
  metalnessFactor*=1.-k;
}`

const MATT = `
#include <lights_physical_fragment>
material.specularColor*=(1.-.5*sCloth-.35*sHide)*(1.-.9*sLip);
material.specularF90=(1.-.6*sCloth-.3*sHide)*(1.-.9*sLip);`

const SHEEN = `(sCloth*vec3(.05,.051,.054)+sHide*vec3(.07,.06,.05)+sRub*(1.-.6*sRib)*vec3(.15,.155,.165)+sWet*.06*(1.-sCloth))*(1.-.9*sLip)`

export function dressBody(m: MeshStandardMaterial, custodian: boolean, panels: boolean): void {
  hook(m, {
    key: `surface${custodian ? 1 : 0}${panels ? 1 : 0}`,
    vertHead: VERT_HEAD,
    vert: VERT,
    fragHead: [
      custodian ? '#define CUSTODIAN' : '',
      panels ? '#define PANELS' : '',
      VERT_HEAD,
      NOISE,
      CLASS,
      panels ? SEWN : '',
    ].join('\n'),
    swap: [
      ['#include <map_fragment>', TINT],
      ['#include <roughnessmap_fragment>', ROUGH],
      ['#include <metalnessmap_fragment>', METAL],
      ['#include <normal_fragment_maps>', NORMAL],
      ['#include <lights_physical_fragment>', MATT],
      ['#include <lights_fragment_end>', GRAZE(SHEEN)],
    ],
  })
}
