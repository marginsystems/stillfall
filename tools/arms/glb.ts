import { readFileSync } from 'node:fs'
import type { Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { openGlb, sealGlb } from '../glb.ts'

interface Doc {
  materials?: { name?: string }[]
  textures?: unknown
  images?: unknown
}

export async function bare(path: string): Promise<Object3D> {
  const { doc, bin } = openGlb<Doc>(readFileSync(path))
  doc.materials = (doc.materials ?? []).map((m) => ({ name: m.name ?? '' }))
  delete doc.textures
  delete doc.images
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.parseAsync(new Uint8Array(sealGlb(doc, bin)).buffer, '')
  return gltf.scene
}
