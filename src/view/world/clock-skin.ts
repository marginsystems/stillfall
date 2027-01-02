import { Color, MeshStandardMaterial } from 'three'
import type { IUniform, Texture } from 'three'
import { patch } from './shade.ts'
import { FOUND, LATE } from './surfaces.ts'

type Shared = Record<string, IUniform>

const LAMP = new Color(1, 0.8, 0.52)

const TURN = `
attribute vec4 aHands;
vec2 kTurn(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(p.x*c+p.y*s,p.y*c-p.x*s);}`

const HIDE = `if(aHands.w<0.||(wInMirror>.5&&aSpot.y<.5))transformed*=0.;`
const SEEN = 'attribute vec2 aSpot;uniform float wInMirror;'

const AXES = 'varying vec3 kAcross;varying vec3 kAlong;'
const AXES_SET = `mat3 kAxes=normalMatrix*mat3(instanceMatrix);
kAcross=normalize(kAxes*vec3(1.,0.,0.));kAlong=normalize(kAxes*vec3(0.,1.,0.));`

const DIAL_HEAD = `
uniform sampler2D kDial,kData;
uniform vec3 kLamp;
varying vec2 vDial;flat varying vec4 vHands;varying vec3 vSun;${AXES}
float kHand(vec2 p,float a,float len,float back,float w){
  vec2 d=vec2(sin(a),cos(a));
  float s=dot(p,d),t=abs(p.x*d.y-p.y*d.x);
  return max(t-w,max(-s-back,s-len));
}
float kOver(vec2 p,vec2 lean,float soft){
  float k=1.;
  k*=smoothstep(-soft*.5,soft,kHand(p+lean*.042,vHands.x,.52,.15,.036));
  k*=smoothstep(-soft*.5,soft,kHand(p+lean*.058,vHands.y,.83,.19,.026));
  k*=mix(.35,1.,smoothstep(-soft*.3,soft*.7,kHand(p+lean*.072,vHands.z,.9,.3,.009)));
  return k;
}`

const DIAL_MAP = `
vec2 kUv=vec2(vDial.x,-vDial.y)*.5+.5;
vec4 kInk=texture2D(kDial,kUv,-.6);
vec3 kDat=texture2D(kData,kUv).rgb;
float kOut=length(vDial);
diffuseColor.rgb=kInk.rgb;
float kSky=mix(.5,1.,kOver(vDial,vec2(0.,1.15),.055))*mix(1.,.45,smoothstep(.7,1.,length(vDial-vec2(0.,.07))));
vec2 kLean=vSun.z>.02?vSun.xy/vSun.z:vec2(0.);
float kLit=kOver(vDial,kLean,.012)*(1.-smoothstep(.95,.985,length(vDial+kLean*.11)));`

export function dialSkin(shared: Shared, face: Texture, data: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.3, metalness: 0 })
  patch(m, shared, {
    key: 'dial',
    uniforms: { kDial: { value: face }, kData: { value: data }, kLamp: { value: LAMP } },
    move: HIDE,
    vhead: `${SEEN}attribute vec4 aHands;uniform vec3 wToSun;varying vec2 vDial;flat varying vec4 vHands;varying vec3 vSun;${AXES}`,
    vert: `vDial=position.xy;vHands=aHands;vSun=transpose(mat3(instanceMatrix))*wToSun;${AXES_SET}`,
    fhead: DIAL_HEAD,
    swap: [
      ['#include <map_fragment>', DIAL_MAP],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(kDat.b,.12,1.);'],
      ['#include <normal_fragment_maps>', 'vec2 kn=kDat.rg*2.-1.;normal=normalize(normal+kn.x*kAcross+kn.y*kAlong);'],
      ['#include <emissivemap_fragment>', 'totalEmissiveRadiance+=kLamp*kInk.a*vHands.w;'],
      FOUND,
      [LATE, `irradiance*=kSky;\n${LATE}\nreflectedLight.directDiffuse*=kLit;reflectedLight.directSpecular*=kLit;`],
    ],
  })
  return m
}

export function handSkin(shared: Shared): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.75 })
  patch(m, shared, {
    key: 'hands',
    vhead: `${SEEN}${TURN}attribute float aPart;`,
    move: `${HIDE}
    float ka=aPart<.5?aHands.x:aPart<1.5?aHands.y:aPart<2.5?aHands.z:0.;
    transformed.xy=kTurn(transformed.xy,ka);
    vNormal=normalize(normalMatrix*(mat3(instanceMatrix)*vec3(kTurn(normal.xy,ka),normal.z)));`,
    swap: [FOUND],
  })
  return m
}

const SPOT = `varying vec2 vDial;flat varying float vSeed;flat varying float vWet;${AXES}`

const RAIN = `
vec2 kTilt=vec2(0.);float kBead=0.;
for(int i=0;i<3;i++){
  float n=i==0?6.:i==1?13.:27.;
  vec2 q=vDial*n+vSeed*vec2(7.3,3.1)+float(i)*9.7;
  vec2 cell=floor(q),f=fract(q)-.5;
  float a=wHash(cell),b=wHash(cell+31.7),c=wHash(cell+71.3);
  if(c>mix(.42,.7,vDial.y*.5+.5))continue;
  vec2 p=f-(vec2(a,b)-.5)*.5;
  float size=mix(.1,.27,a*b);
  p.y*=p.y>0.?.62:1.05;
  float d=length(p)/size;
  if(d<1.&&kBead<.5){kTilt=p/size*(.55+.35*d);kBead=1.;}
}
kTilt*=vWet;kBead*=vWet;
float kRim=length(vDial);
float kFilm=smoothstep(.62,1.,kRim)*(.45+.55*wFbm(vDial*5.+vSeed))*(.55-.45*vDial.y)+.12*wFbm(vec2(vDial.x*16.,vDial.y*1.6)+vSeed);
diffuseColor.rgb=mix(vec3(.02),vec3(.17,.14,.11),kFilm);
diffuseColor.a=.015+kFilm*.34+kBead*.07;`

export function glassSkin(shared: Shared): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.05, metalness: 0, transparent: true, depthWrite: false })
  patch(m, shared, {
    key: 'clockglass',
    move: HIDE,
    vhead: `${SEEN}attribute vec4 aHands;${SPOT}`,
    vert: `vDial=position.xy;vSeed=aSpot.x;vWet=aSpot.y;${AXES_SET}`,
    fhead: SPOT,
    swap: [
      ['#include <map_fragment>', RAIN],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=.05+kFilm*.5*(1.-kBead);'],
      ['#include <normal_fragment_maps>', 'normal=normalize(normal+kAcross*kTilt.x+kAlong*kTilt.y);'],
      FOUND,
      [
        '#include <opaque_fragment>',
        `float kf=.04+.96*pow(max(1.-abs(dot(normal,normalize(vViewPosition))),0.),5.);
        vec3 ks=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
        float ka=clamp(diffuseColor.a+kf*(1.-diffuseColor.a),0.,1.);
        gl_FragColor=vec4((totalDiffuse*diffuseColor.a+ks)/max(ka,.001),ka);`,
      ],
    ],
  })
  return m
}
