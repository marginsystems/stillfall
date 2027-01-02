import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BoxGeometry,
  BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  Scene,
} from 'three'
import { ARMS_LAYER } from '../src/view/assets.ts'
import { firstOfEach, makeRecord, showing } from '../src/view/render/ahead.ts'
import { patternOf } from '../src/view/soldiers/worn.ts'

test('the hidden pattern of the characters can be drawn as well', () => {
  const pattern = patternOf()
  assert.equal(pattern.visible, false)
  assert.equal(pattern.skeleton.bones.length, 1)
  assert.doesNotThrow(() => pattern.skeleton.update())
})

test('one thing stands for each material, and one more where it is drawn in numbers', () => {
  const shape = new BoxGeometry()
  const [red, blue] = [new MeshBasicMaterial(), new MeshBasicMaterial()]
  const scene = new Scene()
  const hidden = new Mesh(shape, new MeshBasicMaterial())
  hidden.visible = false
  const empty = new InstancedMesh(shape, blue, 4)
  empty.count = 0
  const many = new InstancedMesh(shape, red, 4)
  const one = new Mesh(shape, red)
  scene.add(one, new Mesh(shape, red), many, empty, hidden)
  const gun = new Mesh(shape, blue)
  gun.layers.set(ARMS_LAYER)
  scene.add(gun)
  const { all, world, arms } = firstOfEach(scene)
  assert.equal(all.length, 6)
  assert.deepEqual(world, [one, many, empty, hidden])
  const hide = showing(world, [])
  assert.deepEqual([many.count, empty.count], [4, 1])
  hide()
  assert.deepEqual([many.count, empty.count], [4, 0])
  assert.deepEqual(arms, [gun])
})

test('a hidden weapon is shown for its own preparation, without the lights it hides', () => {
  const scene = new Scene()
  const gun = new Group()
  gun.visible = false
  const part = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
  const flash = new PointLight()
  gun.add(part, flash)
  const sun = new PointLight()
  scene.add(gun, sun)
  const { world, unlit } = firstOfEach(scene)
  assert.deepEqual(world, [part])
  assert.deepEqual(unlit, [flash])
  const hide = showing(world, unlit)
  assert.deepEqual([gun.visible, part.visible, flash.visible, sun.visible], [true, true, false, true])
  hide()
  assert.deepEqual([gun.visible, part.visible, flash.visible, sun.visible], [false, true, true, true])
})

test('a weapon that arrives later is prepared when the same anti-aliasing comes back', () => {
  const scene = new Scene()
  const first = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
  scene.add(first)
  const record = makeRecord()
  record.add(firstOfEach(scene).world, 1)
  assert.deepEqual(record.left(firstOfEach(scene).world, 1), [])
  assert.deepEqual(record.left([first], 2), [first])
  const later = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
  scene.add(later)
  assert.deepEqual(record.left(firstOfEach(scene).world, 1), [later])
})

test('the same material on another kind of shape is prepared on its own', () => {
  const scene = new Scene()
  const shared = new MeshBasicMaterial()
  const plain = new Mesh(new BoxGeometry(), shared)
  const colored = new Mesh(new BoxGeometry(), shared)
  colored.geometry.setAttribute('color', new BufferAttribute(new Float32Array(72), 3))
  const clear = new Mesh(new BoxGeometry(), shared)
  clear.geometry.setAttribute('color', new BufferAttribute(new Float32Array(96), 4))
  const tinted = new InstancedMesh(new BoxGeometry(), shared, 1)
  tinted.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3)
  scene.add(plain, colored, clear, new InstancedMesh(new BoxGeometry(), shared, 1), tinted)
  assert.equal(firstOfEach(scene).world.length, 5)
})
