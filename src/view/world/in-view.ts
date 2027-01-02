import { Frustum, InstancedMesh, Matrix4, Mesh } from 'three'
import type { BufferAttribute, BufferGeometry, Camera, Object3D, WebGLRenderer } from 'three'
import { inView, rangesFor, spansOf } from './spans.ts'

const WORTH = 2000 * 3

const frustum = new Frustum()
const matrix = new Matrix4()

interface Draws {
  multiDrawElementsWEBGL(
    mode: number,
    counts: Int32Array,
    countsFrom: number,
    type: number,
    offsets: Int32Array,
    offsetsFrom: number,
    size: number,
  ): void
}

const several = new WeakMap<WebGLRenderer, Draws | null>()

function multi(renderer: WebGLRenderer): Draws | null {
  const known = several.get(renderer)
  if (known !== undefined) return known
  const found = renderer.getContext().getExtension('WEBGL_multi_draw')
  several.set(renderer, found)
  return found
}

export function drawInView(mesh: Mesh, sink = 0): void {
  const { geometry } = mesh
  const index = geometry.getIndex()
  if (!index) return
  const spans = spansOf((geometry.getAttribute('position') as BufferAttribute).array, index.array, sink)
  const ranges = rangesFor(spans)
  const offsets = new Int32Array(ranges.starts.length)
  const bytes = index.array.BYTES_PER_ELEMENT
  const before = (camera: Camera): void => {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld)
    inView(spans, frustum.setFromProjectionMatrix(matrix).planes, ranges)
    geometry.setDrawRange(ranges.size ? ranges.starts[0] : 0, ranges.size ? ranges.counts[0] : 0)
  }
  const after = (renderer: WebGLRenderer): void => {
    geometry.setDrawRange(0, Infinity)
    const more = ranges.size - 1
    if (more < 1) return
    const gl = renderer.getContext()
    const type = bytes === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT
    let sent = 0
    for (let i = 1; i <= more; i++) {
      offsets[i] = ranges.starts[i] * bytes
      sent += ranges.counts[i]
    }
    renderer.info.update(sent, gl.TRIANGLES, 1)
    const draws = multi(renderer)
    if (draws) draws.multiDrawElementsWEBGL(gl.TRIANGLES, ranges.counts, 1, type, offsets, 1, more)
    else for (let i = 1; i <= more; i++) gl.drawElements(gl.TRIANGLES, ranges.counts[i], type, offsets[i])
  }
  mesh.onBeforeRender = (_renderer, _scene, camera) => before(camera)
  mesh.onAfterRender = after
  mesh.onBeforeShadow = (_renderer, _object, _camera, shadowCamera) => before(shadowCamera)
  mesh.onAfterShadow = after
}

const settled = (o: Object3D): o is Mesh =>
  o instanceof Mesh &&
  !(o instanceof InstancedMesh) &&
  !Object.hasOwn(o, 'onBeforeRender') &&
  o.userData.changes !== true &&
  ((o.geometry as BufferGeometry).getIndex()?.count ?? 0) >= WORTH

export function drawAllInView(root: Object3D): void {
  root.traverse((o) => {
    if (settled(o)) drawInView(o, Number(o.userData.sink ?? 0))
  })
}
