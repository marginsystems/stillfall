import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DataTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial, Texture } from 'three'
import type { Material } from 'three'
import { release, texturesIn, texturesOf } from '../src/view/render/pictures.ts'

const picture = (): DataTexture => new DataTexture(new Uint8Array(4), 1, 1)

test('every picture of a material is found, in its fields and in its uniforms', () => {
  const [map, normal, rough, noise] = [picture(), picture(), picture(), picture()]
  assert.deepEqual(
    new Set(texturesOf(new MeshStandardMaterial({ map, normalMap: normal, roughnessMap: rough }))),
    new Set([map, normal, rough]),
  )
  assert.deepEqual(
    texturesOf(
      new ShaderMaterial({ uniforms: { noise: { value: noise }, speed: { value: 2 }, none: { value: null } } }),
    ),
    [noise],
  )
  assert.deepEqual(texturesOf(new MeshBasicMaterial()), [])
  assert.deepEqual(texturesOf(new MeshBasicMaterial(), { dial: { value: noise }, time: { value: 1 } }), [noise])
})

test('a scene answers with each picture once, hidden things and lists of materials included', () => {
  const [shared, hidden, second] = [picture(), picture(), picture()]
  const root = new Group()
  const inner = new Group()
  inner.visible = false
  inner.add(new Mesh(undefined, new MeshBasicMaterial({ map: hidden })))
  root.add(
    new Mesh(undefined, new MeshBasicMaterial({ map: shared })),
    new Mesh(undefined, [new MeshBasicMaterial({ map: shared }), new MeshBasicMaterial({ map: second })]),
    inner,
  )
  const none = (): unknown => null
  assert.deepEqual(texturesIn(root, none), new Set([shared, hidden, second]))
  const given = picture()
  const built = (m: Material): unknown =>
    m instanceof MeshBasicMaterial && m.map === hidden ? { dial: { value: given } } : null
  assert.deepEqual(texturesIn(root, built), new Set([shared, hidden, second, given]))
})

test('a decoded picture is let go once every texture that reads it has been sent', () => {
  let closed = 0
  const first = new Texture({ width: 4, height: 4, close: () => closed++ })
  const second = first.clone()
  assert.equal(second.source, first.source)
  assert.equal(release(first, [picture(), second]), false)
  assert.equal(closed, 0)
  assert.equal(release(second, [picture()]), true)
  assert.equal(closed, 1)
  assert.equal(release(picture(), []), false)
  assert.equal(release(new Texture(), []), false)
})
