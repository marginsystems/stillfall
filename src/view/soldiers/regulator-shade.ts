import { MeshStandardMaterial } from 'three'
import type { IUniform, Texture, WebGLProgramParametersWithUniforms } from 'three'
import { CRUMBLE } from './crumble.ts'
import { DIAL, PART, PORT, PORT_WAY } from './regulator.ts'

export const CRUMBLES = 64

const f = (v: number): string => (Number.isInteger(v) ? `${v}.` : `${v}`)

const VERT_HEAD = `
attribute vec4 aTag,aTail,aWay,aLive;
uniform vec3 uPort,uPortWay;
varying vec3 rP,rN,rE;
varying vec4 rTag,rLive;
varying vec3 rMore;
varying mat3 rM;
vec3 rPos,rNor;
void rBend(vec3 p,vec3 n){
  float t=p.z,u=1.-t;
  vec3 a=uPort,d=aTail.xyz;
  float l=distance(a,d)*.42;
  vec3 b=a+uPortWay*l,c=d+aWay.xyz*l;
  vec3 q=u*u*u*a+3.*u*u*t*b+3.*u*t*t*c+t*t*t*d;
  vec3 v=normalize(3.*u*u*(b-a)+6.*u*t*(c-b)+3.*t*t*(d-c));
  vec3 s=normalize(cross(v,vec3(0.,.12,1.)));
  vec3 o=cross(s,v);
  rPos=q+s*p.x+o*p.y;
  rNor=normalize(s*n.x+o*n.y+v*n.z);
}`

const VERT_NORMAL = `
rPos=position;rNor=normal;
if(abs(aTag.x-${f(PART.hose)})<.5||abs(aTag.x-${f(PART.ferrule)})<.5)rBend(position,normal);
if(abs(aTag.x-${f(PART.glass)})<.5&&aWay.w>.5){rPos.z=${f(DIAL.lip)};rNor=vec3(0.,0.,1.);}
vec3 objectNormal=rNor;
#ifdef USE_TANGENT
vec3 objectTangent=vec3(tangent.xyz);
#endif`

const VERT_PLACE = `
vec3 transformed=rPos;
rP=rPos;rN=rNor;rTag=aTag;rLive=aLive;rMore=vec3(fract(aTail.w),aWay.w,floor(aTail.w)/${f(CRUMBLES)});
mat4 rWorld=modelMatrix;
mat3 rTurn=normalMatrix;
#ifdef USE_INSTANCING
rWorld=modelMatrix*instanceMatrix;
rTurn=normalMatrix*mat3(instanceMatrix);
#endif
rE=(inverse(rWorld)*vec4(cameraPosition,1.)).xyz;
rM=rTurn;`

const FRAG_HEAD = `
varying vec3 rP,rN,rE;
varying vec4 rTag,rLive;
varying vec3 rMore;
varying mat3 rM;
${CRUMBLE}
uniform sampler2D uDial;
const float R=${f(DIAL.radius)},FLOOR=${f(DIAL.floor)},HAND=${f(DIAL.hand)},LIP=${f(DIAL.lip)},RIM=${f(DIAL.rim)};
float rHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float rNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(rHash(i),rHash(i+vec2(1,0)),f.x),mix(rHash(i+vec2(0,1)),rHash(i+vec2(1,1)),f.x),f.y);}
vec3 rAmber(float l){return mix(vec3(.55,.035,.004),vec3(1.,.47,.13),smoothstep(0.,.75,l));}
float rHand(vec2 p,float ang,float len,float w,float ring,float bent){
  vec2 u=vec2(sin(ang),cos(ang));
  float y=dot(p,u),x=p.x*u.y-p.y*u.x;
  x+=bent*max(y,0.)*max(y,0.);
  float t=clamp(y/len,-.17,1.);
  float d=length(vec2(x,y-t*len))-mix(w,w*.3,max(t,0.));
  return ring>0.?min(d,abs(length(vec2(x,y-len*ring))-w*2.)-w*.6):d;
}
struct Clock{vec3 tint;vec3 glow;vec3 n;float rough;float metal;};
vec3 rGrain(vec3 n,vec2 p,float k){
  float e=.6;
  vec2 g=vec2(rNoise(p+vec2(e,0.))-rNoise(p-vec2(e,0.)),rNoise(p+vec2(0.,e))-rNoise(p-vec2(0.,e)));
  return normalize(n+vec3(g*k,0.));
}
Clock rBrass(vec3 p,vec3 n,float edge,float near,float seed,float burnt){
  float a=rNoise(p.xy*520.+p.z*330.+seed*17.),b=rNoise(p.xy*120.+p.z*210.+seed*5.),c=rNoise(p.xy*46.-p.z*90.+seed*3.);
  float grime=smoothstep(.34,.72,c*.7+b*.3);
  float worn=smoothstep(.55,1.05,edge*.8+b*.4+a*.12*near);
  float scratch=near*smoothstep(.84,.97,rNoise(vec2(p.x*260.+p.y*1900.,p.y*120.-p.x*700.)+seed*9.));
  Clock k;
  k.tint=mix(mix(vec3(.36,.215,.075),vec3(.13,.078,.032),grime),vec3(.8,.58,.29),max(worn*.8,scratch*.45));
  k.rough=mix(.38+.24*grime,.2,worn);
  k.metal=mix(1.,.82,grime);
  k.glow=vec3(0.);
  k.n=rGrain(n,p.xy*900.+p.z*700.,.07*near);
  float soot=burnt*smoothstep(.25,.7,b*.6+c*.6)*smoothstep(.012,.024,p.z);
  k.tint*=1.-.85*soot;k.rough=mix(k.rough,.75,soot);k.metal*=1.-.6*soot;
  return k;
}
vec3 rCells(vec2 p){
  vec2 i=floor(p),f=fract(p);
  float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(x,y),c=i+g;
    vec2 o=g+vec2(rHash(c),rHash(c+17.3))-f;
    float d=dot(o,o);
    if(d<a){b=a;a=d;id=rHash(c+5.1);}else if(d<b)b=d;
  }
  return vec3(sqrt(a),sqrt(b),id);
}
Clock rFace(vec3 P,vec3 V,vec3 n,vec3 gx,vec3 gy,float px,float seed){
  Clock k;
  float broken=step(.5,rMore.y),level=rLive.w;
  vec3 d=broken>.5?V:refract(V,n,.86);
  d.z=min(d.z,-.02);
  vec2 q=(P+d*(FLOOR-P.z)/d.z).xy/R;
  vec2 h=(P+d*(HAND-P.z)/d.z).xy/R;
  float rho=length(q),aa=px/R*.75;
  k.metal=0.;k.rough=.045;k.n=n;k.glow=vec3(0.);
  float edgeShade=(1.-smoothstep(.78,1.02,rho));
  if(rho>1.||length(P.xy)>R){
    vec2 o=P.xy;
    float A=dot(d.xy,d.xy),B=dot(o,d.xy),C=dot(o,o)-R*R;
    float t=(-B+sqrt(max(B*B-A*C,0.)))/max(A,1e-7);
    float up=C>0.?1.:clamp((P.z+d.z*t-FLOOR)/(LIP-FLOOR),0.,1.);
    k.tint=mix(vec3(.03,.018,.007),vec3(.3,.19,.075),up);
    k.glow=rAmber(level)*level*(1.-up)*.22;
    return k;
  }
  vec3 face=textureGrad(uDial,q*.5+.5,gx.xy/R*.5,gy.xy/R*.5).rgb;
  float bent=broken*(.5+.5*rHash(vec2(seed,4.)));
  float m=rHand(h,rLive.x,.8,.03,.62,bent*.4),hr=rHand(h,rLive.y,.5,.045,.68,-bent*.2);
  vec2 sub=vec2(0.,-.47);
  float sc=rHand(h-sub,rLive.z,.21,.012,0.,0.);
  float hand=min(min(m,hr),sc);
  vec2 drop=vec2(.035,-.05);
  float fall=min(min(rHand(q-drop,rLive.x,.8,.03,.62,bent*.4),rHand(q-drop,rLive.y,.5,.045,.68,-bent*.2)),rHand(q-drop-sub,rLive.z,.21,.012,0.,0.));
  float shade=1.-.5*(1.-smoothstep(-.02,.05,fall));
  float cover=clamp(.5-hand/max(aa,1e-5),0.,1.);
  float through=dot(face,vec3(.3,.5,.2));
  vec2 b1=q-vec2(.5,-.38),b2=q-vec2(-.5,-.38);
  float bulb=.42+.85*exp(-dot(b1,b1)*3.2)+.85*exp(-dot(b2,b2)*3.2);
  face*=mix(.4,1.,edgeShade)*shade;
  if(broken>.5){
    vec2 c0=(vec2(rHash(vec2(seed,1.)),rHash(vec2(seed,2.)))-.5)*.7;
    vec2 w=(q-c0);
    float reach=length(w);
    vec3 v=rCells(vec2(atan(w.y,w.x)*1.9,log(reach+.06)*2.3)+seed*7.);
    float crack=(1.-smoothstep(.015,.07+aa,v.y-v.x));
    float chip=step(.52+reach*.55,v.z);
    vec3 under=vec3(.075,.04,.02)*(.5+rNoise(q*19.));
    face*=.72+.45*v.z;
    face=mix(face,under,max(chip,crack*.92));
    face*=mix(.22,1.,smoothstep(.05,.75,reach+.25*rNoise(q*6.)));
    k.rough=mix(.42,.8,max(chip,crack));
    k.n=normalize(vec3((vec2(rHash(vec2(v.z,1.)),rHash(vec2(v.z,2.)))-.5)*.34,1.));
  }
  vec2 u=h;
  float facet=dot(vec2(u.y,-u.x),vec2(sin(rLive.x),cos(rLive.x)))*0.+step(0.,u.x*cos(rLive.x)-u.y*sin(rLive.x));
  vec3 blued=mix(vec3(.012,.022,.07),vec3(.05,.09,.22),facet);
  float hub=length(h);
  k.tint=mix(face,blued,cover);
  k.tint=mix(k.tint,vec3(.5,.31,.1),(1.-smoothstep(.085-aa,.085+aa,hub)));
  k.tint=mix(k.tint,vec3(.33,.012,.02),(1.-smoothstep(.045-aa,.045+aa,hub)));
  float gain=mix(.62,2.1,smoothstep(.003,.022,px));
  k.glow=rAmber(level)*level*through*bulb*gain*(1.-.94*cover)*mix(.55,1.,edgeShade)*(1.-broken);
  if(broken>.5){
    float an=atan(P.y,P.x),r0=length(P.xy)/R;
    float jag=.93-.3*rNoise(vec2(an*2.3+seed*9.,seed))-.16*abs(fract(an*1.9+seed)-.5);
    float lip=r0-jag;
    if(lip>0.){
      float id=floor(an*1.9+seed);
      k.n=normalize(vec3(cos(an),sin(an),0.)*(.25+.5*rHash(vec2(id,seed)))+vec3(0.,0.,1.));
      k.rough=.04;
      k.tint*=.6;
      k.tint+=vec3(.35,.38,.4)*(1.-smoothstep(0.,.035+aa,lip));
    }
  }
  return k;
}
Clock rShade(){
  vec3 V=normalize(rP-rE),n=normalize(rN),gx=dFdx(rP),gy=dFdy(rP);
  float px=max(length(gx),length(gy)),near=(1.-smoothstep(.0004,.0014,px)),seed=rMore.x;
  int part=int(rTag.x+.5);
  float burnt=step(.5,rMore.y);
  if(part==${PART.glass})return rFace(rP,V,n,gx,gy,px,seed);
  Clock k=rBrass(rP,n,rTag.y,near,seed,burnt);
  if(part==${PART.knurl}){
    float teeth=rTag.w>.02?96.:26.;
    float a=rTag.z*teeth,s=sin(a);
    float crisp=(1.-smoothstep(.0007,.0022,px));
    vec3 turned=normalize(cross(vec3(n.x,n.y,n.z),vec3(0.,0.,1.))+1e-5);
    if(rTag.w<.02)turned=normalize(cross(n,vec3(0.,1.,0.))+1e-5);
    k.n=normalize(k.n+turned*cos(a)*.75*crisp);
    k.tint*=mix(1.,.5+.55*s,crisp*.75);
  }else if(part==${PART.strap}||part==${PART.pad}){
    float pad=part==${PART.pad}?1.:0.;
    vec2 p=pad>.5?rP.xy:vec2(rTag.z*.0135,rTag.w);
    float a=rNoise(p*900.+seed*9.),b=rNoise(p*190.+seed*5.),c=rNoise(p*42.+seed);
    k.tint=mix(vec3(.064,.026,.012),vec3(.185,.083,.036),b*.45+c*.55);
    k.tint=mix(k.tint,vec3(.30,.155,.075),rTag.y*.4*b);
    k.rough=.62-.2*c;k.metal=0.;
    k.n=rGrain(n,p*1100.,.3*near);
    float row=pad>.5?abs(length(rP.xy)-.0562):abs(abs(rTag.z)-.77)*.0135;
    float dash=pad>.5?fract(rTag.z*13.):fract(rTag.w*205.);
    float groove=(1.-smoothstep(.0006,.0018,row));
    k.tint*=1.-.45*groove;
    float thread=(1.-smoothstep(.0004,.0009+px,row))*step(.16,dash)*step(dash,.84);
    k.tint=mix(k.tint,vec3(.42,.33,.19),thread*.85);
    k.tint*=pad>.5?mix(.35,1.,smoothstep(.0475,.0535,length(rP.xy))):1.;
  }else if(part==${PART.hose}){
    float dust=rNoise(vec2(rTag.z*60.,rTag.w*1.6)+seed*4.);
    k.tint=mix(vec3(.016,.0155,.0155),vec3(.062,.055,.047),(1.-rTag.y)*.45+dust*.2);
    k.rough=mix(.38,.62,(1.-rTag.y)*.6+dust*.3);k.metal=0.;k.n=n;
  }else if(part==${PART.enamel}){
    float chip=smoothstep(.62,.7,rNoise(rP.xy*240.+rP.z*190.+seed)*.55+rTag.y*.4);
    k.tint=mix(vec3(.014,.013,.014),k.tint,chip);k.rough=mix(.2,k.rough,chip);k.metal=mix(0.,k.metal,chip);
  }else if(part==${PART.steel}){
    float slot=(1.-smoothstep(.0004,.0006+px,abs(sin(rTag.z)*rTag.w)))*step(rTag.w,.0031);
    k.tint=mix(vec3(.10,.13,.22),vec3(.55,.56,.6),rTag.y*.5*near)*(1.-.92*slot);k.rough=.3;k.metal=1.;
  }
  return k;
}`

const FRAG_TINT = `
if(rMore.z>0.&&ashAt(rP*4.)<rMore.z)discard;
Clock rK=rShade();
diffuseColor.rgb=rK.tint;`
const FRAG_NORMAL = `normal=normalize(rM*rK.n);`

export function regulatorMaterial(dial: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 1 })
  m.name = 'regulator'
  m.userData.body = true
  const uniforms: Record<string, IUniform> = {
    uDial: { value: dial },
    uPort: { value: PORT },
    uPortWay: { value: PORT_WAY },
  }
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <beginnormal_vertex>', VERT_NORMAL)
      .replace('#include <begin_vertex>', VERT_PLACE)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <map_fragment>', FRAG_TINT)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rK.rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=rK.metal;')
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=rK.glow;')
  }
  m.customProgramCacheKey = () => 'regulator'
  return m
}
