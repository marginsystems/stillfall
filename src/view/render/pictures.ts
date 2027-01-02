import { Mesh, ShaderMaterial, Texture } from 'three'
import type { Material, Object3D } from 'three'

const valuesIn = (uniforms: unknown): unknown[] =>
  uniforms instanceof Object
    ? Object.values(uniforms).map((u: unknown) => (u instanceof Object && 'value' in u ? u.value : null))
    : []

export function texturesOf(material: Material, built?: unknown): Texture[] {
  const own: unknown[] = Object.values(material)
  const given = valuesIn(built ?? (material instanceof ShaderMaterial ? material.uniforms : null))
  return [...own, ...given].filter((v) => v instanceof Texture)
}

export function texturesIn(root: Object3D, built: (material: Material) => unknown): Set<Texture> {
  const found = new Set<Texture>()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const materials = [o.material].flat() as Material[]
    for (const m of materials) for (const t of texturesOf(m, built(m))) found.add(t)
  })
  return found
}

const closable = (image: unknown): image is { close(): void } =>
  image instanceof Object && 'close' in image && typeof image.close === 'function'

export function release(sent: Texture, waiting: readonly Texture[]): boolean {
  const image: unknown = sent.image
  if (!closable(image) || waiting.some((t) => t.source === sent.source)) return false
  image.close()
  return true
}
