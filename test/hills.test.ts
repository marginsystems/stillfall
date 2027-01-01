import assert from 'node:assert/strict'
import test from 'node:test'
import { Color, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import type { BufferGeometry, IUniform } from 'three'
import { createHills } from '../src/view/world/hills.ts'
import { buildField, fieldGeometry } from '../src/view/world/hills-field.ts'
import { COOLERS, CHIMNEYS, PADS, polar, relief } from '../src/view/world/hills-land.ts'
import { CORE, height } from '../src/view/world/land.ts'

const SUN: [number, number, number] = [-0.58569, 0.30902, -0.74931]

function uniforms(): Record<string, IUniform> {
  return {
    wToSun: { value: new Vector3(...SUN) },
    wSunLight: { value: new Color(8, 5, 3) },
    wSky: { value: new Color(0.4, 0.4, 0.43) },
    wGroundLight: { value: new Color(0.17, 0.11, 0.07) },
    wHaze: { value: new Color(0.93, 0.98, 0.99) },
    wCore: { value: new Vector3(...CORE) },
    wInMirror: { value: 0 },
  }
}

test('the ground under baked scenery keeps its height', () => {
  for (let b = 0; b < 360; b += 7)
    for (const r of [90, 150, 219]) assert.equal(relief(...polar(b, r)), height(...polar(b, r)))
  for (let i = 0; i < 9; i++) {
    const x = -110 - i * 4
    const z = -110 - i * 95
    assert.equal(relief(x, z), height(x, z))
  }
  for (const [x, z] of [...CHIMNEYS, ...COOLERS]) assert.equal(relief(x, z), height(x, z))
})

test('the view to the core stays open', () => {
  const bearing = (Math.atan2(CORE[0], -CORE[2]) * 180) / Math.PI
  for (let o = -7; o <= 7; o += 1) for (let r = 250; r < 1300; r += 25) assert.ok(relief(...polar(bearing + o, r)) < 12)
})

test('hills rise on every side with climbable slopes', () => {
  let steep = 0
  let all = 0
  for (let side = 0; side < 4; side++) {
    let top = 0
    for (let b = side * 90 - 45; b < side * 90 + 45; b += 3)
      for (let r = 300; r < 900; r += 20) {
        const [x, z] = polar(b, r)
        const h = relief(x, z)
        top = Math.max(top, h)
        all++
        if (Math.hypot(relief(x + 8, z) - h, relief(x, z + 8) - h) / 8 > 1) steep++
      }
    assert.ok(top > 80, `side ${side} tops out at ${top}`)
  }
  assert.ok(steep / all < 0.08, `${steep} of ${all} samples are cliffs`)
  for (const p of Object.values(PADS)) assert.ok(Math.abs(relief(p.at[0] + 10, p.at[1]) - p.y) < 0.01)
})

test('valleys are shaded and occluded', () => {
  const f = buildField(80, SUN)
  let shaded = 0
  let hollow = 0
  for (let i = 0; i < f.shade.length; i += 4) {
    assert.ok(f.shade[i] >= 0 && f.shade[i] <= 1 && f.shade[i + 1] >= 0 && f.shade[i + 1] <= 1)
    if (f.shade[i] < 0.3) shaded++
    if (f.shade[i + 1] < 0.8) hollow++
  }
  const n = f.shade.length / 4
  assert.ok(shaded > n * 0.05 && shaded < n * 0.7, `${shaded} shaded`)
  assert.ok(hollow > n * 0.05, `${hollow} hollow`)
  const [x, z] = polar(60, 500)
  assert.ok(Math.abs(f.at(x, z) - relief(x, z)) < 5)
})

test('the hills stay in budget and move with time', (t) => {
  const u = uniforms()
  const t0 = performance.now()
  const built = new MeshBasicMaterial()
  const hills = createHills(u, { ground: (f) => new Mesh(fieldGeometry(f), built), built }, 80)
  const group = hills.group
  const ms = performance.now() - t0
  let tris = 0
  let calls = 0
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const g = o.geometry as BufferGeometry
    calls++
    tris += (g.index?.count ?? 0) / 3
    assert.ok(
      g.getAttribute('position').array.every((v) => Number.isFinite(v)),
      o.name,
    )
  })
  t.diagnostic(`built in ${ms.toFixed(0)} ms, ${tris} triangles, ${calls} draw calls`)
  assert.ok(tris - 136000 < 250000, `${tris} triangles`)
  assert.ok(calls - 1 <= 15)
  const live = group.getObjectByName('hills-moving') as Mesh
  const before = Float32Array.from(live.geometry.getAttribute('position').array)
  hills.update(5)
  const after = live.geometry.getAttribute('position').array
  assert.ok(before.some((v, i) => Math.abs(v - after[i]) > 0.5))
})
