import { MeshoptEncoder } from 'meshoptimizer'
import { openGlb, padded, sealGlb } from './glb.ts'

interface Accessor {
  bufferView: number
  componentType: number
  count: number
}

interface View {
  buffer: number
  byteOffset?: number
  byteLength: number
  extensions?: Record<string, object>
}

interface Primitive {
  indices: number
  attributes: Record<string, number>
}

interface Doc {
  accessors: Accessor[]
  bufferViews: View[]
  buffers: { byteLength: number; extensions?: Record<string, object> }[]
  meshes: { primitives: Primitive[] }[]
  extensionsUsed?: string[]
  extensionsRequired?: string[]
}

interface How {
  byteStride: number
  count: number
  mode: string
  filter?: string
}

interface Squeezed {
  data: Uint8Array
  how: How
}

export const SQUEEZE = 'EXT_meshopt_compression'
const BITS: Readonly<Record<string, number>> = { POSITION: 17, TEXCOORD_0: 17, NORMAL: 12, TANGENT: 12 }
const FLOAT = 5126

function triangles(raw: Buffer, count: number): Squeezed {
  const how = { byteStride: raw.length / count, count, mode: 'TRIANGLES' }
  return { data: MeshoptEncoder.encodeGltfBuffer(raw, count, how.byteStride, how.mode), how }
}

function numbers(raw: Buffer, count: number, bits: number): Squeezed {
  const how = { byteStride: raw.length / count, count, mode: 'ATTRIBUTES', filter: 'EXPONENTIAL' }
  const whole = new Float32Array(Uint8Array.from(raw).buffer)
  const short = MeshoptEncoder.encodeFilterExp(whole, count, how.byteStride, bits, 'SharedVector')
  return { data: MeshoptEncoder.encodeGltfBuffer(short, count, how.byteStride, how.mode), how }
}

function squeezed({ accessors, meshes }: Doc, parts: readonly Buffer[]): Map<number, Squeezed> {
  const small = new Map<number, Squeezed>()
  for (const { indices, attributes } of meshes.flatMap((mesh) => mesh.primitives)) {
    const { bufferView, count } = accessors[indices]
    small.set(bufferView, triangles(parts[bufferView], count))
    for (const [name, index] of Object.entries(attributes)) {
      const { bufferView, componentType, count } = accessors[index]
      if (componentType === FLOAT && name in BITS) small.set(bufferView, numbers(parts[bufferView], count, BITS[name]))
    }
  }
  return small
}

export async function squeeze(file: Buffer): Promise<Buffer> {
  await MeshoptEncoder.ready
  const { doc, bin } = openGlb<Doc>(file)
  const parts = doc.bufferViews.map(({ byteOffset = 0, byteLength }) =>
    bin.subarray(byteOffset, byteOffset + byteLength),
  )
  const small = squeezed(doc, parts)
  let size = 0
  let spare = 0
  const chunks = parts.map((part, i) => {
    const view = doc.bufferViews[i]
    const packed = small.get(i)
    if (packed) {
      const place = { buffer: 0, byteOffset: size, byteLength: packed.data.length }
      Object.assign(view, { buffer: 1, byteOffset: spare, extensions: { [SQUEEZE]: { ...place, ...packed.how } } })
      spare += padded(part).length
    } else view.byteOffset = size
    const chunk = padded(packed?.data ?? part)
    size += chunk.length
    return chunk
  })
  doc.buffers = [{ byteLength: size }, { byteLength: spare, extensions: { [SQUEEZE]: { fallback: true } } }]
  doc.extensionsUsed = [...(doc.extensionsUsed ?? []), SQUEEZE]
  doc.extensionsRequired = [...(doc.extensionsRequired ?? []), SQUEEZE]
  return sealGlb(doc, Buffer.concat(chunks))
}
