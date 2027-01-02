import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Vector3 } from 'three'
import type { Object3D } from 'three'
import { fittingsFor, RIFLES } from '../src/sim/fittings.ts'
import type { Fit } from '../src/sim/fittings.ts'
import type { RifleId } from '../src/sim/kinds.ts'
import { FINGERS } from '../src/view/arms/hand/joints.ts'
import { hold, holding, loadRig } from '../tools/arms/rig.ts'
import { bendOf, strained, UPRIGHT } from '../tools/arms/wrist.ts'

const rig = await loadRig()
const BOTH = Object.keys(RIFLES) as RifleId[]
const MOUNTS = ['muzzle', 'grip', 'magazine'] as const

const wearing = (arm: RifleId, fit: Fit): Object3D => {
  hold(rig, holding(arm, { fit }))
  return rig.models.get(arm)!.root
}

const hung = (root: Object3D): string[] => {
  const out: string[] = []
  root.traverse((o) => {
    if (o.name === 'fittings') out.push(...o.children.map((c) => c.name))
  })
  return out
}

test('every part that can be unlocked hangs on both rifles, and comes off again', () => {
  for (const arm of BOTH)
    for (const mount of MOUNTS)
      for (const id of fittingsFor(arm, mount)) {
        const seen = hung(wearing(arm, { [mount]: id }))
        assert.equal(seen.length, 1, `${arm} ${id}`)
        assert.ok(seen[0].startsWith(id), `${arm} shows ${seen[0]} for ${id}`)
        assert.deepEqual(hung(wearing(arm, {})), [])
      }
})

test('a silencer moves the flash to its own end', () => {
  for (const arm of BOTH) {
    const spot = (fit: Fit): Vector3 => {
      wearing(arm, fit)
      return rig.spot('muzzle', new Vector3())
    }
    assert.ok(spot({ muzzle: 'hush' }).distanceTo(spot({})) > 0.05, arm)
  }
})

test('the long magazine reaches below the plain one', () => {
  for (const arm of BOTH) {
    const low = (fit: Fit): number => {
      const mag = wearing(arm, fit).getObjectByName('mag')!
      mag.updateWorldMatrix(true, true)
      return new Box3().setFromObject(mag).min.y
    }
    assert.ok(low({}) - low({ magazine: 'mainspring' }) > 0.02, arm)
  }
})

test('the left hand closes round the front grip and bends like a human arm', () => {
  for (const arm of BOTH) {
    const fitted = rig.fitted[arm]!['left grip']
    assert.ok(fitted.touches.every(Boolean), `${arm} ${fitted.gaps.join()}`)
    for (const [name, more] of Object.entries({
      hip: {},
      aim: { aim: 1 },
      sprint: { sprint: 1, speed: 6.5 },
      draw: { draw: 0.4 },
    })) {
      hold(rig, holding(arm, { fit: { grip: 'crowngrip' }, ...more }))
      assert.deepEqual(strained(bendOf(rig.reach.left, rig.camera), UPRIGHT), [], `${arm} ${name}`)
    }
  }
})

test('the fingers lie round the grip that hangs on the rifle', () => {
  const axis = new Vector3()
  for (const arm of BOTH) {
    hold(rig, holding(arm, { fit: { grip: 'crowngrip' } }))
    rig.root.updateMatrixWorld(true)
    const grip = rig.models.get(arm)!.root.getObjectByName('crowngrip')!
    const low = new Box3().setFromObject(grip.clone()).min.y - grip.position.y
    for (const finger of FINGERS) {
      const bone = rig.reach.left.bones.get(`${finger}3`)!
      const at = grip.worldToLocal(bone.getWorldPosition(new Vector3()))
      axis.set(0, at.y, 0)
      const away = at.distanceTo(axis)
      assert.ok(away > 0.01 && away < 0.045, `${arm}: ${finger} is ${(away * 1000).toFixed(1)} mm from the middle`)
      assert.ok(at.y < 0.02 && at.y > low - 0.02, `${arm}: ${finger} misses the grip at ${at.y}`)
    }
  }
})
