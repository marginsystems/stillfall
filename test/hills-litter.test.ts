import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferAttribute, BufferGeometry, Camera, Matrix4, MeshBasicMaterial, Scene } from 'three'
import type { Mesh, WebGLRenderer } from 'three'
import { buildField } from '../src/view/world/hills-field.ts'
import { litterMesh } from '../src/view/world/hills-litter.ts'
import { growRoots } from '../src/view/world/hills-roots.ts'
import { height } from '../src/view/world/land.ts'

const FIELD = buildField(80, [-0.58569, 0.30902, -0.74931])
const AWAY: [number, number] = [0.6158, 0.7879]
const SIDES = 7

function trunk(x: number, z: number, r: number): BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const foot = height(x, z) - 0.2
  for (let k = 0; k < 4; k++)
    for (let i = 0; i <= SIDES; i++) {
      const a = ((i % SIDES) / SIDES) * Math.PI * 2
      pos.push(x + Math.cos(a) * r, foot + k * 0.8, z + Math.sin(a) * r)
      uv.push(i / SIDES, k * 0.8)
      if (k < 3 && i < SIDES) {
        const at = k * (SIDES + 1) + i
        idx.push(at, at + 1, at + SIDES + 2, at, at + SIDES + 2, at + SIDES + 1)
      }
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setAttribute('aTint', new BufferAttribute(new Uint8Array((pos.length / 3) * 4).fill(90), 4, true))
  g.setIndex(idx)
  return g
}

function drawn(mesh: Mesh<BufferGeometry>, lens: number): number {
  const camera = new Camera()
  camera.projectionMatrix = new Matrix4().makeScale(1, lens, 1)
  const none = undefined as unknown as WebGLRenderer
  mesh.onBeforeRender(none, new Scene(), camera, mesh.geometry, new MeshBasicMaterial(), null as never)
  return mesh.geometry.drawRange.count
}

test('the ground lookup follows the drawn slope near the town', () => {
  for (let ring = 2; ring < 16; ring += 3)
    for (let s = 0; s < 512; s += 37) {
      const o = (ring * 512 + s) * 3
      const g = FIELD.foot(FIELD.pos[o] * 1.0001, FIELD.pos[o + 2] * 1.0001)
      assert.ok(Math.abs(g.y - FIELD.pos[o + 1]) < 0.05, `ring ${ring} side ${s}`)
    }
})

test('a dead tree gets a flared foot that ends inside the slope on every side', () => {
  const g = trunk(20, -110, 0.25)
  const before = g.getAttribute('position').count
  const [root, ...more] = growRoots(g, FIELD)
  assert.equal(more.length, 0)
  assert.ok(Math.hypot(root.x - 20, root.z + 110) < 0.01)
  const pos = g.getAttribute('position')
  for (const name of ['normal', 'uv', 'aTint']) assert.equal(g.getAttribute(name).count, pos.count)
  assert.equal(g.getAttribute('aTint').getX(pos.count - 1), g.getAttribute('aTint').getX(0))
  let wide = 0
  for (let i = pos.count - 21; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    assert.ok(y < FIELD.foot(x, z).y, 'the lowest ring is buried')
    wide = Math.max(wide, Math.hypot(x - 20, z + 110))
  }
  assert.ok(wide > 0.5, `the foot is ${wide} m wide`)
  const index = Array.from(g.index?.array ?? [])
  assert.ok(Math.max(...index) < pos.count && Math.max(...index) >= before)
})

test('stones, tufts and brush are drawn in the scope only and stay out of the street', () => {
  const mesh = litterMesh(FIELD, [{ x: 20, z: -110, r: 0.25 }], new MeshBasicMaterial(), AWAY)
  const pos = mesh.geometry.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    assert.ok(Number.isFinite(x + y + z))
    assert.ok(Math.max(Math.abs(x), Math.abs(z)) > 80 && Math.hypot(x, z) < 2100)
  }
  const triangles = (mesh.geometry.index?.count ?? 0) / 3
  assert.ok(triangles < 420000, `${triangles} triangles`)
  const lens = (zoom: number): number => zoom / Math.tan(Math.PI / 6)
  assert.equal(drawn(mesh, lens(1)), 0)
  assert.equal(drawn(mesh, lens(2)), 0)
  assert.equal(drawn(mesh, lens(4.5)), Infinity)
})
