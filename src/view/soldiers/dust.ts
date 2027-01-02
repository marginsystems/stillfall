import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SkinnedMesh,
  Vector3,
} from 'three'
import type { IUniform, Object3D } from 'three'
import type { WorldView } from '../contract.ts'
import { crumbleAt } from './crumble.ts'
import { hash } from './ease.ts'

interface Dust {
  readonly until: number
  from(meshes: readonly Mesh[], takes: number, seed: number): void
  step(dt: number): void
  warm(): void
  clear(): void
}

const PILES = 10
const GRAINS = 620
const ROOM = PILES * GRAINS
const LIFE = 3.4

const VERTEX = `
attribute vec4 aSpot,aSeed;
attribute vec3 aTone;
uniform float uClock;
varying vec2 vAt;
varying vec4 vTone;
void main(){
  float t=uClock-aSpot.w,life=${LIFE.toFixed(1)}*(.45+.55*aSeed.x);
  vAt=position.xy*2.;
  if(t<0.||t>life){gl_Position=vec4(0.,0.,2.,1.);return;}
  float u=t/life,ease=1.-exp(-t*1.5);
  vec3 p=aSpot.xyz;
  p+=(aSeed.yzw-.5)*vec3(.34,.16,.34)*ease;
  p.y+=(.1+.34*aSeed.x*aSeed.z)*ease;
  p.xz+=.05*t*vec2(sin(t*1.1+aSeed.y*40.),cos(t*.9+aSeed.w*40.))+vec2(.05,.03)*t*t*.5;
  vec4 c=viewMatrix*vec4(p,1.);
  float want=mix(.0045,.013,aSeed.w*aSeed.w)*(1.+.7*u),size=max(want,-c.z*.0016);
  c.xy+=position.xy*size;
  float share=want/size;
  vTone=vec4(aTone*(.75+.6*aSeed.y),.85*share*share*smoothstep(0.,.05,u)*pow(1.-u,1.3));
  gl_Position=projectionMatrix*c;
}`

const FRAGMENT = `
varying vec2 vAt;
varying vec4 vTone;
void main(){
  float a=vTone.a*(1.-smoothstep(.35,1.,length(vAt)));
  if(a<.004)discard;
  gl_FragColor=vec4(vTone.rgb,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function createDust(layer: Object3D, world: Pick<WorldView, 'ambient'>): Dust {
  const g = new InstancedBufferGeometry()
  const quad = new PlaneGeometry(1, 1)
  g.setAttribute('position', quad.getAttribute('position'))
  g.setIndex(quad.getIndex())
  const own = (name: string, size: number): InstancedBufferAttribute => {
    const b = new InstancedBufferAttribute(new Float32Array(ROOM * size), size)
    b.setUsage(DynamicDrawUsage)
    g.setAttribute(name, b)
    return b
  }
  const spot = own('aSpot', 4)
  const seeds = own('aSeed', 4)
  const tone = own('aTone', 3)
  g.instanceCount = ROOM
  const clock: IUniform<number> = { value: 0 }
  const mesh = new Mesh(
    g,
    new ShaderMaterial({
      uniforms: { uClock: clock },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
    }),
  )
  mesh.name = 'dust'
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.visible = false
  layer.add(mesh)
  let next = 0
  let until = 0
  let warm = false
  const at = new Vector3()
  const light = new Color()

  const clear = (): void => {
    for (let i = 0; i < ROOM; i++) spot.setW(i, -100)
    spot.needsUpdate = true
    clock.value = until = next = 0
    mesh.visible = false
  }
  clear()

  return {
    get until() {
      return until
    },
    from(meshes, takes, seed) {
      const sizes = meshes.map((m) => m.geometry.getAttribute('position').count)
      const all = sizes.reduce((a, b) => a + b, 0)
      const first = next * GRAINS
      next = (next + 1) % PILES
      for (let k = 0; k < GRAINS; k++) {
        const roll = (n: number): number => hash(seed * 131 + k * 7 + n)
        let pick = Math.floor(roll(1) * all)
        let m = 0
        while (m < sizes.length - 1 && pick >= sizes[m]) pick -= sizes[m++]
        const from = meshes[m]
        const i = first + k
        at.fromBufferAttribute(from.geometry.getAttribute('position'), pick)
        const due = crumbleAt(at.x, at.y, at.z) * takes
        if (from instanceof SkinnedMesh) from.applyBoneTransform(pick, at)
        at.applyMatrix4(from.matrixWorld)
        if (k % 24 === 0) world.ambient(at, light)
        spot.setXYZW(i, at.x, at.y, at.z, clock.value + Math.max(0, due + (roll(2) - 0.5) * 0.15))
        seeds.setXYZW(i, roll(3), roll(4), roll(5), roll(6))
        tone.setXYZ(i, 0.03 + light.r * 0.62, 0.029 + light.g * 0.6, 0.028 + light.b * 0.57)
      }
      for (const b of [spot, seeds, tone]) {
        b.addUpdateRange(first * b.itemSize, GRAINS * b.itemSize)
        b.needsUpdate = true
      }
      until = clock.value + takes + LIFE
      mesh.visible = true
    },
    step(dt) {
      clock.value += dt
      mesh.visible = clock.value < until || warm
      warm = false
    },
    warm() {
      warm = true
    },
    clear,
  }
}
