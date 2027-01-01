import { readFileSync } from 'node:fs'
import type { Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

interface Doc {
  materials?: { name?: string }[]
  textures?: unknown
  images?: unknown
}

export async function bare(path: string): Promise<Object3D> {
  const file = readFileSync(path)
  const size = file.readUInt32LE(12)
  const doc = JSON.parse(file.subarray(20, 20 + size).toString()) as Doc
  doc.materials = (doc.materials ?? []).map((m) => ({ name: m.name ?? '' }))
  delete doc.textures
  delete doc.images
  const text = Buffer.from(JSON.stringify(doc))
  const json = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)])
  const bin = file.subarray(20 + size)
  const head = Buffer.alloc(20)
  head.write('glTF')
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(20 + json.length + bin.length, 8)
  head.writeUInt32LE(json.length, 12)
  head.write('JSON', 16)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.parseAsync(new Uint8Array(Buffer.concat([head, json, bin])).buffer, '')
  return gltf.scene
}
