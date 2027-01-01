import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three'
import type { WebGLRenderer } from 'three'
import { leanFor, leanMatrix, watchMirror } from '../src/view/soldiers/ghost.ts'

test('the reflected body leans further as the view rises', () => {
  assert.ok(leanFor(0.6).shear > leanFor(1.4).shear)
  const m = leanMatrix(new Matrix4(), 0, -1, 0.8, 0)
  const foot = new Vector3(0, 0, 0).applyMatrix4(m)
  const head = new Vector3(0, 1.7, 0).applyMatrix4(m)
  assert.ok(head.z < foot.z - 2)
  assert.equal(head.y, 1.7)
})

test('only the mirrored pass moves the body', () => {
  const scene = new Scene()
  const holder = new Object3D()
  scene.add(holder)
  watchMirror(scene).holder = holder
  const cam = new PerspectiveCamera()
  const r = {} as WebGLRenderer
  const args = [r, scene, cam, null, null, null] as unknown as Parameters<Scene['onBeforeRender']>
  cam.position.set(0, 1.6, 0)
  cam.lookAt(0, 0, -2)
  cam.updateMatrixWorld()
  scene.onBeforeRender(...args)
  assert.ok(holder.matrix.equals(new Matrix4()))
  cam.position.set(0, -1.6, 0)
  cam.lookAt(0, 0, -2)
  cam.updateMatrixWorld()
  scene.onBeforeRender(...args)
  assert.ok(!holder.matrixWorld.equals(new Matrix4()))
  scene.onAfterRender(...args)
  assert.ok(holder.matrixWorld.equals(new Matrix4()))
})
