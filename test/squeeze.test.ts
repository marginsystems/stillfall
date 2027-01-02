import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { openGlb } from '../tools/glb.ts'
import { squeeze, SQUEEZE } from '../tools/squeeze.ts'

interface Packed {
  buffer: number
  byteOffset: number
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
  extensions?: Partial<Record<string, Packed>>
}

interface Doc {
  accessors: { bufferView: number; componentType: number }[]
  bufferViews: View[]
  buffers: { byteLength: number }[]
  meshes: { primitives: { indices: number; attributes: Record<string, number> }[] }[]
}

const FARTHEST: Readonly<Record<string, number>> = { POSITION: 4e-5, TEXCOORD_0: 2e-5, NORMAL: 5e-4, TANGENT: 5e-4 }
const FLOAT = 5126

const partOf = (bin: Buffer, { byteOffset = 0, byteLength }: View): Buffer =>
  bin.subarray(byteOffset, byteOffset + byteLength)

function unpacked(bin: Buffer, view: View): Buffer {
  const packed = view.extensions?.[SQUEEZE]
  if (!packed) return partOf(bin, view)
  const out = new Uint8Array(packed.count * packed.byteStride)
  MeshoptDecoder.decodeGltfBuffer(out, packed.count, packed.byteStride, partOf(bin, packed), packed.mode, packed.filter)
  return Buffer.from(out.buffer)
}

const floats = (part: Buffer): Float32Array => new Float32Array(Uint8Array.from(part).buffer)
const shorts = (part: Buffer): Uint16Array => new Uint16Array(Uint8Array.from(part).buffer)

const turned = ([a, b, c]: Uint16Array): string =>
  a <= b && a <= c ? `${a} ${b} ${c}` : b <= c ? `${b} ${c} ${a}` : `${c} ${a} ${b}`

const facesOf = (part: Buffer): string[] => {
  const all = shorts(part)
  return Array.from({ length: all.length / 3 }, (_, i) => turned(all.subarray(i * 3, i * 3 + 3)))
}

test('a squeezed model has the same faces, and its points move by less than anybody can see', async () => {
  await MeshoptDecoder.ready
  for (const file of [
    'arms/arms.glb',
    'arms/carbine.glb',
    'cast/diver.glb',
    'gadgets/pan.glb',
    'soldiers/warden.glb',
  ]) {
    const source = readFileSync(`public/${file}`)
    const model = await squeeze(source)
    const [was, now] = [openGlb<Doc>(source), openGlb<Doc>(model)]
    assert.ok(model.length < source.length, `${file} did not get smaller`)
    assert.equal(now.doc.buffers[0].byteLength, now.bin.length)
    const numbers = new Map<number, string>()
    const faces = new Set<number>()
    for (const { indices, attributes } of was.doc.meshes.flatMap((mesh) => mesh.primitives)) {
      faces.add(was.doc.accessors[indices].bufferView)
      for (const [name, index] of Object.entries(attributes)) {
        const { bufferView, componentType } = was.doc.accessors[index]
        if (componentType === FLOAT) numbers.set(bufferView, name)
      }
    }
    was.doc.bufferViews.forEach((view, i) => {
      const [before, after] = [partOf(was.bin, view), unpacked(now.bin, now.doc.bufferViews[i])]
      const name = numbers.get(i)
      if (faces.has(i)) assert.deepEqual(facesOf(after), facesOf(before), `${file}: a face changed`)
      else if (name === undefined) assert.ok(after.equals(before), `${file} changed part ${i}`)
      else {
        const [a, b] = [floats(before), floats(after)]
        const farthest = a.reduce((most, value, k) => Math.max(most, Math.abs(value - b[k])), 0)
        assert.ok(farthest < FARTHEST[name], `${file}: ${name} is off by ${farthest}`)
      }
    })
  }
})
