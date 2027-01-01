import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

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
  const bytes = readFileSync(file)
  const length = bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.subarray(20, 20 + length).toString()) as Doc
  const bin = new Uint8Array(bytes.subarray(28 + length))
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
    const pad = (4 - (data.length % 4)) % 4
    chunks.push(data, new Uint8Array(pad))
    size += data.length + pad
  }
  doc.buffers = [{ byteLength: size }]
  const drop = (l?: string[]): string[] | undefined => l?.filter((x) => x !== 'EXT_meshopt_compression')
  doc.extensionsUsed = drop(doc.extensionsUsed)
  doc.extensionsRequired = drop(doc.extensionsRequired)
  let text = JSON.stringify(doc)
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4)
  const json = Buffer.from(text)
  const head = Buffer.alloc(20)
  head.write('glTF', 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + json.length + size, 8)
  head.writeUInt32LE(json.length, 12)
  head.write('JSON', 16)
  const mid = Buffer.alloc(8)
  mid.writeUInt32LE(size, 0)
  mid.write('BIN\0', 4)
  writeFileSync(out, Buffer.concat([head, json, mid, ...chunks]))
}

const [folder, ...files] = process.argv.slice(2)
await MeshoptDecoder.ready
mkdirSync(folder, { recursive: true })
for (const f of files) inflate(f, join(folder, basename(f)))
console.log(`inflated ${files.length} files`)
