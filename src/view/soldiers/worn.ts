import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
} from 'three'
import { GRAZE, hook, NOISE } from './surface.ts'

const HEAD = 'varying vec3 sP,sN;'

const TINT = `
#include <map_fragment>
float sPx=length(fwidth(sP));
float sNear=1.-smoothstep(.001,.0045,sPx),sFine=1.-smoothstep(.0003,.0012,sPx);
vec3 wOrm=texture2D(roughnessMap,vRoughnessMapUv).rgb;
float wMetal=smoothstep(.35,.65,wOrm.b);
float wCloth=smoothstep(.52,.74,wOrm.g)*(1.-wMetal);
float wHide=(1.-wCloth)*(1.-wMetal);
float sA=sNoise(sP*34.),sB=sNoise(sP*110.+7.),sC=sNoise(sP*330.+3.);
diffuseColor.rgb*=mix(1.,.8+.4*sB,.5*sNear*(1.-wMetal));
diffuseColor.rgb*=mix(1.,.84+.32*sC,.5*sFine*(1.-wMetal));
float wWeave=0.;
if(wCloth>.3&&sPx<.0014){
  vec2 w=sFlat(sP,sN)*2300.;
  float slub=sNoise(vec3(w.x*.09,w.y*.9,1.))+sNoise(vec3(w.x*.9,w.y*.09,5.))-1.;
  float fade=1.-smoothstep(.0006,.0014,sPx);
  wWeave=(sin(w.x)*sin(w.y)*.5+.5)*fade;
  diffuseColor.rgb*=1.+wCloth*(.3*slub*fade-.24*wWeave);
}
float wMud=(1.-.6*wMetal)*(1.-smoothstep(.02,.26,sP.y+.2*(sA-.5)+.1*(sB-.5)))*(.45+.55*sC);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.088,.07,.05)*(.6+.8*sB),.66*wMud);
float wDust=wCloth*smoothstep(.25,.95,normalize(sN).y)*smoothstep(.3,.7,sB*.5+sC*.5)*.3;
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.5+vec3(.02,.017,.012),wDust);`

const ROUGH = `
#include <roughnessmap_fragment>
roughnessFactor=clamp(roughnessFactor+.14*(sA-.5)+.1*(sB-.5)*sNear,.06,1.);
roughnessFactor=mix(roughnessFactor,.92,max(wDust,.7*wMud));`

const NORMAL = `
#include <normal_fragment_maps>
float wBump=wCloth*(.00042*abs(2.*sNoise(sP*vec3(52.,30.,52.)+sA)-1.)+.0003*sC*sFine+.00015*wWeave)
  +wHide*(.00028*sB+.00034*sC*sFine)+wMetal*.00008*sC*sFine;
float wTight=clamp(length(fwidth(vViewPosition))/max(sPx,1e-6),0.,1.);
normal=sBump(-vViewPosition,normal,wBump*sNear*wTight*wTight);
float wUp=inverseTransformDirection(normal,viewMatrix).y;
float wRun=sNoise(vec3(sP.x*150.,sP.y*9.,sP.z*150.));
float wWet=clamp(smoothstep(-.15,.7,wUp)*(.5+.7*sA)+.55*smoothstep(.62,.74,wRun)*smoothstep(-.6,0.,wUp),0.,1.);
wWet*=(1.-.62*wCloth);
diffuseColor.rgb*=mix(1.,.72,wWet*(1.-wMetal));
roughnessFactor=mix(roughnessFactor,min(roughnessFactor,wCloth*.58+wHide*.3+wMetal*.2),wWet*.85);
if(sPx<.0011){
  vec3 b=sBead(sFlat(sP,sN)*155.);
  float k=b.z*(1.-smoothstep(.0005,.0011,sPx))*smoothstep(-.55,.1,wUp)*(1.-.9*wCloth);
  vec3 t=normalize(cross(normal,vec3(0.,1.,.01)));
  normal=normalize(normal+k*.9*(t*b.x+cross(normal,t)*b.y));
  roughnessFactor=mix(roughnessFactor,.07,k);
}`

const MATT = `
#include <lights_physical_fragment>
material.specularColor*=1.-.45*wCloth;
material.specularF90=1.-.5*wCloth;`

const SHEEN = '(wCloth*vec3(.06,.061,.064)+wHide*vec3(.085,.08,.075)+wWet*.05*(1.-wCloth))'

export function wear(m: MeshStandardMaterial): void {
  hook(m, {
    key: 'worn',
    vertHead: HEAD,
    vert: 'sP=position;sN=normal;',
    fragHead: `${HEAD}\n${NOISE}`,
    swap: [
      ['#include <map_fragment>', TINT],
      ['#include <roughnessmap_fragment>', ROUGH],
      ['#include <normal_fragment_maps>', NORMAL],
      ['#include <lights_physical_fragment>', MATT],
      ['#include <lights_fragment_end>', GRAZE(SHEEN)],
    ],
  })
}

export function patternOf(): SkinnedMesh {
  const geometry = new BufferGeometry()
  for (const [name, size] of Object.entries({ position: 3, normal: 3, uv: 2, skinIndex: 4, skinWeight: 4 }))
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(size * 3), size))
  const dot = new DataTexture(new Uint8Array(4).fill(255), 1, 1)
  const maps = { map: dot, normalMap: dot, roughnessMap: dot, metalnessMap: dot, aoMap: dot }
  const material = new MeshStandardMaterial({ side: DoubleSide, ...maps })
  wear(material)
  const mesh = new SkinnedMesh(geometry, material)
  const bone = new Bone()
  mesh.add(bone)
  mesh.bind(new Skeleton([bone]))
  mesh.name = 'pattern'
  mesh.visible = false
  return mesh
}
