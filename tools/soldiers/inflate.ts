import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { openGlb, padded, sealGlb } from '../glb.ts'

interface Packed {
  byteOffset?: number
  byteLength: number
  byteStride: number
  count: number
  mode: string
  filter?: string
}
interface View {
  buffer: number
  byteOffset?: number
  byteLength: number
  extensions?: { EXT_meshopt_compression?: Packed }
}
interface Doc {
  bufferViews: View[]
  buffers: { byteLength: number }[]
  extensionsUsed?: string[]
  extensionsRequired?: string[]
}

function inflate(file: string, out: string): void {
  const { doc, bin } = openGlb<Doc>(readFileSync(file))
  const chunks: Uint8Array[] = []
  let size = 0
  for (const v of doc.bufferViews) {
    const e = v.extensions?.EXT_meshopt_compression
    let data: Uint8Array
    if (e) {
      data = new Uint8Array(e.count * e.byteStride)
      const at = e.byteOffset ?? 0
      MeshoptDecoder.decodeGltfBuffer(
        data,
        e.count,
        e.byteStride,
        bin.subarray(at, at + e.byteLength),
        e.mode,
        e.filter,
      )
      delete v.extensions
    } else data = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
    v.buffer = 0
    v.byteOffset = size
    v.byteLength = data.length
    const chunk = padded(data)
    chunks.push(chunk)
    size += chunk.length
  }
  doc.buffers = [{ byteLength: size }]
  const drop = (l?: string[]): string[] | undefined => l?.filter((x) => x !== 'EXT_meshopt_compression')
  doc.extensionsUsed = drop(doc.extensionsUsed)
  doc.extensionsRequired = drop(doc.extensionsRequired)
  writeFileSync(out, sealGlb(doc, Buffer.concat(chunks)))
}

const [folder, ...files] = process.argv.slice(2)
await MeshoptDecoder.ready
mkdirSync(folder, { recursive: true })
for (const f of files) inflate(f, join(folder, basename(f)))
console.log(`inflated ${files.length} files`)
