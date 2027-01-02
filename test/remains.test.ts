import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three'
import type { InstancedBufferAttribute } from 'three'
import { crumbleAt, mayCrumble, SPENT } from '../src/view/soldiers/crumble.ts'
import { createDust } from '../src/view/soldiers/dust.ts'
import { begin, freeze, TAKES, wither } from '../src/view/soldiers/remains.ts'

function thing(): Mesh {
  const material = new MeshStandardMaterial()
  material.userData.shared = true
  mayCrumble(material)
  return new Mesh(new BoxGeometry(0.5, 1.8, 0.3, 4, 12, 4), material)
}

test('one body crumbles and the others keep their look', () => {
  const a = thing()
  const shared = a.material
  const r = begin([a])
  assert.notEqual(a.material, shared)
  const key = (m: Mesh): string => (m.material as MeshStandardMaterial).customProgramCacheKey()
  assert.equal(key(a), key(new Mesh(a.geometry, shared)))
  assert.equal(r.gone.value, 0)
  assert.equal(wither(r, 0), false)
  assert.equal(r.gone.value, 0)
  assert.equal(wither(r, TAKES / 2), false)
  assert.ok(r.gone.value > 0.4 && r.gone.value < 0.6)
  assert.equal(wither(r, TAKES), true)
  assert.equal(r.gone.value, SPENT)
})

test('no part of a body is left when it is spent, and none is missing at the start', () => {
  for (let i = 0; i < 4000; i++) {
    const at = crumbleAt(Math.sin(i) * 0.9, (i % 200) / 100, Math.cos(i * 1.7) * 0.4)
    assert.ok(at > 0.07 && at < 0.95, `${at}`)
  }
})

test('dust hangs while time is held and is gone later', () => {
  const layer = new Group()
  const dust = createDust(layer, { ambient: (_at, out) => out.copy(new Color(0.4, 0.4, 0.4)) })
  const mesh = layer.children[0] as Mesh
  dust.step(1)
  assert.equal(mesh.visible, false)
  const body = thing()
  body.position.set(3, 1, -2)
  body.updateMatrixWorld()
  dust.from([body], TAKES, 7)
  const spot = mesh.geometry.getAttribute('aSpot') as InstancedBufferAttribute
  assert.ok(Math.abs(spot.getX(0) - 3) <= 0.26 && Math.abs(spot.getZ(0) + 2) <= 0.16)
  for (let i = 0; i < 600; i++) dust.step(0)
  assert.equal(mesh.visible, true)
  dust.step(TAKES + 1)
  assert.equal(mesh.visible, true)
  dust.step(3)
  assert.equal(mesh.visible, false)
})

test('a frozen body is not worked out again', () => {
  const holder = new Group()
  const part = new Mesh()
  holder.add(part)
  holder.position.x = 2
  freeze(holder)
  assert.equal(part.matrixWorld.elements[12], 2)
  holder.position.x = 5
  holder.updateMatrixWorld()
  assert.equal(part.matrixWorld.elements[12], 2)
})
