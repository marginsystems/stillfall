import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

type Flag = 'LockBorder' | 'Sparse' | 'ErrorAbsolute' | 'Prune' | 'Regularize' | 'Permissive'

interface Simplifier {
  ready: Promise<void>
  simplifyWithAttributes(
    indices: Uint32Array,
    positions: Float32Array,
    stride: number,
    attributes: Float32Array,
    attributeStride: number,
    weights: number[],
    lock: Uint8Array | null,
    target: number,
    error: number,
    flags?: Flag[],
  ): [Uint32Array, number]
  simplifySloppy(
    indices: Uint32Array,
    positions: Float32Array,
    stride: number,
    lock: Uint8Array | null,
    target: number,
    error: number,
  ): [Uint32Array, number]
}

const [folder, library] = process.argv.slice(2)
const loaded = (await import(pathToFileURL(library).href)) as { MeshoptSimplifier: Simplifier }
const simplifier = loaded.MeshoptSimplifier
await simplifier.ready

for (const file of readdirSync(folder).filter((f) => f.endsWith('.raw'))) {
  const bytes = readFileSync(join(folder, file))
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const [vertices, count, target, rock] = new Uint32Array(buffer, 0, 4)
  const positions = new Float32Array(buffer, 16, vertices * 3)
  const attributes = new Float32Array(buffer, 16 + vertices * 12, vertices * 5)
  const indices = new Uint32Array(buffer, 16 + vertices * 32, count)
  const weights = [0.4, 0.4, 0.4, 1, 1]
  const run = (error: number, flags: Flag[]): Uint32Array =>
    simplifier.simplifyWithAttributes(indices, positions, 3, attributes, 5, weights, null, target, error, flags)[0]
  let out = run(rock ? 0.05 : 0.01, [])
  if (out.length > target * 1.3) out = run(0.03, ['Prune'])
  if (out.length > target * 1.5) out = run(0.05, ['Prune', 'Permissive'])
  if (out.length > target * 2.5) out = run(0.2, ['Prune', 'Permissive'])
  if (out.length > target * 3 && rock) out = simplifier.simplifySloppy(indices, positions, 3, null, target, 0.2)[0]
  if (out.length < 3) out = indices
  writeFileSync(join(folder, file.replace('.raw', '.thin')), new Uint8Array(out.buffer, out.byteOffset, out.byteLength))
}
