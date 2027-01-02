import { Vector3 } from 'three'
import type { Mesh, Object3D, PerspectiveCamera } from 'three'

const NEAR = -0.02

export interface Frame {
  wide: number
  tall: number
  ids: Uint8Array
  depth: Float32Array
}

export const isMesh = (o: Object3D): o is Mesh => 'isMesh' in o

export const frame = (wide: number, tall: number): Frame => ({
  wide,
  tall,
  ids: new Uint8Array(wide * tall),
  depth: new Float32Array(wide * tall).fill(-Infinity),
})

export function paint(f: Frame, mesh: Mesh, camera: PerspectiveCamera, id: (vertex: number) => number): void {
  const { wide, tall, ids, depth } = f
  const count = mesh.geometry.getAttribute('position').count,
    index = mesh.geometry.getIndex()
  const x = new Float32Array(count),
    y = new Float32Array(count),
    z = new Float32Array(count),
    v = new Vector3()
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    z[i] = v.z
    if (v.z > NEAR) continue
    v.applyMatrix4(camera.projectionMatrix)
    x[i] = (v.x * 0.5 + 0.5) * wide
    y[i] = (0.5 - v.y * 0.5) * tall
  }
  const corner = (i: number): number => (index ? index.getX(i) : i)
  for (let i = 0, end = index ? index.count : count; i < end; i += 3) {
    const a = corner(i),
      b = corner(i + 1),
      c = corner(i + 2)
    if (z[a] > NEAR || z[b] > NEAR || z[c] > NEAR) continue
    const area = (x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a])
    if (Math.abs(area) < 1e-9) continue
    const left = Math.max(0, Math.floor(Math.min(x[a], x[b], x[c]))),
      right = Math.min(wide - 1, Math.ceil(Math.max(x[a], x[b], x[c]))),
      top = Math.max(0, Math.floor(Math.min(y[a], y[b], y[c]))),
      bottom = Math.min(tall - 1, Math.ceil(Math.max(y[a], y[b], y[c])))
    for (let row = top; row <= bottom; row++)
      for (let col = left; col <= right; col++) {
        const px = col + 0.5,
          py = row + 0.5
        const u = ((x[b] - px) * (y[c] - py) - (x[c] - px) * (y[b] - py)) / area,
          w = ((x[c] - px) * (y[a] - py) - (x[a] - px) * (y[c] - py)) / area
        if (u < 0 || w < 0 || u + w > 1) continue
        const at = row * wide + col,
          far = 1 / (u / z[a] + w / z[b] + (1 - u - w) / z[c])
        if (far <= depth[at]) continue
        depth[at] = far
        ids[at] = id(a)
      }
  }
}
