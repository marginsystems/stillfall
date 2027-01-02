import { BufferGeometry } from 'three'
import type { Forge } from './clock-forge.ts'

export interface Piece {
  z: number
  build: () => void
}

interface Strip {
  geometry: BufferGeometry
  marks: readonly { z: number; from: number }[]
}

export function strip(g: Forge, pieces: readonly Piece[]): Strip {
  const marks = [...pieces]
    .sort((a, b) => a.z - b.z)
    .map(({ z, build }) => {
      const from = g.size
      build()
      return { z, from }
    })
  return { geometry: g.build(), marks }
}

export function twin(s: Strip): Strip {
  const geometry = new BufferGeometry()
  geometry.setIndex(s.geometry.index)
  for (const [name, a] of Object.entries(s.geometry.attributes)) geometry.setAttribute(name, a)
  geometry.boundingSphere = s.geometry.boundingSphere
  geometry.boundingBox = s.geometry.boundingBox
  return { geometry, marks: s.marks }
}

export function show({ geometry, marks }: Strip, low: number, high: number): void {
  const end = geometry.index?.count ?? 0
  const start = (z: number): number => marks.find((m) => m.z >= z)?.from ?? end
  const from = start(low)
  geometry.setDrawRange(from, start(high) - from)
}
