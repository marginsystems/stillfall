import { MeshDepthMaterial, MeshStandardMaterial } from 'three'
import type { IUniform, Material, Mesh, WebGLProgramParametersWithUniforms } from 'three'
import { detach } from './bore.ts'
import { SHADE } from './looks.ts'

const WAVES: readonly (readonly [number, number, number, number])[] = [
  [7.3, 5.1, 4.7, 0.16],
  [-11.9, 8.3, 13.1, 0.12],
  [19.7, -23.3, 17.9, 0.08],
]
const GRAIN = 0.14
export const SPENT = 1.02

export function crumbleAt(x: number, y: number, z: number): number {
  return WAVES.reduce((sum, [a, b, c, size]) => sum + size * Math.sin(x * a + y * b + z * c), 0.5)
}

const num = (v: number): string => v.toFixed(4)
export const CRUMBLE = `
float ashAt(vec3 p){
  vec3 c=fract(floor(p*260.)*.1031);
  c+=dot(c,c.zyx+31.32);
  return .5${WAVES.map(([a, b, c, size]) => `+${num(size)}*sin(dot(p,vec3(${num(a)},${num(b)},${num(c)})))`).join('')}
    +${num(GRAIN)}*(fract((c.x+c.y)*c.z)-.5);
}`

const CUT = `
#include <clipping_planes_fragment>
float ashLeft=1.;
if(uGone>0.){
  ashLeft=ashAt(vAsh)-uGone;
  if(ashLeft<0.)discard;
}`
const PALE = `
if(uGone>0.){
  float ashNear=1.-smoothstep(0.,.17,ashLeft);
  float ashLight=dot(outgoingLight,vec3(.3,.5,.2));
  outgoingLight=mix(outgoingLight,vec3(1.04,1.,.95)*(ashLight*1.5+.012),ashNear*min(1.,uGone*6.));
}
#include <opaque_fragment>`

const ready = new WeakSet<Material>()

function bind(m: Material, gone: IUniform<number>, paint: boolean): void {
  const before = m.onBeforeCompile.bind(m)
  const key = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms, r) => {
    before(s, r)
    s.uniforms.uGone = gone
    if (!paint) return
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAsh;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAsh=position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uGone;\nvarying vec3 vAsh;\n${CRUMBLE}`)
      .replace('#include <clipping_planes_fragment>', CUT)
      .replace('#include <opaque_fragment>', PALE)
  }
  m.customProgramCacheKey = paint ? () => `${key()}|ash` : () => key()
}

export function mayCrumble(m: Material): void {
  if (ready.has(m)) return
  ready.add(m)
  bind(m, { value: 0 }, true)
}
mayCrumble(SHADE)

export function crumble(meshes: readonly Mesh[]): IUniform<number> {
  const gone: IUniform<number> = { value: 0 }
  let shade: Material | null = null
  for (const mesh of meshes) {
    if (!(mesh.material instanceof MeshStandardMaterial)) continue
    const old = mesh.material
    mesh.material = detach(old)
    bind(mesh.material, gone, false)
    if (mesh.material === old) old.needsUpdate = true
    if (mesh.customDepthMaterial === SHADE) {
      if (!shade) {
        shade = new MeshDepthMaterial({ depthPacking: SHADE.depthPacking })
        const key = SHADE.customProgramCacheKey()
        shade.onBeforeCompile = SHADE.onBeforeCompile.bind(SHADE)
        shade.customProgramCacheKey = () => key
        bind(shade, gone, false)
      }
      mesh.customDepthMaterial = shade
    } else mesh.castShadow = false
  }
  return gone
}
