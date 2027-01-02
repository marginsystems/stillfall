import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh, Raycaster, Vector3 } from 'three'
import type { Object3D } from 'three'
import { FITTINGS, fittingsFor } from '../src/sim/fittings.ts'
import type { Fit, OpticId } from '../src/sim/fittings.ts'
import type { HeldId } from '../src/sim/kinds.ts'
import { foldSights } from '../src/view/arms/fittings.ts'
import { createOptics, OPTICS } from '../src/view/arms/optics.ts'
import { bare } from '../tools/arms/glb.ts'
import { hold, holding, loadRig } from '../tools/arms/rig.ts'

const scopes = await bare('public/arms/optics.glb')
const rig = await loadRig()
rig.dress(createOptics(scopes))
rig.dress(foldSights)

const WORN = (['carbine', 'repeater', 'pistol'] as const).flatMap((arm) =>
  (fittingsFor(arm, 'optic') as OpticId[]).map((id): [HeldId, OpticId] => [arm, id]),
)

const REACH = 0.01
const RAIL = [-0.006, 0, 0.006].flatMap((x) => [-0.01, -0.005, 0, 0.005, 0.01].map((z): [number, number] => [x, z]))

const wearing = (arm: HeldId, optic: OpticId | undefined, aim = 1): Object3D => {
  const fit: Fit = optic ? { optic } : {}
  hold(rig, holding(arm, { aim, fit }))
  for (let i = 0; i < 60; i++) rig.update(holding(arm, { aim, fit }), 1 / 60, rig.camera)
  return rig.models.get(arm)!.root
}

const carried = (root: Object3D): Object3D[] => root.children.filter((o) => o.name === 'optic')

test('every optic that can be unlocked is in the file with its glass and marks', () => {
  assert.ok(WORN.length >= 4)
  for (const [, id] of WORN) {
    assert.ok(id in OPTICS, `${id} has no glass settings`)
    for (const name of [id, `${id}_glass`, `${id}_eye`, `${id}_foot`, `${id}_rim`])
      assert.ok(scopes.getObjectByName(name), `${name} is missing`)
  }
})

test('changing optics leaves exactly one on the gun, and none when it is taken off', () => {
  for (const [arm, id] of WORN) {
    assert.equal(carried(wearing(arm, id)).length, 1, `${arm} ${id}`)
    assert.equal(rig.motion.sights[arm].eye, OPTICS[id as keyof typeof OPTICS].eye)
    assert.equal(carried(wearing(arm, undefined)).length, 0, `${arm} without ${id}`)
    assert.equal(rig.motion.sights[arm].eye, undefined)
  }
})

test('the dot of every optic sits in the middle of the picture', () => {
  const eye = new Vector3()
  for (const [arm, id] of WORN) {
    const root = wearing(arm, id)
    const line = rig.motion.sights[arm]
    eye.set(line.x, line.y, line.z)
    const ahead = root.localToWorld(eye.clone().setZ(line.z - 40)).project(rig.camera)
    const near = root.localToWorld(eye.clone()).project(rig.camera)
    assert.ok(Math.hypot(ahead.x, ahead.y) < 0.02, `${arm} ${id} points ${ahead.x.toFixed(3)}, ${ahead.y.toFixed(3)}`)
    assert.ok(Math.hypot(near.x, near.y) < 0.02, `${arm} ${id} stands ${near.x.toFixed(3)}, ${near.y.toFixed(3)}`)
  }
})

test('nothing stands between the eye and the dot, or in front of a glass that enlarges', () => {
  const ray = new Raycaster()
  for (const [arm, id] of WORN) {
    const root = wearing(arm, id)
    root.updateWorldMatrix(true, true)
    const eye = rig.camera.getWorldPosition(new Vector3())
    ray.set(eye, rig.camera.getWorldDirection(new Vector3()))
    ray.layers.enableAll()
    const met: { name: string; far: number }[] = []
    root.traverse((o) => {
      const hits = o instanceof Mesh ? ray.intersectObject(o, false) : []
      if (hits.length) met.push({ name: o.name, far: hits[0].distance })
    })
    const pane = met.find((m) => m.name === `${id}_glass`)
    assert.ok(pane, `the eye misses the glass of ${id}`)
    const end = FITTINGS[id].glass ? pane.far : Infinity
    const solid = met.filter((m) => m !== pane && m.far < end).map((m) => m.name)
    assert.deepEqual(solid, [], `${arm} ${id}`)
  }
})

test('an optic rests on its gun without floating above it or sinking in', () => {
  const ray = new Raycaster()
  ray.layers.enableAll()
  for (const [arm, id] of WORN) {
    const root = wearing(arm, id, 0)
    root.updateWorldMatrix(true, true)
    const sight = root.getObjectByName(id) as Mesh
    const under: Object3D[] = []
    root.traverse((o) => {
      if (o instanceof Mesh && o !== sight && o.name !== `${id}_glass`) under.push(o)
    })
    const up = new Vector3(0, 1, 0).transformDirection(root.matrixWorld)
    const sole = (x: number, z: number): Vector3[] => {
      const from = scopes
        .getObjectByName(`${id}_foot`)!
        .position.clone()
        .add(new Vector3(x, -REACH, z))
      ray.set(sight.localToWorld(from), up)
      return ray
        .intersectObject(sight, false)
        .slice(0, 1)
        .map((hit) => root.worldToLocal(hit.point))
    }
    const at = sight.geometry.attributes.position
    const corners =
      arm === 'repeater'
        ? RAIL.flatMap(([x, z]) => sole(x, z))
        : Array.from({ length: at.count }, (_, i) =>
            root.worldToLocal(sight.localToWorld(new Vector3().fromBufferAttribute(at, i))),
          )
    assert.ok(corners.length > 0, `${arm} ${id} has no sole above the rail`)
    const low = Math.min(...corners.map((c) => c.y))
    const down = new Vector3(0, -1, 0).transformDirection(root.matrixWorld)
    const gaps = corners
      .filter((c) => c.y < low + 0.0004)
      .flatMap((c) => {
        ray.set(root.localToWorld(c.clone().setY(c.y + REACH)), down)
        return ray.intersectObjects(under, false).slice(0, 1)
      })
      .map((hit) => hit.distance - REACH)
    const gap = Math.min(...gaps)
    assert.ok(gap < 0.0005 && gap > -0.003, `${arm} ${id} stands ${(gap * 1000).toFixed(2)} mm off its gun`)
  }
})
