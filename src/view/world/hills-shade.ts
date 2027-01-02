import { DoubleSide, Mesh, MeshBasicMaterial } from 'three'
import type { IUniform } from 'three'
import { fieldGeometry } from './hills-field.ts'
import type { Field } from './hills-field.ts'
import { SCOPE } from '../render/tune.ts'
import { patch } from './shade.ts'
import { SKY_LOOKUP } from './storm-sky.ts'
import { FAR_LIGHT } from './surfaces.ts'

const HILL_LIGHT = `${FAR_LIGHT}
uniform sampler2D wSkyPhoto;uniform vec3 wSkySpan;
#define span wSkySpan
${SKY_LOOKUP}
vec3 hAir(vec3 p,vec3 c){
  vec3 v=p-cameraPosition;float l=length(v);
  float deep=smoothstep(500.,2300.,l);
  float pool=exp(-max(p.y-10.,0.)/70.)*smoothstep(350.,1100.,l);
  vec3 air=min(skyBlur(wSkyPhoto,v+vec3(0.,l*.06,0.),6.)*.62,vec3(.4));
  c*=mix(vec3(1.),vec3(1.04,.86,.64),deep*pow(max(dot(v/l,wToSun),0.),3.));
  c=mix(c,air,min(deep*.07+pool*.03,.09));
  if(wInMirror>.5){
    float k=min(1.-exp(-max(l-80.,0.)*.0009),.7);
    c=mix(c,air,k);
  }
  return c;
}
float hBeam(vec3 p){
  vec2 q=(p.xz-vec2(250.,-589.))/vec2(210.,170.);
  float cloud=wNoise(p.xz*.0031+vec2(3.7,8.2))*.65+wNoise(p.xz*.0083+5.)*.35;
  vec2 t=(p.xz-vec2(-350.,-220.))/130.;
  return clamp(smoothstep(.46,.66,cloud)+exp(-dot(q,q)*1.4)+exp(-dot(t,t)),.1,1.);
}
vec3 hLit(vec3 p,vec3 n,vec3 alb,float vis,float ao){
  float nl=dot(n,wToSun);
  float sun=max(nl,0.)*vis*hBeam(p);
  vec3 sky=mix(wGroundLight*.9,skyBlur(wSkyPhoto,n+vec3(0.,.5,0.),7.),n.y*.5+.5);
  vec3 back=wSunLight/3.14159*vec3(.9,.7,.55)*max(dot(n,normalize(vec3(-wToSun.x,.25,-wToSun.z))),0.)*.04;
  vec3 c=alb*(sky*.85*ao+back*ao+wSunLight*sun*1.15/3.14159);
  return c;
}`

const SINK = { near: 1.2, far: 4 }

const SCOPED = `vScope=smoothstep(${SCOPE.from.toFixed(1)},${SCOPE.full.toFixed(1)},projectionMatrix[1][1]);`

const RISE = `${SCOPED}
if(aShade.w>1.5)transformed.y-=(aShade.w>8.5?${SINK.far.toFixed(1)}:${SINK.near.toFixed(1)})*(1.-vScope);`

const CLOSE = `
float hCast(vec3 q){
  float u=q.x,v=q.y,l=q.z;
  float foot=exp(-(u*u+v*v)*.5);
  float wide=.8+.1*max(u,0.);
  float lie=smoothstep(-.8,.6,u)*exp(-v*v/(wide*wide))*exp(-max(u,0.)*2./l);
  float rim=smoothstep(2.4,1.3,abs(v)/(1.+max(u,0.)*.08))*smoothstep(-2.4,-1.2,u)*smoothstep(l,l*.55,u);
  return max(foot*.8,lie*.85)*rim;
}
vec3 hClose(vec3 N,vec3 bt,vec3 near,float broad){
  float px=min(length(dFdx(wPos)),length(dFdy(wPos)));
  float nigh=vScope*(1.-smoothstep(.05,.17,px));
  float thing=vShade.w;
  vec2 q=wPos.xz,r=vec2(q.x*.8-q.y*.6,q.x*.6+q.y*.8);
  float turn=smoothstep(.38,.62,wNoise(q*.37+9.)*.7+wNoise(q*1.3)*.3);
  vec3 stone=mix(texture2D(g_rock_c,q/2.7+wPos.y*.21).rgb,texture2D(g_rock_c,r/4.3+.41).rgb,turn);
  float g3=wLum(stone)/.19;
  if(thing>5.5){
    vec3 straw=mix(vec3(.15,.116,.066),vec3(.25,.19,.105),vShade.y)*vShade.x*mix(.5,1.1,vShade.z);
    vec3 c=wFar(wPos,bt,mix(near,straw,.75));
    float back=max(dot(normalize(wPos-cameraPosition),wToSun),0.);
    return c+straw*wSunLight*back*back*.07*vShade.z;
  }
  if(thing>3.5){
    vec3 face=normalize(cross(dFdx(wPos),dFdy(wPos)));
    if(dot(face,N)<0.)face=-face;
    vec3 chip=texture2D(g_rock_d,wPos.xz/.9+wPos.yy*vec2(.7,.4)).rgb*2.-1.;
    vec3 grey=mix(vec3(wLum(stone))*vec3(1.06,1.,.92),stone,.3);
    vec3 alb=mix(near,grey,.6)*.82*vShade.x*mix(.65,1.25,clamp(g3*.6,0.,1.))*mix(.45,1.,smoothstep(.0,.5,vShade.z));
    return wFar(wPos,normalize(mix(N,face,.3)+vec3(chip.x,0.,chip.y)*.35),alb);
  }
  float g1=wLum(texture2D(g_steppe_c,wPos.xz/6.1).rgb)/max(wLum(textureLod(g_steppe_c,vec2(.5),9.).rgb),.01);
  float g2=wLum(texture2D(g_dirt_c,wPos.zx/1.9).rgb)/max(wLum(textureLod(g_dirt_c,vec2(.5),log2(float(textureSize(g_dirt_c,0).x))-2.).rgb),.01);
  float gravel=smoothstep(.46,.66,wFbm(q*.17+4.)*.75+wFbm(q*.9+2.)*.25+(g3-1.)*.12);
  float grain=clamp(pow(g1,1.4)*pow(g2,1.2),.4,1.9);
  vec3 alb=near*mix(1.,grain,nigh);
  alb=mix(alb,stone*mix(.75,1.15,broad)*clamp(g3,.5,1.6),gravel*nigh*.4);
  vec2 n1=texture2D(g_steppe_d,q/6.1).rg*2.-1.;
  vec2 a=texture2D(g_rock_d,q/2.7).rg*2.-1.,b=texture2D(g_rock_d,r/4.3+.41).rg*2.-1.;
  vec2 n2=mix(a,vec2(b.x*.8+b.y*.6,b.y*.8-b.x*.6),turn);
  vec3 n=normalize(bt+vec3(n1.x*.27+n2.x*mix(.16,.42,gravel),0.,n1.y*.27+n2.y*mix(.16,.42,gravel))*nigh);
  vec3 c=wFar(wPos,n,alb);
  if(thing>1.5)c*=mix(1.,.3,hCast(vShade.xyz));
  return c;
}`

const GROUND = `
vec3 N=normalize(vN);
float dist=length(wPos-cameraPosition);
float seen=dist/mix(1.,4.5,vScope);
vec3 w=pow(abs(N),vec3(4.));w/=dot(w,vec3(1.));
vec3 p=wPos/38.;
vec3 rock=texture2D(g_rock_c,p.zy).rgb*w.x+texture2D(g_rock_c,p.xz).rgb*w.y+texture2D(g_rock_c,p.xy).rgb*w.z;
vec3 soil=mix(texture2D(g_steppe_c,wPos.xz/25.).rgb,texture2D(g_steppe_c,wPos.zx/97.).rgb,.5);
float broad=wFbm(wPos.xz*.01);
float breakup=wFbm(wPos.xz*.05);
vec2 bump=(texture2D(g_rock_d,p.zy).rg*w.x+texture2D(g_rock_d,p.xy).rg*w.z+texture2D(g_rock_d,p.xz).rg*w.y)*2.-1.;
float away=smoothstep(200.,330.,length(wPos.xz));
vec3 nearC=vec3(0.);
if(away<1.){
  vec3 p2=wPos/9.;
  vec3 rk=rock*mix(vec3(1.),(texture2D(g_rock_c,p2.zy).rgb*w.x+texture2D(g_rock_c,p2.xz).rgb*w.y+texture2D(g_rock_c,p2.xy).rgb*w.z)*5.,.5*(1.-smoothstep(100.,500.,seen)));
  float st=wNoise(vec2(wPos.y*.25+wNoise(wPos.xz*.01)*4.,wPos.x*.004));
  rk*=mix(vec3(.72,.66,.64),vec3(1.25,1.15,1.05),st);
  vec3 so=mix(texture2D(g_dirt_c,wPos.xz/2.6).rgb*.8,soil,smoothstep(20.,120.,seen))*mix(.75,1.2,broad);
  float sp=(1. - smoothstep(.62, .82, N.y+(breakup-.5)*.3));
  vec3 bt=normalize(N+vec3(bump.x*w.z,bump.y*(w.x+w.z),bump.x*w.x)*sp*.9);
  vec3 near=mix(so*.75,rk,sp);
  if(vScope>0.)nearC=hClose(N,bt,near,broad);
  else nearC=wFar(wPos,bt,near);
}
vec3 farC=nearC;
if(away>0.){
  float vis=vShade.x,ao=vShade.y,green=vShade.z,terr=vShade.w;
  float scale=mix(1.,2.2,smoothstep(600.,1800.,seen));
  vec3 q=wPos/150.;
  vec3 macro=texture2D(g_rock_c,q.zy).rgb*w.x+texture2D(g_rock_c,q.xz).rgb*w.y+texture2D(g_rock_c,q.xy).rgb*w.z;
  float tone=wLum(macro)/.19;
  vec2 side=vec2(wPos.x*.83+wPos.z*.56+wPos.z*wPos.x*.0004,wPos.y);
  vec2 gullyUv=vec2(side.x/70.,side.y/260.);
  vec2 gully=texture2D(g_rock_d,gullyUv).rg*2.-1.;
  vec2 grainN=texture2D(g_steppe_d,wPos.xz/180.).rg*2.-1.;
  float rills=wNoise(vec2(side.x*.09+wPos.y*.02,side.y*.034))*.6+wNoise(vec2(side.x*.23+7.,side.y*.10))*.4;
  float fine=mix(1.,wLum(texture2D(g_rock_c,side/13.).rgb)/.19,1.-smoothstep(600.,1300.,seen));

  float sy=wPos.y+wPos.x*.05-wPos.z*.035+broad*30.+breakup*3.;
  float bed=wNoise(vec2(sy*.09,1.7));
  float lamina=wNoise(vec2(sy*.45,5.3));
  float ledge=smoothstep(.35,.65,fract(sy/11.+bed));
  vec3 bedC=mix(vec3(.78,.6,.55),vec3(1.3,1.18,1.02),smoothstep(.25,.75,bed));
  bedC=mix(bedC,vec3(1.05,1.08,1.15),smoothstep(.62,.8,wNoise(vec2(sy*.05,9.1)))*.7);
  vec3 rk=mix(rock,macro,.45)*bedC*(.82+.36*lamina)*(.9+.16*ledge);
  rk=mix(vec3(wLum(rk)),rk,.9)*(.84+.32*rills)*mix(1.,fine,.75);

  vec3 so=soil*mix(.72,1.22,broad)*(.8+.2*tone);
  float tuft=wNoise(wPos.xz*.35)*.5+wNoise(wPos.xz*.11+3.)*.5;
  vec3 grass=vec3(.155,.122,.068)*(.7+.6*tuft)*(.75+.25*wLum(soil)/.15);
  vec3 scrub=vec3(.075,.068,.042)*(.7+.6*tuft);
  float cover=smoothstep(.3,.7,green+(breakup-.5)*.7);
  float bushes=smoothstep(.55,.75,green*.7+wFbm(wPos.xz*.03+11.)*.6+(tuft-.5)*.3);
  vec3 ground=mix(so*.6,grass*.8,cover*.65);
  ground=mix(ground,scrub,bushes*.6);
  float clump=wNoise(wPos.xz*.21+3.)*.62+wNoise(wPos.xz*.47+17.)*.38;
  float sown=wFbm(wPos.xz*.013+21.);
  float shrubs=smoothstep(.60,.70,clump+(sown-.5)*.34);
  ground=mix(ground,scrub*.5,shrubs*.9);
  float wash=abs(wNoise(vec2(side.x*.021+broad*1.3,side.y*.011+2.))*2.-1.);
  float cut=abs(wNoise(vec2(side.x*.055+breakup*1.1,side.y*.026+6.))*2.-1.);
  float remote=smoothstep(900.,1500.,dist);
  float thicket=smoothstep(.46,.60,wFbm(wPos.xz*.011+13.)+(tone-1.)*.10);
  ground=mix(ground,scrub*.55,thicket*remote*.8);
  ground*=mix(mix(.62,.42,remote),mix(1.08,1.3,remote),smoothstep(.02,.34,wash))*mix(.78,1.04,smoothstep(.0,.3,cut));

  float steep=(1. - smoothstep(.79, .92, N.y+(breakup-.5)*.18+(rills-.5)*.1+(tone-1.)*.04));
  steep=max(steep,smoothstep(180.,320.,wPos.y+broad*80.)*.8);
  vec3 alb=mix(ground,rk,steep*(1.-terr*.35));

  float scree=smoothstep(.50,.72,wFbm(vec2(side.x*.045,side.y*.026)+3.)+steep*.12-.06);
  alb=mix(alb,mix(vec3(wLum(macro)),macro,.6)*(.95+.5*tuft),scree*.55);

  if(vScope>0.){
    float coarse=wLum(mix(texture2D(g_steppe_c,wPos.xz/29.).rgb/max(wLum(textureLod(g_steppe_c,vec2(.5),9.).rgb),.01),texture2D(g_rock_c,side/27.).rgb/.19,steep));
    float stones=wLum(texture2D(g_rock_c,wPos.xz/17.+.3).rgb)/.19;
    alb*=mix(1.,clamp(1.18*pow(coarse,1.8)*pow(stones,1.2),.36,2.4),vScope);
  }
  vec3 tang=normalize(vec3(-N.z,0.,N.x)+1e-4);
  float relief=(.35+.65*steep)/scale;
  vec3 bent=normalize(N+vec3(bump.x*w.z,bump.y*(w.x+w.z),bump.x*w.x)*relief*.8+tang*(gully.x*.8+(rills-.5)*.45+(fine-1.)*.35)*relief+vec3(grainN.x,0.,grainN.y)*.5*(1.-steep)+vec3(0.,(ledge-.5)*.35*steep,0.));
  float occ=clamp((ao-.45)/.5,0.,1.);
  occ=mix(.35,1.08,occ)*(.85+.3*rills*steep+.15*(1.-steep));
  if(vShade.w>8.5){
    bent=normalize(N+(vec3(wNoise(wPos.xz*1.9),wNoise(wPos.zy*1.7+3.),wNoise(wPos.xy*1.8+7.))-.5)*1.6);
    alb=vec3(.062,.056,.036)*vShade.x;vis=1.;occ=mix(.3,1.,vShade.z);
  }
  farC=hAir(wPos,hLit(wPos,bent,alb,vis,occ));
}
outgoingLight=mix(nearC,farC,away);
#include <opaque_fragment>`

export function terrainMaterial(
  shared: Record<string, IUniform>,
  maps: Record<string, IUniform>,
  over = false,
): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ polygonOffset: over, polygonOffsetFactor: -2, polygonOffsetUnits: -6 })
  patch(m, shared, {
    key: 'hills-terrain',
    uniforms: maps,
    vhead: 'attribute vec4 aShade;varying vec4 vShade;varying vec3 vN;flat varying float vScope;',
    move: RISE,
    vert: 'vShade=aShade;vN=normal;',
    fhead: `${HILL_LIGHT}\nuniform sampler2D g_rock_c,g_rock_d,g_steppe_c,g_steppe_d,g_dirt_c;varying vec4 vShade;varying vec3 vN;flat varying float vScope;${CLOSE}`,
    swap: [['#include <opaque_fragment>', GROUND]],
  })
  return m
}

export function terrainMesh(shared: Record<string, IUniform>, maps: Record<string, IUniform>, f: Field): Mesh {
  const mesh = new Mesh(fieldGeometry(f), terrainMaterial(shared, maps))
  mesh.frustumCulled = false
  mesh.name = 'terrain'
  mesh.userData.sink = Math.max(SINK.far, SINK.near)
  return mesh
}

const SHELL = `
vec3 hShell(vec3 alb,float ao){
  float up=clamp((ao-.55)/.45,0.,1.);
  float around=atan(abs(dot(vN.xz,vec2(.79,.62))),dot(vN.xz,vec2(-.62,.79)))*32.;
  float sharp=1.-smoothstep(.25,.9,fwidth(wPos.y));
  float ring=wPos.y/2.4,row=floor(ring);
  float seam=smoothstep(.40,.48,abs(fract(ring)-.5))*sharp;
  float panel=wHash(vec2(row,floor(around/7.+wHash(vec2(row,3.))*.5)));
  float band=wHash(vec2(row*.37,11.));
  float broad=wFbm(vec2(around*.035,wPos.y*.03)+4.);
  float run=wFbm(vec2(around*.22,wPos.y*.012));
  float thin=wNoise(vec2(around*.9,wPos.y*.02+7.));
  float wet=smoothstep(.40,.72,run*.72+thin*.28+up*up*.16);
  alb*=mix(.72,1.2,broad)*(.93+.14*mix(.5,panel,sharp))*(.95+.1*band)*(1.-.22*seam);
  alb*=mix(1.,.42,wet*smoothstep(.1,.95,up));
  alb*=mix(vec3(.62,.60,.54),vec3(1.),smoothstep(0.,.32,up+(run-.5)*.3));
  return alb*mix(1.,.5,smoothstep(.985,.995,up));
}`

const BUILT = `
vec3 N=normalize(vN);
float vis=vAux.x,ao=vAux.y,kind=vAux.z;
if(!gl_FrontFacing&&(kind<.5||kind>3.5))N=-N;
vec3 alb=vCol.rgb;
vec2 side=abs(N.y)>.7?wPos.xz:vec2(wPos.x+wPos.z,wPos.y);
if(kind<.5){
  alb*=.86+.28*wFbm(side*.18);
  alb*=.92+.12*wNoise(vec2(side.x*1.3,side.y*.1));
}else if(kind<1.5){
  vec3 w=pow(abs(N),vec3(4.));w/=dot(w,vec3(1.));
  vec3 p=wPos/24.;
  vec3 rk=texture2D(g_rock_c,p.zy).rgb*w.x+texture2D(g_rock_c,p.xz).rgb*w.y+texture2D(g_rock_c,p.xy).rgb*w.z;
  float bed=wNoise(vec2((wPos.y+wPos.x*.05)*.3,1.7));
  alb=rk*alb*mix(vec3(.8,.66,.6),vec3(1.25,1.15,1.02),bed);
}else if(kind>3.5){
  alb=hShell(alb,ao);
}else if(kind<2.5){
  float f=wNoise(side*.9+wPos.y*.7);
  alb*=.65+.7*f;
  if(vScope>0.){
    float l1=wNoise(wPos.xz*2.1+wPos.y*1.7),l2=wNoise(wPos.zy*4.7+wPos.x*2.9),l3=wNoise(wPos.xy*6.1+wPos.z*3.3);
    float rim=abs(dot(normalize(vN),normalize(cameraPosition-wPos)));
    if(l1*.35+l2*.35+l3*.3>.2+rim*.85+(1.-vScope))discard;
    alb*=mix(1.,.35+.5*l1+.45*l2+.45*l3,vScope);
    N=normalize(N+(vec3(l1,l2,l3)-.45)*1.5*vScope);
  }
  N=normalize(N+vec3(f-.5,wNoise(side*1.1+5.)-.3,wNoise(side*.8+9.)-.5)*.9);
}else{
  float broad=wFbm(wPos.xz*.01);
  vec3 soil=mix(texture2D(g_steppe_c,wPos.xz/25.).rgb,texture2D(g_steppe_c,wPos.zx/97.).rgb,.5);
  float tread=wFbm(wPos.xz*.25);
  alb=soil*mix(.66,1.02,broad)*(.82+.3*tread)*mix(vec3(1.),alb/max(wLum(alb),1e-3),.25);
}
vec3 c=hLit(wPos,N,alb,vis,ao);
if(kind>1.5&&kind<2.5)c+=alb*wSunLight/3.14159*vis*.12;
c+=vCol.rgb*vCol.a;
outgoingLight=hAir(wPos,c);
#include <opaque_fragment>`

export function builtMaterial(shared: Record<string, IUniform>, maps: Record<string, IUniform>): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ side: DoubleSide })
  patch(m, shared, {
    key: 'hills-built',
    uniforms: { g_rock_c: maps.g_rock_c, g_steppe_c: maps.g_steppe_c },
    vhead:
      'attribute vec4 aCol;attribute vec3 aAux;varying vec4 vCol;varying vec3 vAux;varying vec3 vN;flat varying float vScope;',
    vert: `vCol=aCol;vAux=aAux;vN=normal;${SCOPED}`,
    fhead: `${HILL_LIGHT}\nuniform sampler2D g_rock_c,g_steppe_c;varying vec4 vCol;varying vec3 vAux;varying vec3 vN;flat varying float vScope;${SHELL}`,
    swap: [['#include <opaque_fragment>', BUILT]],
  })
  return m
}
