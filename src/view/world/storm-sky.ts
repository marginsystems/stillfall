import {
  BackSide,
  ClampToEdgeWrapping,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
} from 'three'
import type { IUniform, Texture } from 'three'
import { BOLT_TINT, SKY_ORDER } from './storm.ts'

const VERTEX = `
varying vec3 vDir;
void main(){
  vDir=position;
  gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
}`

export const SKY_LOOKUP = `
vec2 skyUv(vec3 d){return vec2(atan(d.z,d.x)*.15915494+.5,(degrees(asin(clamp(d.y,-1.,1.)))-span.x)/(90.-span.x));}
vec3 skyLight(vec3 code){return exp2(code*span.y+span.z);}
vec3 skyBlur(sampler2D photo,vec3 d,float lod){return skyLight(textureLod(photo,skyUv(normalize(d)),lod).rgb);}`

const FRAGMENT = `
uniform sampler2D photo;
uniform vec3 toSun,sunTint,span;
uniform vec4 cells[4];
uniform vec4 charge;
varying vec3 vDir;
${SKY_LOOKUP}
void main(){
  vec3 d=normalize(vDir);
  vec2 uv=skyUv(d);
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
  vec3 c=skyLight(textureGrad(photo,uv,dx*.8,dy*.8).rgb);
  float l=dot(c,vec3(.2126,.7152,.0722));
  float s=clamp(dot(d,toSun),-1.,1.);
  float a=degrees(acos(s));
  float thin=smoothstep(.25,1.2,l);
  c+=sunTint*((1.-smoothstep(.36,.62,a))*26.+exp(-a*1.5)*5.+(exp(-a*.34)*.62+exp(-a*.11)*.26)*(.35+.65*thin));
  vec3 soft=skyLight(textureLod(photo,uv,6.).rgb);
  float relief=l/max(dot(soft,vec3(.2126,.7152,.0722)),1e-3);
  float inner=0.;
  for(int i=0;i<4;i++){
    float q=max(1.-dot(d,cells[i].xyz),0.)*cells[i].w;
    inner+=charge[i]*(exp(-q)*.55+.45/(1.+q*q*6.));
  }
  c+=${BOLT_TINT}*inner*(.10+.9*pow(clamp(relief,.2,2.2),2.8));
  gl_FragColor=vec4(c,1.);
}`

export const SKY_CODE = { bottom: -3, floor: 0.01, stops: 9 }

export function skyDome(photo: Texture, shared: Record<string, IUniform>): Mesh {
  photo.wrapS = RepeatWrapping
  photo.wrapT = ClampToEdgeWrapping
  photo.minFilter = LinearMipmapLinearFilter
  photo.anisotropy = 2
  shared.wSkyPhoto = { value: photo }
  shared.wSkySpan = { value: [SKY_CODE.bottom, SKY_CODE.stops, Math.log2(SKY_CODE.floor)] }
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      photo: shared.wSkyPhoto,
      toSun: shared.wToSun,
      sunTint: shared.wSunTint,
      span: shared.wSkySpan,
      cells: shared.wStormCells,
      charge: shared.wStormCharge,
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  })
  const dome = new Mesh(new SphereGeometry(1000, 48, 24), material)
  dome.name = 'sky'
  dome.frustumCulled = false
  dome.matrixAutoUpdate = false
  dome.renderOrder = SKY_ORDER
  return dome
}
