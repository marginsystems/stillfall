import { DoubleSide, FrontSide, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, Vector4 } from 'three'
import type { IUniform, Texture } from 'three'
import { APPLY, FRAME, NORMAL_W, patch } from './shade.ts'

export interface PlantMaps {
  color: Texture
  normal: Texture
  orm: Texture
}

export interface PlantLook {
  height: number
  bend: number
  upright: number
  thickness: number
}

const ATTRIBUTES = `
attribute vec4 sway,treeDye,sprout;
uniform vec4 shape;
uniform float gustTime;
uniform vec3 woodEye;
varying vec4 dye,stem;
`

const GUST = `
vec3 base=instanceMatrix[3].xyz;
float distanceToEye=distance(woodEye,base);
float stiffness=1.-smoothstep(50.,90.,distanceToEye);
vec2 heading=vec2(.86,.51);
float sweep=dot(base.xz,heading);
float wave=sin(.21*sweep-gustTime*1.27)+.54*sin(.67*sweep-gustTime*2.1+base.x*.25);
float pulse=.82+.37*wave;
float phase=sprout.x*6.283+sway.z*6.283;
float amp=shape.x*shape.y*stiffness;
float bend=sway.x*amp*(pulse+.19*sin(gustTime*1.83+phase));
float flutter=sway.w*stiffness*min(.03,.035*shape.x);
vec2 lean=heading*(bend+.27*sway.y*amp*sin(gustTime*3.2+phase));
mat2 azimuth=mat2(normalize(instanceMatrix[0].xz),normalize(instanceMatrix[2].xz));
transformed.xz+=lean*azimuth;
transformed.y+=.2*sway.y*amp*sin(gustTime*2.6+phase)-.5*bend*bend/shape.x;
transformed+=normal*flutter*pulse*sin(gustTime*10.5+phase+dot(position,vec3(3.1,2.3,4.7)));
float tone=1.5/(.45+.55*treeDye.a);
vec3 tint=mix(vec3(.96,1.,1.03),vec3(1.21,1.02,.88),sprout.y);
dye=vec4(treeDye.rgb*tone*tint*(.87+.22*sprout.x),treeDye.a);
stem=vec4(clamp(position.y/shape.x,0.,1.),sprout.z,distanceToEye,sprout.w);`

const VERT = `
varying vec3 forestShift;
uniform vec3 woodSun;
`

const SHIFT = `
forestShift=vec3(0.);
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
forestShift=(directionalShadowMatrix[0]*vec4(woodSun*shape.w,0.)).xyz;
#endif
`

const FRAG = `
varying vec3 forestShift;
varying vec4 dye,stem;
uniform sampler2D treeOrm,treeNormals;
uniform vec4 shape;
${FRAME}
`

const FADE = `
if(stem.w!=0.){
  float pixel=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(stem.w>0.?pixel>stem.w:pixel<=-stem.w)discard;
}`

const EDGE = `
float alpha=diffuseColor.a;
vec3 card=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
alpha*=mix(.35,1.,smoothstep(.04,.23,abs(dot(card,normalize(vViewPosition)))));
#ifdef ALPHA_TO_COVERAGE
diffuseColor.a=clamp((alpha-.5)/max(fwidth(alpha),.0001)+.5,0.,1.);
if(diffuseColor.a<.02)discard;
#else
if(alpha<.5)discard;
#endif
`

const TONE = `
vec3 channels=texture2D(treeOrm,vMapUv).rgb;
float treeAO=dye.a*mix(1.,channels.r,.8);
float roughnessFactor=mix(clamp(channels.g,.6,.96),.95,smoothstep(15.,80.,stem.z));
vec3 earth=mix(vec3(.056,.083,.024),vec3(.084,.055,.037),stem.y);
diffuseColor.rgb*=dye.rgb;
`

const BARK = `
vec3 outward=inverseTransformDirection(normalize(vNormal),viewMatrix);
float patchiness=wFbm(wPos.xz*1.4+wPos.y*vec2(.9,-.6));
float moss=smoothstep(.48,.74,patchiness+.23*outward.y+.18*(1.-smoothstep(.03,.3,stem.x))-.08*outward.x);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.042,.069,.018)*(.51+6.*wLum(diffuseColor.rgb)),moss*.54);
diffuseColor.rgb=mix(diffuseColor.rgb,earth,.48*(1.-smoothstep(.01,.06,stem.x)));`

const LEAVES = `
float root=(1.-smoothstep(0.,.34,stem.x))*.66*shape.z;
root=max(root,.65*shape.z*smoothstep(19.,55.,stem.z));
diffuseColor.rgb=mix(diffuseColor.rgb,earth*(.8+.4*dye.a),root);`

const RELIEF = `
vec3 normal=normalize(vNormal);
vec3 nonPerturbedNormal=normal;
float faceDirection=gl_FrontFacing?1.:-1.;
vec2 grain=texture2D(treeNormals,vMapUv).rg*2.-1.;
vec3 sheet=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
vec3 bump=wFrame(-vViewPosition,sheet,vMapUv)*vec3(grain.x,-grain.y,0.);
bump-=normal*dot(normal,bump);
normal=normalize(normal+bump*(1.-smoothstep(26.,75.,stem.z)));
${NORMAL_W}
`

const LIT = `
vec3 canopy=wIrradiance(wCell(wPos+.22*wN,-1),0.,wN);
${APPLY('canopy', '0.', 'wSwitch.y')}
irradiance=mix(irradiance,wOpen(wN)*PI,.24*(1.-wSeen(canopy))*wSwitch.y)*mix(.35,1.,treeAO);
radiance*=treeAO*treeAO*.59;
reflectedLight.directDiffuse*=mix(1.,treeAO,.57);
`

const TRANSMIT = `
float scatter=1.;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
vec3 leafPos=vDirectionalShadowCoord[0].xyz+forestShift;
if(all(greaterThan(leafPos,vec3(0.)))&&all(lessThan(leafPos,vec3(1.))))
  scatter=mix(1.,texture(wSunMap,leafPos),directionalLightShadows[0].shadowIntensity);
#endif
float lit=dot(wN,wToSun);
float axial=clamp(dot(normalize(wPos-cameraPosition),wToSun),0.,1.);
float forward=.5/pow(1.-.5*axial*axial,2.);
float wrap=max(clamp((lit+.22)/1.22,0.,1.)-max(lit,0.),0.);
vec3 through=vec3(1.25,1.48,.32)*channels.b*max(.5-lit,0.)*forward*.46;
reflectedLight.directDiffuse+=scatter*treeAO*wSunLight*diffuseColor.rgb*(through+wrap)*RECIPROCAL_PI;`

interface Skin {
  material: MeshStandardMaterial
  depth: MeshDepthMaterial
}

export function groveSkin(shared: Record<string, IUniform>, maps: PlantMaps, look: PlantLook, leaves: boolean): Skin {
  const key = leaves ? 'grove-leaf' : 'grove-bark'
  const side = leaves ? DoubleSide : FrontSide
  const material = new MeshStandardMaterial({
    map: maps.color,
    alphaTest: leaves ? 0.5 : 0,
    alphaToCoverage: leaves,
    side,
    roughness: 1,
  })
  const depth = new MeshDepthMaterial({
    depthPacking: RGBADepthPacking,
    map: leaves ? maps.color : null,
    alphaTest: leaves ? 0.59 : 0,
    side,
  })
  const shape = { value: new Vector4(look.height, look.bend, look.upright, look.thickness) }
  const uniforms = { shape, treeNormals: { value: maps.normal }, treeOrm: { value: maps.orm } }
  patch(material, shared, {
    key,
    uniforms,
    vhead: ATTRIBUTES + VERT,
    move: GUST,
    vert: SHIFT,
    fhead: FRAG,
    swap: [
      ['#include <alphatest_fragment>', (leaves ? EDGE : '') + FADE],
      ['#include <roughnessmap_fragment>', TONE + (leaves ? LEAVES : BARK)],
      ['#include <normal_fragment_begin>', RELIEF],
      ['#include <lights_fragment_maps>', LIT + (leaves ? TRANSMIT : '')],
      [
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>\nmaterial.specularColor*=${leaves ? '.16' : '.52'};material.specularF90*=.24;`,
      ],
    ],
  })
  depth.customProgramCacheKey = () => key + '-shadow'
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { shape, woodEye: shared.woodEye, gustTime: shared.gustTime })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + ATTRIBUTES)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + GUST)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 stem;')
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + FADE)
  }
  return { material, depth }
}
