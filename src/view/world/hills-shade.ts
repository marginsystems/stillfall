import { DoubleSide, Mesh, MeshBasicMaterial } from 'three'
import type { IUniform } from 'three'
import { fieldGeometry } from './hills-field.ts'
import type { Field } from './hills-field.ts'
import { patch } from './shade.ts'
import { FAR_LIGHT } from './surfaces.ts'

const HILL_LIGHT = `${FAR_LIGHT}
vec3 hAir(vec3 p,vec3 c){
  vec3 v=p-cameraPosition;float l=length(v);
  float toward=pow(max(dot(v/l,wToSun),0.),4.);
  vec3 warm=1.+toward*vec3(1.,.7,.35);
  float deep=smoothstep(500.,2300.,l);
  float pool=exp(-max(p.y-10.,0.)/70.)*smoothstep(350.,1100.,l);
  vec3 air=wHaze*vec3(.6,.63,.68)*warm;
  c=mix(c,air,min(deep*.24+pool*.12,.32));
  if(wInMirror>.5){
    float k=min(1.-exp(-max(l-80.,0.)*.0009),.7);
    c=mix(c,wHaze*.65*warm,k);
  }
  return c;
}
vec3 hLit(vec3 p,vec3 n,vec3 alb,float vis,float ao){
  float nl=dot(n,wToSun);
  float sun=max(nl,0.)*vis;
  vec3 sky=mix(wGroundLight*1.2,wSky*vec3(.92,.98,1.1),n.y*.5+.5);
  vec3 back=wSunLight/3.14159*vec3(.9,.7,.55)*max(dot(n,normalize(vec3(-wToSun.x,.25,-wToSun.z))),0.)*.07;
  vec3 c=alb*(sky*.8*ao+back*ao+wSunLight*sun*1.15/3.14159);
  vec3 toCore=vec3(wCore.x,clamp(p.y,60.,500.),wCore.z)-p;
  float d=length(toCore);
  c+=alb*vec3(.45,.9,1.)*max(dot(n,toCore/d)*.8+.2,0.)*2.2/(1.+d*d/30000.);
  return c;
}`

const GROUND = `
vec3 N=normalize(vN);
float dist=length(wPos-cameraPosition);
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
  vec3 rk=rock*mix(vec3(1.),(texture2D(g_rock_c,p2.zy).rgb*w.x+texture2D(g_rock_c,p2.xz).rgb*w.y+texture2D(g_rock_c,p2.xy).rgb*w.z)*5.,.5*(1.-smoothstep(100.,500.,dist)));
  float st=wNoise(vec2(wPos.y*.25+wNoise(wPos.xz*.01)*4.,wPos.x*.004));
  rk*=mix(vec3(.72,.66,.64),vec3(1.25,1.15,1.05),st);
  vec3 so=mix(texture2D(g_dirt_c,wPos.xz/2.6).rgb*.8,soil,smoothstep(20.,120.,dist))*mix(.75,1.2,broad);
  float sp=smoothstep(.82,.62,N.y+(breakup-.5)*.3);
  vec3 bt=normalize(N+vec3(bump.x*w.z,bump.y*(w.x+w.z),bump.x*w.x)*sp*.9);
  nearC=wFar(wPos,bt,mix(so*.75,rk,sp));
}
vec3 farC=nearC;
if(away>0.){
  float vis=vShade.x,ao=vShade.y,green=vShade.z,terr=vShade.w;
  float scale=mix(1.,2.2,smoothstep(600.,1800.,dist));
  vec3 q=wPos/150.;
  vec3 macro=texture2D(g_rock_c,q.zy).rgb*w.x+texture2D(g_rock_c,q.xz).rgb*w.y+texture2D(g_rock_c,q.xy).rgb*w.z;
  float tone=wLum(macro)/.19;
  vec2 side=vec2(wPos.x*.83+wPos.z*.56+wPos.z*wPos.x*.0004,wPos.y);
  vec2 gullyUv=vec2(side.x/70.,side.y/260.);
  vec2 gully=texture2D(g_rock_d,gullyUv).rg*2.-1.;
  vec2 grainN=texture2D(g_steppe_d,wPos.xz/180.).rg*2.-1.;
  float rills=wNoise(vec2(side.x*.09,side.y*.018))*.6+wNoise(vec2(side.x*.23+7.,side.y*.04))*.4;

  float sy=wPos.y+wPos.x*.05-wPos.z*.035+broad*30.+breakup*3.;
  float bed=wNoise(vec2(sy*.09,1.7));
  float lamina=wNoise(vec2(sy*.45,5.3));
  float ledge=smoothstep(.35,.65,fract(sy/11.+bed));
  vec3 bedC=mix(vec3(.78,.6,.55),vec3(1.3,1.18,1.02),smoothstep(.25,.75,bed));
  bedC=mix(bedC,vec3(1.05,1.08,1.15),smoothstep(.62,.8,wNoise(vec2(sy*.05,9.1)))*.7);
  vec3 rk=mix(rock,macro,.45)*bedC*(.82+.36*lamina)*(.9+.16*ledge);
  rk=mix(vec3(wLum(rk)),rk,.9)*(.75+.5*rills);

  vec3 so=soil*mix(.72,1.22,broad)*(.8+.2*tone);
  float tuft=wNoise(wPos.xz*.35)*.5+wNoise(wPos.xz*.11+3.)*.5;
  vec3 grass=vec3(.155,.122,.068)*(.7+.6*tuft)*(.75+.25*wLum(soil)/.15);
  vec3 scrub=vec3(.075,.068,.042)*(.7+.6*tuft);
  float cover=smoothstep(.3,.7,green+(breakup-.5)*.7);
  float bushes=smoothstep(.55,.75,green*.7+wFbm(wPos.xz*.03+11.)*.6+(tuft-.5)*.3);
  vec3 ground=mix(so*.82,grass,cover*.65);
  ground=mix(ground,scrub,bushes*.6);

  float steep=smoothstep(.92,.79,N.y+(breakup-.5)*.18+(rills-.5)*.1+(tone-1.)*.04);
  steep=max(steep,smoothstep(180.,320.,wPos.y+broad*80.)*.8);
  vec3 alb=mix(ground,rk,steep*(1.-terr));

  float riser=smoothstep(.95,.86,N.y+(tuft-.5)*.05);
  float plot=wHash(vec2(floor((wPos.y+2.)/8.),floor(side.x/30.+breakup)));
  vec3 crop=mix(vec3(.14,.115,.065),vec3(.2,.145,.09),plot);
  alb=mix(alb,mix(crop*(.75+.5*tuft),vec3(.27,.21,.16)*(.8+.4*tuft),riser*.7),terr*.7*smoothstep(.25,.5,breakup+terr*.3));

  vec3 tang=normalize(vec3(-N.z,0.,N.x)+1e-4);
  float relief=(.35+.65*steep)/scale;
  vec3 bent=normalize(N+vec3(bump.x*w.z,bump.y*(w.x+w.z),bump.x*w.x)*relief*.8+tang*(gully.x*.7+(rills-.5)*.9)*relief+vec3(grainN.x,0.,grainN.y)*.5*(1.-steep)+vec3(0.,(ledge-.5)*.35*steep,0.));
  float occ=clamp((ao-.45)/.5,0.,1.);
  occ=mix(.35,1.08,occ)*(.85+.3*rills*steep+.15*(1.-steep));
  farC=hAir(wPos,hLit(wPos,bent,alb,vis,occ));
}
outgoingLight=mix(nearC,farC,away);
#include <opaque_fragment>`

export function terrainMesh(shared: Record<string, IUniform>, maps: Record<string, IUniform>, f: Field): Mesh {
  const m = new MeshBasicMaterial()
  patch(m, shared, {
    key: 'hills-terrain',
    uniforms: maps,
    vhead: 'attribute vec4 aShade;varying vec4 vShade;varying vec3 vN;',
    vert: 'vShade=aShade;vN=normal;',
    fhead: `${HILL_LIGHT}\nuniform sampler2D g_rock_c,g_rock_d,g_steppe_c,g_steppe_d,g_dirt_c;varying vec4 vShade;varying vec3 vN;`,
    swap: [['#include <opaque_fragment>', GROUND]],
  })
  const mesh = new Mesh(fieldGeometry(f), m)
  mesh.frustumCulled = false
  mesh.name = 'terrain'
  return mesh
}

const BUILT = `
vec3 N=normalize(vN);
float vis=vAux.x,ao=vAux.y,kind=vAux.z;
if(!gl_FrontFacing&&kind<.5)N=-N;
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
}else if(kind<2.5){
  float f=wNoise(side*.9+wPos.y*.7);
  alb*=.65+.7*f;
  N=normalize(N+vec3(f-.5,wNoise(side*1.1+5.)-.3,wNoise(side*.8+9.)-.5)*.9);
}else{
  alb*=.85+.3*wFbm(wPos.xz*.25);
}
vec3 c=hLit(wPos,N,alb,vis,ao);
if(kind>1.5&&kind<2.5)c+=alb*wSunLight/3.14159*vis*.12;
if(kind>2.5)c=c*.8+alb*wSky*.3;
c+=vCol.rgb*vCol.a;
outgoingLight=hAir(wPos,c);
#include <opaque_fragment>`

export function builtMaterial(shared: Record<string, IUniform>, maps: Record<string, IUniform>): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ side: DoubleSide })
  patch(m, shared, {
    key: 'hills-built',
    uniforms: { g_rock_c: maps.g_rock_c },
    vhead: 'attribute vec4 aCol;attribute vec3 aAux;varying vec4 vCol;varying vec3 vAux;varying vec3 vN;',
    vert: 'vCol=aCol;vAux=aAux;vN=normal;',
    fhead: `${HILL_LIGHT}\nuniform sampler2D g_rock_c;varying vec4 vCol;varying vec3 vAux;varying vec3 vN;`,
    swap: [['#include <opaque_fragment>', BUILT]],
  })
  return m
}
