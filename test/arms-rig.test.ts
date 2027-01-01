import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import type { SkinnedMesh } from 'three'
import { HELD } from '../src/view/arms/feel.ts'
import { hold, holding, loadRig, poses } from '../tools/arms/rig.ts'

const rig = await loadRig()

function ends(mesh: SkinnedMesh): number[] {
  const at = mesh.geometry.getAttribute('position')
  let low = 0
  for (let i = 0; i < at.count; i++) low = Math.min(low, at.getY(i))
  const out: number[] = []
  for (let i = 0; i < at.count; i++) if (at.getY(i) < low + 0.08) out.push(i)
  return out.filter((_, i) => i % 4 === 0)
}

test('sleeve ends stay out of frame in every pose and aspect', () => {
  const tips = rig.reach.meshes.map(ends)
  const p = new Vector3()
  const seen: string[] = []
  let count = 0
  for (const aspect of [4 / 3, 16 / 9, 21 / 9])
    for (const id of HELD)
      for (const [name, state] of poses(id)) {
        hold(rig, state, aspect)
        count++
        rig.reach.meshes.forEach((mesh, m) => {
          for (const i of tips[m]) {
            mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld)
            if (p.z > -0.01) continue
            p.project(rig.camera)
            if (Math.abs(p.x) < 1 && Math.abs(p.y) < 1) {
              seen.push(`${id} ${name} ${aspect.toFixed(2)} ${mesh.name}`)
              break
            }
          }
        })
      }
  console.log(`${count} poses checked for sleeve ends`)
  assert.deepEqual(seen.slice(0, 12), [])
})

test('hands stay locked to the weapon through sway and recoil', () => {
  const eye = new PerspectiveCamera(62, 16 / 9, 0.05, 3000)
  for (const id of HELD) {
    const state = holding(id, { speed: 4 })
    hold(rig, state)
    const local = (): Vector3[] =>
      [rig.reach.left, rig.reach.right].map((a) =>
        rig.shown.root.worldToLocal(a.bones.get('hand')!.getWorldPosition(new Vector3())),
      )
    let rest = local()
    let worst = 0
    for (let i = 0; i < 90; i++) {
      if (i % 30 === 0) rig.motion.fire(id)
      state.turnX = 0.03 * Math.sin(i / 10)
      state.aim = i > 45 ? 0.6 : 0
      rig.update(state, 1 / 60, eye)
      if (i === 46 && rig.motion.trim[0] !== 1) {
        local().forEach((v, k) => assert.ok(v.distanceTo(rest[k]) < 0.04, `${id} hand ${k} follows the trim`))
        rest = local()
      }
      local().forEach((v, k) => (worst = Math.max(worst, v.distanceTo(rest[k]))))
    }
    console.log(`${id}: worst wrist drift ${(worst * 1000).toFixed(3)} mm over 90 frames`)
    assert.ok(worst < 0.0005)
  }
})

test('carrying grips touch the weapon', () => {
  for (const id of HELD)
    for (const side of ['left', 'right']) {
      const f = rig.fitted[id]![`${side} gun`]
      assert.ok(f.touches.filter(Boolean).length >= 3, `${id} ${side}`)
      assert.ok(Math.min(...f.gaps) > -0.006, `${id} ${side} sinks ${Math.min(...f.gaps)}`)
    }
})

test('hidden and scoped states hide the root', () => {
  const eye = new PerspectiveCamera(62, 16 / 9, 0.05, 3000)
  rig.update(holding('carbine', { hidden: true }), 0.016, eye)
  assert.equal(rig.root.visible, false)
  rig.update(holding('sniper', { aim: 1 }), 0.016, eye)
  assert.equal(rig.root.visible, false)
  rig.update(holding('sniper'), 0.016, eye)
  assert.equal(rig.root.visible, true)
})

test('aimed sights of the shipped models sit on screen centre', () => {
  const p = new Vector3()
  for (const id of ['carbine', 'pistol'] as const) {
    hold(rig, holding(id, { aim: 1 }))
    for (const name of ['sight', 'front'] as const) {
      p.copy(rig.shown.mark(name)).applyMatrix4(rig.shown.root.matrix).project(rig.camera)
      assert.ok(Math.hypot(p.x, p.y) < 1e-3, `${id} ${name} at ${p.x}, ${p.y}`)
    }
  }
})
