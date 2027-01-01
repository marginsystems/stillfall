import { Color, Mesh, MeshStandardMaterial } from 'three'
import type { IUniform, Object3D, Texture } from 'three'
import { PAD_UNIFORM, SHADOW } from './contact.ts'
import { grain, grainCode } from './grain.ts'

interface Finish {
  repeat: number
  depth: number
  gloss: number
  contact: boolean
}

interface Look {
  ambient: Color
  flash: { value: number }
  dress(root: Object3D, finish: Finish): void
}

const FILL = `
#if defined( RE_IndirectDiffuse ) && defined( RE_IndirectSpecular )
{
	vec3 gunSees = reflect(-geometryViewDir, geometryNormal);
	float gunBox = smoothstep(0.45, 0.97, dot(gunSees, normalize(vec3(-0.45, 0.8, 0.4))));
	float gunRim = smoothstep(0.55, 1.0, dot(gunSees, normalize(vec3(0.75, 0.35, -0.55))));
	float gunKey = max(0.0, dot(geometryNormal, normalize(vec3(-0.45, 0.8, 0.4))));
	float gunSharp = 1.0 - 0.75 * material.roughness;
	irradiance += gunAmbient * (0.25 + 0.75 * gunKey) * 0.9;
	radiance += gunAmbient * gunGloss * gunSharp * (0.15 + 3.2 * gunBox + 2.0 * gunRim);
	float gunNear = max(0.0, dot(geometryNormal, normalize(vec3(0.1, 0.5, -0.85))));
	irradiance += vec3(1.0, 0.62, 0.3) * gunFlash * gunNear * (1.0 + 4.0 * dot(gunAmbient, vec3(0.33)));
}
#endif
`

export function createLook(contact: IUniform<Float32Array>): Look {
  const ambient = new Color(0.3, 0.3, 0.3)
  const flash = { value: 0 }
  const fine = grain()
  const done = new Set<MeshStandardMaterial>()

  function patch(m: MeshStandardMaterial, f: Finish): void {
    if (done.has(m)) return
    done.add(m)
    for (const t of [m.map, m.normalMap, m.roughnessMap, m.aoMap] as (Texture | null)[]) if (t) t.anisotropy = 8
    const detailed = !!m.map && !!m.normalMap && f.depth > 0
    const before = m.onBeforeCompile.bind(m)
    const key = m.customProgramCacheKey.bind(m)
    m.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer)
      shader.uniforms.gunAmbient = { value: ambient }
      shader.uniforms.gunGloss = { value: f.gloss }
      shader.uniforms.gunFlash = flash
      let code = 'uniform vec3 gunAmbient;\nuniform float gunGloss, gunFlash;\n' + shader.fragmentShader
      code = code.replace('#include <lights_fragment_end>', FILL + '#include <lights_fragment_end>')
      if (detailed) {
        shader.uniforms.gunGrain = { value: fine }
        code =
          'uniform sampler2D gunGrain;\n' +
          code.replace('#include <normal_fragment_maps>', grainCode(f.repeat, f.depth))
      }
      if (f.contact) {
        shader.uniforms.gripPads = contact
        code = PAD_UNIFORM + code.replace('#include <opaque_fragment>', SHADOW + '#include <opaque_fragment>')
      }
      shader.fragmentShader = code
    }
    m.customProgramCacheKey = () => `${key()}|arms|${detailed ? f.repeat + f.depth : 0}|${f.contact ? 1 : 0}`
  }

  return {
    ambient,
    flash,
    dress(root, finish) {
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return
        const list: unknown[] = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of list) if (m instanceof MeshStandardMaterial) patch(m, finish)
      })
    },
  }
}
