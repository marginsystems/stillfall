import { MeshStandardMaterial } from 'three'
import type { IUniform, Material } from 'three'

export type Shown = IUniform<number>

const SHOWN = `
if (armoryShown < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= armoryShown) discard;
#include <clipping_planes_fragment>`

export interface Skin {
  raw: Material
  worn: Material
  shown: Shown
}

export function skinOf(raw: Material, dress: (m: MeshStandardMaterial) => void): Skin {
  const worn = raw.clone()
  const shown: Shown = { value: 1 }
  worn.onBeforeCompile = (shader) => {
    shader.uniforms.armoryShown = shown
    shader.fragmentShader = `uniform float armoryShown;\n${shader.fragmentShader.replace('#include <clipping_planes_fragment>', SHOWN)}`
  }
  worn.customProgramCacheKey = () => `armory|${raw.type}`
  if (worn instanceof MeshStandardMaterial) dress(worn)
  return { raw, worn, shown }
}
