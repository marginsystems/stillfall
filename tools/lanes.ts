import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync, inflateSync } from 'node:zlib'
import { MeshoptEncoder } from 'meshoptimizer'
import { ROT } from '../src/view/soldiers/motion.ts'
import type { LightInfo, MeshInfo, PropLibrary, SceneInfo } from '../src/view/world/format.ts'
import { GRAIN, guess, KIND, LINKS, MARK } from '../src/view/world/lanes.ts'

export interface Row {
  kind: number
  at: number
  stride: number
  count: number
  line?: number
}

const { bytes, shorts, floats, corners, welded, picture } = KIND

export const rowsOf = (m: MeshInfo): Row[] =>
  [
    { kind: welded | floats, at: m.pos, stride: 12, count: m.vertices },
    { kind: bytes, at: m.nor, stride: 4, count: m.vertices },
    { kind: floats, at: m.uv, stride: 8, count: m.vertices },
    { kind: bytes, at: m.tint, stride: 4, count: m.vertices },
    { kind: bytes, at: m.info, stride: 4, count: m.vertices },
    { kind: bytes, at: m.lm, stride: 4, count: m.vertices },
    { kind: bytes, at: m.idx, stride: m.vertices < 65536 ? 2 : 4, count: m.count },
  ].filter(({ at }) => at >= 0)

const fold = (d: number): number => ((d << 1) ^ (d >> 31)) >>> 0

function numbersIn(raw: Buffer, { at, stride, count }: Row, size: number, whole = false): Int32Array {
  const read = (i: number): number => {
    if (size === bytes) return raw[i]
    if (size === shorts) return raw.readUInt16LE(i)
    return whole ? raw.readInt32LE(i) : Math.round(raw.readFloatLE(i) * GRAIN)
  }
  return Int32Array.from({ length: (stride / size) * count }, (_, i) => read(at + i * size))
}

function roll(list: Int32Array, size: number, parts: number): Uint8Array {
  const count = list.length / parts
  const out = new Uint8Array(list.length * size)
  const spare = 32 - 8 * size
  for (let i = 0; i < list.length; i++) {
    const part = i % parts
    const code = fold(((list[i] - (i < parts ? 0 : list[i - parts])) << spare) >> spare)
    for (let lane = 0; lane < size; lane++)
      out[(part * size + lane) * count + Math.floor(i / parts)] = code >>> (8 * lane)
  }
  return out
}

function weld(list: Int32Array, size: number, parts: number): Uint8Array {
  const count = list.length / parts
  const links = new Uint8Array(LINKS * count)
  const known = new Map<string, number>()
  const places: number[] = []
  for (let i = 0; i < count; i++) {
    const place = list.subarray(i * parts, (i + 1) * parts)
    const key = place.join()
    const at = known.get(key)
    const back = at === undefined ? 0 : known.size - at
    for (let lane = 0; lane < LINKS; lane++) links[lane * count + i] = back >>> (8 * lane)
    if (at !== undefined) continue
    known.set(key, known.size)
    places.push(...place)
  }
  return Buffer.concat([links, roll(Int32Array.from(places), size, parts)])
}

function filmOf(raw: Buffer, { at, stride, count, line = 0 }: Row): Uint8Array {
  const out = new Uint8Array(stride * count)
  const seen = (i: number, part: number): number => (i < 0 ? 0 : raw[at + i * stride + part])
  for (let i = 0; i < count; i++) {
    let before = 0
    for (let part = 0; part < stride; part++) {
      const off = seen(i, part) - guess(seen(i - 1, part), seen(i - line, part), seen(i - line - 1, part))
      out[part * count + i] = fold(((off - (part % 3 ? before : 0)) << 24) >> 24)
      before = off
    }
  }
  return out
}

function streamOf(raw: Buffer, row: Row): Uint8Array {
  const { kind, at, stride, count } = row
  if (kind === picture) return filmOf(raw, row)
  if (kind === corners)
    return MeshoptEncoder.encodeIndexBuffer(Uint8Array.from(raw.subarray(at, at + stride * count)), count, stride)
  const size = kind & ~welded
  const list = numbersIn(raw, row, size)
  return kind & welded ? weld(list, size, stride / size) : roll(list, size, stride / size)
}

export async function inLanes(raw: Buffer, rows: readonly Row[]): Promise<Buffer> {
  await MeshoptEncoder.ready
  const streams = rows.map((row) => streamOf(raw, row))
  const table = rows.flatMap(({ kind, at, stride, count, line = 0 }, i) => [
    kind,
    at,
    stride,
    count,
    line,
    streams[i].length,
  ])
  return Buffer.concat([Buffer.from(Uint32Array.of(MARK, rows.length, raw.length, ...table).buffer), ...streams])
}

function inNewOrder(raw: Buffer, { at, stride, count }: Row, order: Uint32Array): void {
  const before = Buffer.from(raw.subarray(at, at + stride * count))
  order.forEach((to, from) => before.copy(raw, at + to * stride, from * stride, (from + 1) * stride))
}

export function orderly(raw: Buffer, { props }: PropLibrary): { raw: Buffer; rows: Row[] } {
  const out = Buffer.from(raw)
  const rows: Row[] = []
  for (const { vertices, count, wide, glass, pos, nor, uv, idx } of Object.values(props).flatMap((p) => p.parts)) {
    const points = [
      { kind: welded | shorts, at: pos, stride: 6, count: vertices },
      { kind: bytes, at: nor, stride: 3, count: vertices },
      { kind: shorts, at: uv, stride: 4, count: vertices },
    ]
    const triangles = { kind: glass ? bytes : corners, at: idx, stride: wide ? 4 : 2, count }
    rows.push(...points, triangles)
    if (glass) continue
    const list = Uint32Array.from(numbersIn(raw, triangles, triangles.stride, true))
    const [order, used] = MeshoptEncoder.reorderMesh(list, true, true)
    if (used !== vertices) throw Error('A prop has points no triangle uses')
    for (const row of points) inNewOrder(out, row, order)
    list.forEach((v, i) => (wide ? out.writeUInt32LE(v, idx + i * 4) : out.writeUInt16LE(v, idx + i * 2)))
  }
  return { raw: out, rows }
}

export function flatSky(file: Buffer): { raw: Buffer; rows: Row[] } {
  const size = /-Y (\d+) \+X (\d+)\n/.exec(file.toString('latin1', 0, 200))
  if (!size) throw Error('The sky has no size')
  const start = size.index + size[0].length
  const [height, width] = [Number(size[1]), Number(size[2])]
  const raw = Buffer.alloc(start + width * height * 4)
  file.copy(raw, 0, 0, start)
  let read = start
  for (let y = 0; y < height; y++) {
    read += 4
    for (let part = 0; part < 4; part++)
      for (let x = 0; x < width;) {
        const code = file[read++]
        const run = code > 128 ? code - 128 : code
        for (let i = 0; i < run; i++) raw[start + (y * width + x++) * 4 + part] = file[code > 128 ? read : read + i]
        read += code > 128 ? 1 : run
      }
  }
  if (read !== file.length) throw Error('The sky has more in it than its picture')
  const rows = [
    { kind: bytes, at: 0, stride: 1, count: start },
    { kind: picture, at: start, stride: 4, count: width * height, line: width },
  ]
  return { raw, rows }
}

const openPacked = (path: string): Buffer => inflateSync(readFileSync(path))

async function seal(path: string, raw: Buffer, rows: readonly Row[]): Promise<void> {
  writeFileSync(path, deflateSync(await inLanes(raw, rows), { level: 9 }))
}

export async function packTown(from: string, to: string): Promise<void> {
  await MeshoptEncoder.ready
  const { meshes } = JSON.parse(readFileSync(join(from, 'scene.json'), 'utf8')) as SceneInfo
  await seal(join(to, 'scene.bin'), openPacked(join(from, 'scene.bin')), meshes.flatMap(rowsOf))
  const library = JSON.parse(readFileSync(join(from, 'props.json'), 'utf8')) as PropLibrary
  const props = orderly(openPacked(join(from, 'props.bin')), library)
  await seal(join(to, 'props.bin'), props.raw, props.rows)
  const { volume } = JSON.parse(readFileSync(join(from, 'light.json'), 'utf8')) as LightInfo
  const probes = openPacked(join(from, 'probes.bin'))
  const all = { kind: picture, at: 0, stride: 3, count: probes.length / 3, line: volume[0] * volume[1] }
  await seal(join(to, 'probes.bin'), probes, [all])
  const ground = openPacked(join(from, 'ground.bin'))
  await seal(join(to, 'ground.bin'), ground, [{ kind: bytes, at: 0, stride: 4, count: ground.length / 4 }])
  const sky = flatSky(readFileSync(join(from, 'sky.hdr')))
  await seal(join(to, 'sky.hdr'), sky.raw, sky.rows)
}

export function motionRows(raw: Buffer): Row[] {
  const start = 8 + raw.readUInt32LE(4)
  const { frames } = JSON.parse(raw.toString('utf8', 8, start)) as { frames: number }
  const turns = start + frames * 24
  return [
    { kind: bytes, at: 0, stride: 1, count: start },
    { kind: bytes, at: start, stride: 24, count: frames },
    { kind: shorts, at: turns, stride: ROT * 2, count: frames },
    { kind: shorts, at: turns + frames * ROT * 2, stride: 6, count: frames },
  ]
}

export async function packMotion(from: string, to: string): Promise<void> {
  const raw = readFileSync(join(from, 'motion.bin'))
  await seal(join(to, 'motion.bin'), raw, motionRows(raw))
}
