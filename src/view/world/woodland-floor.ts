import type { IUniform } from 'three'

export type WoodlandFloor = Record<string, IUniform>

export const FOREST_HEAD = `
uniform highp sampler2DArray woodColor,woodNormal,woodOrm;
uniform sampler2D woodCover;
void woodTile(vec2 p,float layer,float metres,out vec3 color,out vec3 data,out float height){
  vec2 uv=p/metres;
  mat2 rotate=mat2(.8,.6,-.6,.8);
  vec2 alt=rotate*uv*.87+.453;
  float k=smoothstep(.29,.71,wNoise(p*.17+layer*13.));
  vec3 a=vec3(uv,layer),b=vec3(alt,layer);
  vec3 orm=mix(texture(woodOrm,a).rgb,texture(woodOrm,b).rgb,k);
  vec2 n=texture(woodNormal,a).rg*2.-1.;
  vec2 m=(texture(woodNormal,b).rg*2.-1.)*vec2(1.,-1.);
  n=mix(n,(m*rotate)*vec2(1.,-1.),k);
  data=vec3(n*.5+.5,orm.g);
  color=mix(texture(woodColor,a).rgb,texture(woodColor,b).rgb,k)*mix(1.,orm.r,.7);
  height=orm.b;
}`

export const FOREST_COLOR = `
vec4 cover=texture2D(woodCover,gm);
vec3 grass,blade,litter,leaf;
float moss,humus;
woodTile(gp,0.,2.,grass,blade,moss);
woodTile(gp,1.,1.5,litter,leaf,humus);
vec2 pathUv=gp/gScale.y;
vec3 cd=texture2D(g_dirt_c,pathUv).rgb*vec3(.98,.92,.89);
vec3 dd=texture2D(g_dirt_d,pathUv).rgb;
float hc=clamp(wLum(cd)*.5/gMean.y,0.,1.);
vec2 yard=gp/gScale.z;
vec3 cp=texture2D(g_paving_c,yard).rgb;
vec3 dp=texture2D(g_paving_d,yard).rgb;
float pave=smoothstep(.32,.7,mask.g+(n2-.5)*.45);
float shed=smoothstep(.25,.8,cover.g+(n2-.5)*.7+(humus-moss)*.33);
float path=smoothstep(.18,.81,max(cover.r,mask.r)+(n2-.5)*.5+(hc-.5)*.26);
float dry=cover.a;
vec3 meadow=grass*mix(vec3(.99,1.04,.95),vec3(1.39,1.07,.86),dry);
vec3 alb=mix(mix(mix(meadow,litter,shed),cd,path),cp,pave);
vec3 dat=mix(mix(mix(blade,leaf,shed),dd,path),dp,pave);
float gh=mix(mix(mix(moss,humus,shed),hc,path),.5,pave);
alb*=mix(.79,1.21,n1)*mix(1.,.59,cover.b);
float road=0.,hard=pave;
float track=path*(1.-pave)*.42,rut=mask.a;
float ha=hc,hp=wLum(cp)*3.;`
