import {
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  OneFactor,
  ShaderMaterial,
} from 'three'
import type { IUniform, Texture } from 'three'
import { upright } from './regulator-core.ts'
import { BOLT_TINT, SKY_ORDER } from './storm.ts'

const CARD = { left: -40, foot: 262, wide: 340, tall: 680 }

const VERTEX = `
varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.9999999;}`

const FRAGMENT = `
uniform sampler2D art;
uniform float run,alive,time;
varying vec2 vUv;
void main(){
  vec3 t=texture2D(art,vUv).rgb;
  float core=t.r*t.r,halo=t.g*t.g,when=t.b;
  float broad=textureLod(art,vUv,6.).b;
  float beat=0.,wake=0.,haze=0.;
  for(int i=0;i<3;i++){
    float at=fract(run*.2+float(i)/3.)*1.3-.15;
    float x=when-at,y=broad-at;
    beat+=exp(-x*x*2600.);
    wake+=exp(-x*x*90.)*step(x,0.)+exp(-x*x*900.)*step(0.,x);
    haze+=exp(-y*y*26.);
  }
  float shimmer=1.+.045*sin(time*5.3+when*31.)*sin(time*3.1-when*17.);
  float live=mix(shimmer,.62+.95*wake+2.6*beat,alive);
  vec3 c=vec3(1.,1.02,1.08)*core*24.*live+${BOLT_TINT}*halo*.7*mix(shimmer,.72+.62*haze,alive);
  gl_FragColor=vec4(c,0.);
}`

export function createBolt(shared: Record<string, IUniform>, art: Texture): Mesh {
  art.anisotropy = 4
  const geo = new BufferGeometry()
  const corners = [0, 1, 2, 3].map((i) =>
    upright(CARD.left + (i % 2) * CARD.wide, CARD.foot + (i < 2 ? 0 : CARD.tall), 2),
  )
  geo.setAttribute(
    'position',
    new Float32BufferAttribute(
      corners.flatMap((c) => c.toArray()),
      3,
    ),
  )
  geo.setAttribute('uv', new Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2))
  geo.setIndex([0, 1, 2, 2, 1, 3])
  const material = new ShaderMaterial({
    side: DoubleSide,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    uniforms: { art: { value: art }, run: shared.wStormRun, alive: shared.wStormAlive, time: shared.wTime },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  })
  const mesh = new Mesh(geo, material)
  mesh.name = 'bolt'
  mesh.userData.sky = true
  mesh.renderOrder = SKY_ORDER + 2
  mesh.matrixAutoUpdate = false
  return mesh
}
