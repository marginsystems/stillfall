import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import type { Part } from '../src/sim/kinds.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { dist } from '../src/sim/vec.ts'
import { age, drill, follow } from '../src/view/soldiers/bore.ts'
import { makeRig } from '../src/view/soldiers/rig.ts'
import { B, COUNT } from '../src/view/soldiers/skeleton.ts'

interface Accessor {
  bufferView: number
  byteOffset?: number
  componentType: number
  count: number
  type: string
  normalized?: boolean
}
interface Doc {
  accessors: Accessor[]
  bufferViews: { byteOffset?: number; byteStride?: number }[]
  materials: { name: string }[]
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]
  skins: { inverseBindMatrices: number }[]
}

const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

function load(kind: string): { meshes: Mesh[]; rest: Vector3[] } {
  const b = readFileSync(`public/soldiers/${kind}.glb`)
  const n = b.readUInt32LE(12)
  const doc = JSON.parse(b.subarray(20, 20 + n).toString()) as Doc
  const blob = b.subarray(28 + n)
  const read = (i: number): Float32Array => {
    const a = doc.accessors[i]
    const v = doc.bufferViews[a.bufferView]
    const w = WIDTH[a.type]
    const size = a.componentType === 5121 ? 1 : a.componentType === 5123 ? 2 : 4
    const out = new Float32Array(a.count * w)
    for (let k = 0; k < a.count; k++)
      for (let c = 0; c < w; c++) {
        const o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + k * (v.byteStride ?? w * size) + c * size
        const x =
          a.componentType === 5126
            ? blob.readFloatLE(o)
            : size === 1
              ? blob.readUInt8(o)
              : size === 2
                ? blob.readUInt16LE(o)
                : blob.readUInt32LE(o)
        out[k * w + c] = a.normalized ? x / (size === 1 ? 255 : 65535) : x
      }
    return out
  }
  const inv = read(doc.skins[0].inverseBindMatrices)
  const rest = Array.from(
    { length: COUNT },
    (_, i) => new Vector3(-inv[i * 16 + 12], -inv[i * 16 + 13], -inv[i * 16 + 14]),
  )
  const meshes = doc.meshes.map((m) => {
    const p = m.primitives[0]
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(read(p.attributes.POSITION), 3))
    g.setAttribute('skinIndex', new BufferAttribute(read(p.attributes.JOINTS_0), 4))
    g.setAttribute('skinWeight', new BufferAttribute(read(p.attributes.WEIGHTS_0), 4))
    g.setIndex(new BufferAttribute(Uint32Array.from(read(p.indices)), 1))
    const mesh = new Mesh(g, new MeshStandardMaterial())
    mesh.name = doc.materials[p.material].name
    return mesh
  })
  return { meshes, rest }
}

for (const kind of ['rifleman', 'marksman', 'warden'])
  test(`a round bores clean through the ${kind} from every side`, () => {
    const { meshes, rest } = load(kind)
    const rig = makeRig(rest, rest)
    rest.forEach((p, i) => rig.wp[i].copy(p))
    const posed = { id: 3, rig, world: new Matrix4().makeTranslation(4, 0, -2) }
    const parts: Part[] = kind === 'warden' ? ['head'] : ['head', 'chest', 'gut']
    for (const part of parts)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.1
        const dir: Vec3 = [Math.sin(a), 0, Math.cos(a)]
        const skin = {
          meshes: meshes.map((m) => Object.assign(new Mesh(m.geometry, new MeshStandardMaterial()), { name: m.name })),
        }
        const t = drill(skin, posed, part, dir)
        assert.ok(t, `${part} ${i}`)
        const depth = dist(t.bore.entry, t.bore.exit)
        assert.ok(depth > 0.12 && depth < 0.7, `${part} ${i} depth ${depth}`)
        const at = new Vector3()
        const along = new Vector3()
        follow(t, posed, at, along)
        assert.ok(along.distanceTo(new Vector3(...dir)) < 1e-4)
        if (part === 'head') assert.ok(at.y > rest[B.head].y && at.y < rest[B.head].y + 0.3, `height ${at.y}`)
        age(t, 5)
        assert.ok(t.heat.value < 0.5)
      }
    assert.equal(drill({ meshes }, posed, 'leg', [0, 0, 1]), null)
  })

test('drill lazily clones shared materials preserving shader hooks and leaves the shared template untouched', () => {
  const { meshes, rest } = load('rifleman')
  const rig = makeRig(rest, rest)
  rest.forEach((p, i) => rig.wp[i].copy(p))
  const posed = { id: 7, rig, world: new Matrix4() }
  let hookRan = 0
  const sharedBody = new MeshStandardMaterial()
  sharedBody.userData.shared = true
  sharedBody.userData.body = true
  sharedBody.onBeforeCompile = () => {
    hookRan++
  }
  sharedBody.customProgramCacheKey = () => 'surface11|stillfall|body'
  const ownLens = new MeshStandardMaterial()
  ownLens.userData.body = true
  const skin = {
    meshes: meshes.map((m) =>
      Object.assign(new Mesh(m.geometry, m.name === 'lens' ? ownLens : sharedBody), { name: m.name }),
    ),
  }
  const tunnel = drill(skin, posed, 'head', [0, 0, 1])
  assert.ok(tunnel)
  const bodyMesh = skin.meshes.find((m) => m.name === 'body')
  const lensMesh = skin.meshes.find((m) => m.name === 'lens')
  assert.ok(bodyMesh && lensMesh)
  assert.notEqual(bodyMesh.material, sharedBody)
  assert.equal(bodyMesh.material.userData.shared, false)
  assert.equal(sharedBody.userData.shared, true)
  assert.equal(sharedBody.customProgramCacheKey(), 'surface11|stillfall|body')
  assert.equal(bodyMesh.material.customProgramCacheKey(), 'surface11|stillfall|body|bore')
  assert.equal(lensMesh.material, ownLens)
  const templateShader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: '#include <common>\n#include <skinning_vertex>',
    fragmentShader:
      '#include <common>\n#include <clipping_planes_fragment>\n#include <emissivemap_fragment>\n#include <opaque_fragment>',
  }
  sharedBody.onBeforeCompile(templateShader as never, {} as never)
  assert.equal(hookRan, 1)
  assert.equal(templateShader.fragmentShader.includes('boreInside'), false)
  const boreShader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: '#include <common>\n#include <skinning_vertex>',
    fragmentShader:
      '#include <common>\n#include <clipping_planes_fragment>\n#include <emissivemap_fragment>\n#include <opaque_fragment>',
  }
  bodyMesh.material.onBeforeCompile(boreShader as never, {} as never)
  assert.equal(hookRan, 2)
  assert.ok(boreShader.fragmentShader.includes('boreInside'))
  assert.ok(bodyMesh.customDepthMaterial)
  assert.equal(bodyMesh.customDepthMaterial.userData.bore, true)
})
