import type { PerspectiveCamera, Vector3 } from 'three'

export function reproject(point: Vector3, from: PerspectiveCamera, to: PerspectiveCamera): Vector3 {
  const a = from.projectionMatrix.elements,
    b = to.projectionMatrix.elements
  const depth = -point.z
  const nx = (a[0] * point.x + a[8] * point.z) / depth,
    ny = (a[5] * point.y + a[9] * point.z) / depth
  point.x = (nx * depth - b[8] * point.z) / b[0]
  point.y = (ny * depth - b[9] * point.z) / b[5]
  return point.applyMatrix4(to.matrixWorld)
}
