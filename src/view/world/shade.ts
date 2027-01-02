import { Material } from 'three'
import type { IUniform, WebGLProgramParametersWithUniforms } from 'three'
import { LIGHTS } from './lights.ts'
import { PROBE_GLSL } from './probes.ts'
import { SHADOWS } from './sun-map.ts'

interface Patch {
  key: string
  uniforms?: Record<string, IUniform>
  vhead?: string
  vert?: string
  move?: string
  fhead?: string
  swap?: [string, string][]
}

const NOISE = `
float wHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float wNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wHash(i),wHash(i+vec2(1,0)),f.x),mix(wHash(i+vec2(0,1)),wHash(i+vec2(1,1)),f.x),f.y);}
float wFbm(vec2 p){return wNoise(p)*.55+wNoise(p*2.3+7.)*.3+wNoise(p*5.1+3.)*.15;}
float wLum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}`

export const FRAME = `
mat3 wFrame(vec3 p,vec3 n,vec2 uv){
  vec3 q0=dFdx(p),q1=dFdy(p);vec2 s0=dFdx(uv),s1=dFdy(uv);
  vec3 a=cross(q1,n),b=cross(n,q0);
  vec3 T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y;
  float m=max(dot(T,T),dot(B,B));
  float k=m==0.?0.:inversesqrt(m);
  return mat3(T*k,B*k,n);
}
vec3 wUnpack(vec2 e){vec2 v=e*2.-1.;return vec3(v,sqrt(max(1.-dot(v,v),.05)));}`

const COMMON = `
uniform vec4 wSwitch;
uniform vec3 wSky,wGroundLight,wToSun,wSunLight;
uniform float wTime;
${NOISE}
vec3 wOpen(vec3 n){return mix(wGroundLight,wSky,n.y*.5+.5);}
vec3 wLift(vec3 c,float inside){
  return c*mix(wGain.x,wGain.y,inside)+inside*wGain.w*vec3(1.,.93,.85);
}
float wSeen(vec3 c){return clamp(wLum(c)/wGain.z,0.,1.);}`

export const APPLY = (baked: string, inside: string, on: string): string => `
#include <lights_fragment_maps>
{
  vec3 wb=${baked};
  float ws=wSeen(wb);
  float wi=${inside};
  vec3 wl=wLift(wb,wi);
  vec3 fallback=wOpen(wN)*mix(1.,.6,wi);
  irradiance=mix(fallback,wl,${on})*PI;
  iblIrradiance=vec3(0.);
  float occ=mix(1.,clamp(ws*1.15,.04,1.),${on});
  radiance=mix(wl*(.6+.8*ws),radiance*occ,mix(.35,1.,ws*(1.-wi)));
  if(wi>.5&&wKeyShare>0.){
    vec3 R=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
    float sharp=mix(48.,3.,material.roughness);
    float lobe=pow(max(dot(R,wKey),0.),sharp)*(sharp+2.)/8.;
    radiance=mix(radiance,wl*.7+wKeyLight*wGain.y*lobe*.6,${on});
  }
  #ifdef USE_CLEARCOAT
  clearcoatRadiance*=occ;
  #endif
}`

const WORLD_VERT = `
#include <project_vertex>
vec4 wP4=vec4(transformed,1.);
#ifdef USE_BATCHING
wP4=batchingMatrix*wP4;
#endif
#ifdef USE_INSTANCING
wP4=instanceMatrix*wP4;
#endif
wPos=(modelMatrix*wP4).xyz;`

export function patch(m: Material, shared: Record<string, IUniform>, p: Patch): void {
  const had = m.onBeforeCompile !== Material.prototype.onBeforeCompile
  const before = m.onBeforeCompile.bind(m)
  const beforeKey = had ? m.customProgramCacheKey() : ''
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms, r) => {
    if (had) before(s, r)
    Object.assign(s.uniforms, shared, p.uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 wPos;\n${p.vhead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${p.move ?? ''}`)
      .replace('#include <project_vertex>', `${WORLD_VERT}\n${p.vert ?? ''}`)
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 wPos;\n${PROBE_GLSL}\n${COMMON}\n${p.fhead ?? ''}`)
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <shadowmap_pars_fragment>', SHADOWS)
    for (const [a, b] of p.swap ?? []) {
      if (!f.includes(a)) throw Error(`shader hook ${a} missing`)
      f = f.replace(a, b)
    }
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => `${beforeKey}|stillfall|${p.key}`
  m.needsUpdate = true
}

export const NORMAL_W = `vec3 wN=inverseTransformDirection(normal,viewMatrix);`
