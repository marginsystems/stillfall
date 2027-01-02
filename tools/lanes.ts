import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync, inflateSync } from 'node:zlib'
import type { MeshInfo, SceneInfo } from '../src/view/world/format.ts'
import { MARK } from '../src/view/world/lanes.ts'

type Row = [at: number, stride: number, count: number]

const rowsOf = (m: MeshInfo): Row[] => {
  const rows: Row[] = [
    [m.pos, 12, m.vertices],
    [m.nor, 4, m.vertices],
    [m.uv, 8, m.vertices],
    [m.tint, 4, m.vertices],
    [m.info, 4, m.vertices],
    [m.lm, 4, m.vertices],
    [m.idx, m.vertices < 65536 ? 2 : 4, m.count],
  ]
  return rows.filter(([at]) => at >= 0)
}

export function inLanes(raw: Buffer, meshes: readonly MeshInfo[]): Buffer {
  const rows = meshes.flatMap(rowsOf)
  const out = Buffer.from(raw)
  for (const [at, stride, count] of rows) {
    let write = at
    for (let lane = at; lane < at + stride; lane++) {
      let last = 0
      for (let i = lane; i < at + stride * count; i += stride) {
        out[write++] = raw[i] - last
        last = raw[i]
      }
    }
  }
  return Buffer.concat([Buffer.from(Uint32Array.of(MARK, rows.length, ...rows.flat()).buffer), out])
}

export function packTown(from: string, to: string): void {
  const { meshes } = JSON.parse(readFileSync(join(from, 'scene.json'), 'utf8')) as SceneInfo
  const raw = inflateSync(readFileSync(join(from, 'scene.bin')))
  writeFileSync(join(to, 'scene.bin'), deflateSync(inLanes(raw, meshes)))
}
