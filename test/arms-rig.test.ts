import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import type { SkinnedMesh } from 'three'
import { HELD } from '../src/view/arms/feel.ts'
import { hold, holding, loadRig, poses } from '../tools/arms/rig.ts'
import { seen } from '../tools/arms/seen.ts'
import { SUPPORTING, TRIGGER, bendOf, strained } from '../tools/arms/wrist.ts'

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

test('the supporting arm of a long gun bends like a human arm', () => {
  const wrong: string[] = []
  let count = 0
  for (const id of HELD.filter((h) => h !== 'pistol'))
    for (const [name, state] of poses(id)) {
      if (/reload|cycle/.test(name)) continue
      hold(rig, state)
      count++
      const over = strained(bendOf(rig.reach.left, rig.camera), SUPPORTING)
      if (over.length) wrong.push(`${id} ${name}: ${over.join(', ')}`)
    }
  assert.ok(count > 15, `only ${count} poses`)
  assert.deepEqual(wrong, [])
})

test('the trigger arm of every weapon bends like a human arm', () => {
  const wrong: string[] = []
  let count = 0
  for (const id of HELD)
    for (const [name, state] of poses(id)) {
      if (/reload|cycle|aim/.test(name)) continue
      hold(rig, state)
      count++
      const over = strained(bendOf(rig.reach.right, rig.camera), TRIGGER)
      if (over.length) wrong.push(`${id} ${name}: ${over.join(', ')}`)
    }
  assert.ok(count > 20, `only ${count} poses`)
  assert.deepEqual(wrong, [])
})

test('the supporting hand closes round every weapon', () => {
  const open: string[] = []
  for (const id of HELD)
    for (const sprint of [0, 1]) {
      hold(rig, holding(id, { sprint, speed: 6.5 * sprint }))
      const { between, loose } = seen(rig.shown.root, rig.reach, rig.camera)
      if (between > 3000 || loose > 250)
        open.push(
          `${id}${sprint ? ' sprint' : ''}: ${between} px of ground beside the thumb, ${loose} px of fingertips`,
        )
    }
  assert.deepEqual(open, [])
})

test('the thumb closes over the stock of the sniper', () => {
  hold(rig, holding('sniper'))
  const thumb = rig.reach.right.bones.get('thumb3')!,
    tip = rig.shown.root.worldToLocal(thumb.localToWorld(new Vector3(0, 0.022, 0))),
    gap = rig.fitted.sniper!['right gun'].gaps[4]
  assert.ok(
    tip.x < -0.014 && tip.y < 0.03,
    `the tip is at ${tip
      .toArray()
      .map((x) => x.toFixed(3))
      .join()}`,
  )
  assert.ok(Math.abs(gap) < 0.0015, `${gap} between thumb and wood`)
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

test('a weapon drops out of view before the next one is shown', () => {
  const eye = new PerspectiveCamera(62, 16 / 9, 0.05, 3000)
  hold(rig, holding('carbine'))
  const old = rig.shown
  const start = old.root.position.y
  let last = start
  for (let draw = 0; draw < 0.34; draw += 1 / 60 / 0.35) {
    rig.update(holding('pistol', { draw }), 1 / 60, eye)
    assert.equal(rig.shown.id, 'carbine')
    assert.ok(old.root.position.y <= last)
    last = old.root.position.y
  }
  assert.ok(start - last > 0.25, `dropped ${start - last}`)
  rig.update(holding('pistol', { draw: 0.4 }), 1 / 60, eye)
  assert.equal(rig.shown.id, 'pistol')
  assert.equal(old.root.visible, false)
  assert.equal(rig.shown.root.visible, true)
})

test('a weapon drops out of view before a gadget is shown', () => {
  const eye = new PerspectiveCamera(62, 16 / 9, 0.05, 3000)
  hold(rig, holding('pistol'))
  const start = rig.shown.root.position.y
  let last = start
  for (let leave = 0.14; leave < 1; leave += 0.14) {
    rig.update(holding('pistol', { draw: 0, leave }), 1 / 60, eye)
    assert.equal(rig.root.visible, true)
    assert.ok(start - rig.shown.root.position.y < 0.37)
    assert.ok(rig.shown.root.position.y < last)
    last = rig.shown.root.position.y
  }
  assert.ok(start - last > 0.25, `dropped ${start - last}`)
  rig.update(holding('pistol', { hidden: true }), 1 / 60, eye)
  hold(rig, holding('pistol'))
  assert.ok(Math.abs(rig.shown.root.position.y - start) < 0.01)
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

test('the open glass covers the whole lens before the rifle leaves', () => {
  const iris = rig.root.getObjectByName('iris')
  assert.ok(iris)
  const p = new Vector3()
  for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
    const lens = 0.93 * Math.min(1, aspect * 1.05)
    hold(rig, holding('sniper', { aim: 0.949 }), aspect)
    assert.ok(iris.visible)
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      p.set(Math.cos(a), Math.sin(a), 0).applyMatrix4(iris.matrix).project(rig.camera)
      const reach = Math.hypot(p.x * aspect, p.y)
      assert.ok(reach > lens, `${reach.toFixed(3)} of ${lens.toFixed(3)} at ${aspect.toFixed(2)}`)
    }
  }
  hold(rig, holding('sniper', { aim: 0.5 }))
  assert.equal(iris.visible, false)
  hold(rig, holding('carbine', { aim: 1 }))
  assert.equal(iris.visible, false)
})
