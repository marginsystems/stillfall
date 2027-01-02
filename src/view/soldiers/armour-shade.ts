import { DoubleSide, MeshStandardMaterial } from 'three'
import type { IUniform } from 'three'
import { AMBER, TRACED, TRACED_HEAD } from './lenses.ts'
import { GRAZE, NOISE, hook } from './surface.ts'
import { BELL, TANK } from './warden.ts'

export const clockwork: IUniform<number> = { value: 0 }

const num = (v: number): string => v.toFixed(5)

const PLATE_HEAD = `
attribute vec4 aTag;
varying vec3 sP,sN;
varying vec4 arTag;`

const PLATE = `
#include <map_fragment>
float sPx=length(fwidth(sP));
float sNear=(1.-smoothstep(.0012,.006,sPx)),sFine=(1.-smoothstep(.0003,.0012,sPx));
float arPart=floor(arTag.x+.5),arEdge=clamp(arTag.y,0.,1.);
vec3 arQ=sP+arTag.z*vec3(1.7,.9,2.3);
float sA=sNoise(arQ*13.),sB=sNoise(arQ*47.),sC=sNoise(arQ*190.),sD=sNoise(arQ*560.);
float arEnam=step(5.5,arPart),arSteel=step(arPart,.5)+arEnam,arBrass=step(.5,arPart)*step(arPart,1.5),arHide=step(1.5,arPart)*step(arPart,2.5);
float arRub=step(2.5,arPart)*step(arPart,3.5),arBolt=step(3.5,arPart)*step(arPart,4.5),arIron=step(4.5,arPart)*step(arPart,5.5);
vec2 arF=sFlat(sP,sN);
float arCut=0.,arDent=0.;
for(int i=0;i<3;i++){
  float k=float(i),c=cos(k*1.3+.5+arTag.z),s=sin(k*1.3+.5+arTag.z);
  vec2 r=vec2(c*arF.x-s*arF.y,s*arF.x+c*arF.y);
  float line=smoothstep(.87,.95,sNoise(vec3(r.x*620.,r.y*15.,k*7.+arTag.z)));
  arCut=max(arCut,line*smoothstep(.62,.76,sNoise(vec3(r*15.,k*3.+arTag.z))));
}
vec2 arI=floor(arF*13.),arG=fract(arF*13.)-.5;
float arH=sHash(vec3(arI,arTag.z+2.));
vec2 arO=arG-(vec2(sHash(vec3(arI,5.)),sHash(vec3(arI,8.)))-.5)*.5;
float arR=length(arO)/mix(.06,.15,fract(arH*13.));
float arHit=step(.9,arH)*arSteel;
arDent=arHit*(1.-smoothstep(.2,1.,arR));
float arWorn=smoothstep(.5,.95,arEdge*(.62+.5*sB)+.3*sC*arEdge);
float arPaint=arEnam*smoothstep(.3,.35,sA*.45+sB*.33+sC*.22-arEdge*.44);
arPaint*=1.-.8*arCut;
float arGrime=smoothstep(.42,.72,sNoise(arQ*vec3(31.,7.,31.))*.55+sA*.45);
vec3 arBare=mix(vec3(.165,.162,.16),vec3(.1,.092,.086),smoothstep(.3,.75,sB*.45+sA*.3+sC*.25));
arBare=mix(arBare,vec3(.11,.045,.02),.5*smoothstep(.58,.74,sNoise(arQ*26.+3.))*(1.-arWorn));
arBare=mix(arBare,vec3(.44,.42,.395),max(arWorn*.9,arCut*.55));
vec3 arEnamel=mix(vec3(.14,.0285,.0205),vec3(.09,.021,.0165),sB)*(.75+.5*sC);
vec3 arGold=mix(mix(vec3(.33,.19,.062),vec3(.1,.06,.026),arGrime),vec3(.8,.58,.29),max(arWorn*.85,arCut*.5));
vec3 arSkin=mix(vec3(.07,.038,.02),vec3(.032,.018,.011),sB)*(.7+.6*sC)+vec3(.03,.019,.011)*arEdge;
vec3 arBlack=mix(vec3(.022),vec3(.05,.048,.046),sC);
vec3 arNut=mix(vec3(.12,.11,.1),vec3(.55,.52,.48),clamp(arEdge*.55+sB*.4-.25,0.,1.));
vec3 arDark=mix(mix(vec3(.05,.048,.046),vec3(.09,.05,.03),.6*arGrime),vec3(.42,.4,.38),arWorn*.8);
vec3 arCol=arSteel*mix(arBare,arEnamel,arPaint)+arBrass*arGold+arHide*arSkin+arRub*arBlack+arBolt*arNut+arIron*arDark;
arCol*=1.-.35*arGrime*(arSteel+arBolt)*(1.-arWorn);
arCol*=1.-.35*arDent;
float arMetal=arSteel*(1.-arPaint)*mix(.55,1.,arWorn)+arBrass*.96+arBolt*.95+arIron*.7;
float arRough=arSteel*mix(mix(.55-.12*sB,.33,arWorn),.44+.2*sC,arPaint)+arBrass*mix(.36+.24*arGrime,.2,arWorn)+arHide*(.82-.12*sA)+arRub*(.42-.08*sA)+arBolt*.36+arIron*.5;
diffuseColor.rgb=arCol;
float sCloth=0.,sRub=arRub,sHide=arHide,sBrass=arMetal;`

const PLATE_NORMAL = `
#include <normal_fragment_maps>
float sH=arSteel*(arPaint*.00022+.0011*sA+.0003*sB-arCut*.00018-arDent*.0021)
  +arBrass*(.00012*sC-arCut*.0001)+arHide*(.0005*sC+.0004*sD*sFine)+arIron*.0004*sC+arRub*.0001*sB;
normal=sBump(-vViewPosition,normal,sH*sNear);
float sUp=inverseTransformDirection(normal,viewMatrix).y;
float sRun=sNoise(vec3(sP.x*120.,sP.y*7.,sP.z*120.));
float sWet=clamp(smoothstep(.1,.8,sUp)*(.35+.6*sA)+.5*smoothstep(.64,.76,sRun)*smoothstep(-.6,0.,sUp),0.,1.)*(1.-.5*arHide);
diffuseColor.rgb*=mix(1.,.74,sWet*(1.-arMetal));
roughnessFactor=mix(roughnessFactor,.2,sWet*.7);
if(sPx<.0011){
  vec3 b=sBead(arF*140.);
  float k=b.z*(1.-smoothstep(.0005,.0011,sPx))*smoothstep(-.55,.1,sUp)*(1.-.6*arHide);
  vec3 t=normalize(cross(normal,vec3(0.,1.,.01)));
  normal=normalize(normal+k*.9*(t*b.x+cross(normal,t)*b.y));
  roughnessFactor=mix(roughnessFactor,.07,k);
}`

export function plateMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, side: DoubleSide })
  m.name = 'tanks'
  hook(m, {
    key: 'warden-plate',
    vertHead: PLATE_HEAD,
    vert: 'sP=position;sN=normal;arTag=aTag;',
    fragHead: `varying vec3 sP,sN;varying vec4 arTag;\n${NOISE}`,
    swap: [
      ['#include <map_fragment>', PLATE],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=arRough;'],
      ['#include <metalnessmap_fragment>', 'float metalnessFactor=arMetal;'],
      ['#include <normal_fragment_maps>', PLATE_NORMAL],
      ['#include <lights_fragment_end>', GRAZE('(vec3(.2,.205,.215)*(1.-.8*arHide)+sWet*.08)')],
    ],
  })
  return m
}

const GLASS_HEAD = `
varying vec3 sP,sN,lE;
varying vec4 lTag;
uniform float uTime;
${NOISE}
${AMBER}`

const TANK_HEAD = `
${GLASS_HEAD}
varying vec3 arUp;
const float TR=${num(TANK.radius)};
vec3 tankGlow(float level){
  vec3 c=vec3(${num(TANK.x)}*sign(sP.x),0.,${num(TANK.z)});
  vec3 d=refract(normalize(sP-lE),normalize(sN),.75);
  vec3 p=sP-c;
  float a=max(dot(d.xz,d.xz),1e-4),b=dot(p.xz,d.xz),k=dot(p.xz,p.xz)-TR*TR*.96;
  float far=min((-b+sqrt(max(b*b-a*k,0.)))/a,.4);
  vec3 up=normalize(arUp);
  float slosh=.004*sin(uTime*2.1+p.x*40.)+.003*sin(uTime*3.3+p.z*50.);
  vec3 rest=vec3(0.,${num(TANK.level)},0.);
  float heat=0.,wet=0.,see=1.;
  for(int i=0;i<12;i++){
    float t=(float(i)+.5)/12.*far;
    vec3 q=p+d*t;
    float under=(1.-smoothstep(-.003,.003,dot(q-rest,up)+slosh));
    float r=length(q.xz);
    float glow=.0011/(r*r+.0009);
    float murk=.65+.7*sNoise(vec3(q.x*38.,q.y*26.-uTime*.35,q.z*38.));
    heat+=see*glow*mix(.22,1.,under)*murk;
    see*=exp(-far/12.*mix(1.5,9.,under));
    wet+=under/12.;
  }
  heat*=.16*far/TR;
  float near=clamp(-b/a,0.,far);
  vec3 m=p+d*near;
  float axis=length(m.xz);
  float wire=.0042+.0016*sin(m.y*420.+atan(m.z,m.x)*2.);
  float rod=(1.-smoothstep(wire-.0006,wire+.0012,axis))*step(abs(m.y-1.62),.168);
  vec3 col=lAmber(level)*heat*.8+vec3(1.,.62,.26)*rod*2.6*mix(.5,1.,wet);
  for(int i=0;i<3;i++){
    float R=TR*(.9-.3*float(i));
    float kk=dot(p.xz,p.xz)-R*R,disc=b*b-a*kk;
    if(disc<0.)continue;
    float t=(-b-sqrt(disc))/a;
    vec3 q=p+d*max(t,0.);
    float lean=atan(q.z,q.x);
    vec2 cell=vec2(lean*R*(95.-16.*float(i)),q.y*(95.-16.*float(i)));
    float lane=floor(cell.x);
    cell.y-=uTime*(5.+7.*sHash(vec3(lane,float(i),3.)));
    cell.x+=.18*sin(cell.y*1.7+lane);
    vec3 h=vec3(floor(cell),float(i)+sign(sP.x)*5.);
    float pick=sHash(h);
    vec2 f=fract(cell)-.5-(vec2(sHash(h+7.),sHash(h+13.))-.5)*.5;
    float size=mix(.08,.27,sHash(h+21.));
    float e=length(f)/size;
    float under=step(dot(q-rest,up)+slosh,-.004);
    float ring=smoothstep(.55,.95,e)*(1.-smoothstep(.95,1.08,e))+.9*(1.-smoothstep(.1,.45,length(f/size-vec2(-.3,.35))));
    col+=lAmber(level)*ring*step(.62,pick)*under*(1.15-.3*float(i));
  }
  float line=dot(p-rest,up)+slosh;
  col+=lAmber(level)*.9*(1.-smoothstep(0.,.0035,abs(line)));
  col*=mix(.7,1.,smoothstep(.0,.06,min(sP.y-${num(TANK.low)},${num(TANK.high)}-sP.y)));
  return col*level;
}`

export function tankMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, emissive: 0xffffff })
  m.name = 'coolant'
  hook(m, {
    key: 'warden-tank',
    vertHead: `${TRACED_HEAD}\nvarying vec3 arUp;`,
    vert: `${TRACED}\narUp=(inverse(modelMatrix*skinMatrix)*vec4(0.,1.,0.,0.)).xyz;`,
    fragHead: TANK_HEAD,
    swap: [
      ['#include <map_fragment>', 'diffuseColor.rgb=vec3(.005,.003,.0015);'],
      [
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance=tankGlow(emissive.r);\n#include <emissivemap_fragment>',
      ],
      ['#include <lights_fragment_end>', GRAZE('vec3(.015)')],
    ],
    time: clockwork,
  })
  return m
}

const VISOR_HEAD = `
${GLASS_HEAD}
vec3 visorGlow(float level){
  vec3 c=vec3(${num(BELL.x)},${num(BELL.y)},${num(BELL.z)});
  vec3 d=refract(normalize(sP-lE),normalize(sN),.78),p=sP-c;
  float R=.118;
  float a=max(dot(d.xz,d.xz),1e-4),b=dot(p.xz,d.xz),k=dot(p.xz,p.xz)-R*R,disc=b*b-a*k;
  float t=disc>0.?(-b-sqrt(disc))/a:-b/a;
  vec3 q=p+d*clamp(t,0.,.2);
  float lean=atan(q.x,q.z);
  float high=q.y/.0155,aside=(abs(lean)-.33)/.17;
  float band=exp(-high*high);
  float eyes=exp(-aside*aside);
  float coil=(1.-smoothstep(.0006,.0026,abs(q.y-.0022*sin(lean*130.))))*(1.-smoothstep(.13,.17,abs(abs(lean)-.33)));
  float smoke=.7+.6*sNoise(vec3(lean*9.,q.y*60.,uTime*.4));
  return lAmber(level)*level*(band*(.8+3.6*eyes)*smoke+coil*7.)*mix(1.,2.4,smoothstep(3.,14.,length(sP-lE)));
}`

export function visorMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, emissive: 0xffffff })
  m.name = 'lens'
  hook(m, {
    key: 'warden-visor',
    vertHead: TRACED_HEAD,
    vert: TRACED,
    fragHead: VISOR_HEAD,
    swap: [
      ['#include <map_fragment>', 'diffuseColor.rgb=vec3(.012,.008,.005);'],
      [
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance=visorGlow(emissive.r);\n#include <emissivemap_fragment>',
      ],
      ['#include <lights_fragment_end>', GRAZE('vec3(.05)')],
    ],
    time: clockwork,
  })
  return m
}
