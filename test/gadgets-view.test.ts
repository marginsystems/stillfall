import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'
import test from 'node:test'
import { Color, DirectionalLight, Mesh, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { yard } from '../src/sim/yard.ts'
import type { Flyer, Frame, GadgetState, WorldView } from '../src/view/contract.ts'
import { glowGain } from '../src/view/gadgets/effects.ts'
import {
  BLADE_RADIUS,
  bladeFrame,
  createTumble,
  grown,
  HELD_SCALE,
  LINGER,
  SINK,
  heatOf,
  restFrame,
  stepTumble,
  sunk,
  Trail,
  tumbleFrame,
} from '../src/view/gadgets/flight.ts'
import { createFlyers } from '../src/view/gadgets/flyers.ts'
import { blowOf, dustOf, impact, sparksOn } from '../src/view/gadgets/impacts.ts'
import { toolIndex, TOOLS } from '../src/view/gadgets/kit.ts'
import { shapeOf, sizeOf } from '../src/view/gadgets/models.ts'
import { createGadgetMotion } from '../src/view/gadgets/motion.ts'
import type { GadgetMotion } from '../src/view/gadgets/motion.ts'
import { loadOf, SAW_HIP, SWAP_AT, THROW_TIME, TOOL_HIP } from '../src/view/gadgets/moves.ts'
import { SUPPORTING, THROWING, bendOf, strained } from '../tools/arms/wrist.ts'
import { carrying, loadGadgetRig, loadScenes } from '../tools/gadgets/rig.ts'

const DT = 1 / 60
const play = (m: GadgetMotion, state: GadgetState, seconds: number): void => {
  for (let t = 0; t < seconds - 1e-6; t += DT) m.step({ state, dt: DT, rise: 0, side: 0, aspect: 16 / 9 })
}

test('the launcher shows one blade in the jaws and the rest on the stack', () => {
  assert.deepEqual(loadOf(6, 9), { jaws: true, stack: 5 })
  assert.deepEqual(loadOf(5, 0.05), { jaws: false, stack: 5 })
  assert.deepEqual(loadOf(5, 0.5), { jaws: true, stack: 4 })
  assert.deepEqual(loadOf(0, 9), { jaws: false, stack: 0 })
})

test('the launcher kicks hard and settles', () => {
  const m = createGadgetMotion()
  const s = carrying('saw')
  play(m, s, 0.5)
  const rest = [...m.at]
  m.fire('saw', 0)
  s.ammo = 5
  let back = 0,
    kick = 0
  for (let i = 0; i < 20; i++) {
    play(m, s, DT)
    back = Math.max(back, m.at[2] - rest[2])
    kick = Math.max(kick, m.kick.pitch)
  }
  assert.ok(back > 0.06, `pushed back ${back}`)
  assert.ok(kick > 0.012 && kick < 0.03, `camera kick ${kick}`)
  play(m, s, 1.5)
  assert.ok(Math.abs(m.at[2] - rest[2]) < 0.005)
  assert.ok(Math.abs(m.kick.pitch) < 0.001)
  assert.equal(m.jaws, true)
  assert.equal(m.stack, 4)
})

test('a throw empties the hand and brings up the next tool from below', () => {
  const m = createGadgetMotion()
  const s = carrying('tools', { variant: 2 })
  play(m, s, 0.5)
  assert.equal(m.tool, 2)
  m.fire('tools', 2)
  s.variant = 3
  play(m, s, 0.08)
  assert.equal(m.holding, false)
  assert.ok(m.at[2] < TOOL_HIP[2] - 0.08, 'the hand reaches forward')
  play(m, s, SWAP_AT - 0.08 + 0.03)
  assert.equal(m.holding, true)
  assert.equal(m.tool, 3)
  assert.ok(m.at[1] < TOOL_HIP[1] - 0.2, 'the next tool starts low')
  play(m, s, THROW_TIME)
  assert.ok(Math.abs(m.at[1] - TOOL_HIP[1]) < 0.04)
})

test('an empty toolbox keeps the hand down until the reload brings a tool', () => {
  const m = createGadgetMotion()
  const s = carrying('tools', { ammo: 1 })
  play(m, s, 0.2)
  m.fire('tools', 0)
  s.ammo = 0
  play(m, s, 0.8)
  assert.equal(m.holding, false)
  assert.ok(m.at[1] < -0.5)
  s.reload = 0.3
  play(m, s, 0.1)
  assert.equal(m.holding, false)
  s.reload = 0.8
  play(m, s, 0.1)
  assert.equal(m.holding, true)
})

test('draw, sprint, aim and reload all move the held gadget', () => {
  for (const [kind, hip] of [
    ['saw', SAW_HIP],
    ['tools', TOOL_HIP],
  ] as const) {
    const pose = (more: Partial<GadgetState>): number[] => {
      const m = createGadgetMotion()
      play(m, carrying(kind, more), 1)
      return [...m.at]
    }
    const rest = pose({})
    assert.ok(Math.abs(rest[1] - hip[1]) < 0.01)
    for (const more of [{ draw: 0.3 }, { sprint: 1, speed: 6 }, { aim: 1 }, { reload: 0.3 }]) {
      const p = pose(more)
      assert.ok(Math.hypot(p[0] - rest[0], p[1] - rest[1], p[2] - rest[2]) > 0.02, `${kind} ${JSON.stringify(more)}`)
    }
  }
})

test('the reload swaps in a full stack', () => {
  const m = createGadgetMotion()
  const s = carrying('saw', { ammo: 0 })
  play(m, s, 0.2)
  assert.equal(m.jaws, false)
  s.reload = 0.2
  play(m, s, 0.1)
  assert.equal(m.stack, 0)
  assert.ok(m.pose.mag[1] > 0.05)
  s.reload = 0.5
  play(m, s, 0.1)
  assert.equal(m.stack, 5)
  s.reload = 0.95
  play(m, s, 0.1)
  assert.equal(m.jaws, true)
})

test('flight curves', () => {
  assert.equal(sunk(0, 1), 0)
  assert.equal(sunk(LINGER - SINK, 6), 0)
  assert.ok(sunk(5.6, 7) > 0.3)
  assert.equal(sunk(LINGER, 7), 1)
  assert.equal(grown(0), HELD_SCALE)
  assert.equal(grown(1), 1)
  assert.ok(BLADE_RADIUS * 2 >= 0.35 && BLADE_RADIUS * 2 <= 0.4)
  assert.equal(heatOf(true, 3), 1)
  assert.ok(heatOf(false, 4) < 0.05)
  assert.equal(toolIndex(7), 2)
  assert.equal(toolIndex(-1), 4)
})

test('tools tumble end over end and lie flat at rest', () => {
  const dir = new Vector3(0, 0, -1)
  const head = new Vector3(0, 1, 0).applyQuaternion(tumbleFrame(dir, 0, Math.PI / 2, 0, new Quaternion()))
  assert.ok(head.dot(dir) > 0.99)
  const face = new Vector3(0, 0, 1).applyQuaternion(restFrame(1, 'z', new Quaternion()))
  assert.ok(face.y > 0.99)
  const top = new Vector3(0, 1, 0).applyQuaternion(bladeFrame(dir, 0, 0.3, new Quaternion()))
  assert.ok(top.z > 0.2, 'the top of the blade leans toward the shooter')
})

test('a ricochet flips the bank and resting stops the spin', () => {
  const t = createTumble(4, new Vector3(0, 0, -60))
  const cant = t.cant
  assert.equal(stepTumble(t, new Vector3(0, 0, -60), true, 0, DT), false)
  assert.equal(stepTumble(t, new Vector3(50, 0, 20), true, 0, DT), true)
  assert.equal(t.cant, -cant)
  for (let i = 1; i < 30; i++) stepTumble(t, new Vector3(), false, i * DT, DT)
  assert.equal(t.settle, 1)
  assert.equal(t.rate, 0)
})

test('trails stay bounded', () => {
  const tr = new Trail()
  for (let i = 0; i < 200; i++) tr.push(new Vector3(0, 0, -i), i * DT, 0.1)
  assert.ok(tr.crumbs.length <= 9)
  tr.push(new Vector3(100, 0, 0), 4, 0.1)
  assert.equal(tr.crumbs.length, 1)
})

test('each impact picks its own effect', () => {
  assert.equal(blowOf('saw', 'concrete', 1), 'ricochet')
  assert.equal(blowOf('saw', 'flesh', 1), 'cut')
  assert.equal(blowOf('saw', 'armor', 1), 'grind')
  assert.equal(blowOf('saw', 'dirt', 0.3), 'scrape')
  assert.equal(blowOf('tools', 'flesh', 1), 'bonk')
  assert.equal(blowOf('tools', 'concrete', 1), 'thud')
  assert.equal(blowOf('tools', 'concrete', 0.2), 'tap')
  assert.ok(sparksOn('metal') && !sparksOn('dirt'))
  assert.notDeepEqual(dustOf('brick'), dustOf('glass'))
  assert.ok(glowGain(new Color(1, 0.7, 0.4), 8, new Color(0.4, 0.4, 0.4)) > 1)
})

test('pooled flyers follow, hide and clear', async () => {
  const world: WorldView = {
    level: yard(),
    sun: new DirectionalLight(0xffffff, 4),
    toSun: new Vector3(0, 1, 0),
    sunColor: new Color(1, 1, 1),
    skyColor: new Color(0.5, 0.5, 0.5),
    groundColor: new Color(),
    light() {},
    ambient: (_: Vector3, out: Color) => out.setRGB(0.3, 0.3, 0.3),
    shelter: () => 0,
    setPane() {},
    setHazard() {},
    refine: () => Promise.resolve(),
    prepare() {},
    toggle() {},
  }
  const flyers = createFlyers(world, await loadScenes())
  const count = flyers.group.children.length
  const frame: Frame = { dt: DT, real: DT, time: 0, slow: 0, camera: new PerspectiveCamera() }
  const list: Flyer[] = [
    { id: 1, kind: 'saw', variant: 0, pos: [0, 1, 0], vel: [0, 0, -60], age: 0.2, live: true, rest: 0 },
    { id: 2, kind: 'tools', variant: 3, pos: [2, 1, 0], vel: [0, 0, -40], age: 0.2, live: true, rest: 0 },
  ]
  for (let i = 0; i < 5; i++) {
    for (const f of list) f.pos[2] -= 1
    flyers.update(list, frame)
  }
  const shown = (): Mesh[] =>
    flyers.group.children.filter((c): c is Mesh => c instanceof Mesh && c.visible && c.castShadow)
  assert.equal(shown().length, 2)
  assert.equal(shown()[0].position.z, -5)
  assert.equal(shown()[1].name, TOOLS[3].file)
  for (const s of ['concrete', 'flesh', 'armor', 'wood'] as const)
    for (const k of ['saw', 'tools'] as const) impact(flyers.fx, k, 1, [0, 1, 0], [0, 1, 0], [0, -1, 0], s, 1)
  flyers.update(list.slice(1), frame)
  assert.equal(shown().length, 1)
  flyers.clear()
  assert.equal(shown().length, 0)
  assert.equal(flyers.group.children.length, count)
})

test('assets fit the budget and tools are 40 to 55 cm', async () => {
  const bytes = readdirSync('public/gadgets').reduce((n, f) => n + statSync(`public/gadgets/${f}`).size, 0)
  assert.ok(bytes < 10e6, `${bytes} bytes`)
  const scenes = await loadScenes()
  for (const t of TOOLS) {
    const s = sizeOf(shapeOf(scenes[t.file]))
    const long = Math.max(s.x, s.y, s.z)
    assert.ok(long > 0.39 && long < 0.56, `${t.file} is ${long}`)
  }
})

test('hands hold the gadgets and follow them', async () => {
  const rig = await loadGadgetRig()
  const eye = new PerspectiveCamera(62, 16 / 9, 0.05, 1000)
  for (const [name, f] of Object.entries(rig.fitted)) {
    if (name.endsWith('mag') || name.endsWith('bolt')) continue
    assert.ok(f.touches.filter(Boolean).length >= 3, `${name} touches ${f.touches.join()}`)
  }
  const s = carrying('saw', { speed: 3 })
  rig.update(s, DT, eye)
  const hand = rig.reach.right.bones.get('hand')!
  const local = (): Vector3 => rig.ripper.model.root.worldToLocal(hand.getWorldPosition(new Vector3()))
  const rest = local()
  rig.motion.fire('saw', 0)
  let worst = 0
  for (let i = 0; i < 60; i++) {
    rig.update(s, DT, eye)
    worst = Math.max(worst, local().distanceTo(rest))
  }
  console.log(`worst wrist drift ${(worst * 1000).toFixed(3)} mm over 60 frames`)
  assert.ok(worst < 0.001)
  const muzzle = rig.muzzle(new Vector3())
  assert.ok(muzzle.z < -0.5)
  assert.equal(rig.update(carrying('saw', { hidden: true }), DT, eye), false)
  assert.equal(rig.root.visible, false)
  assert.equal(rig.update(carrying('tools'), DT, eye), true)
  assert.equal(rig.reach.left.mesh.visible, false)
})

test('the arm under the launcher bends like a human arm', async () => {
  const rig = await loadGadgetRig()
  const eye = new PerspectiveCamera(62, 16 / 9, 0.05, 1000)
  const poses: [string, Partial<GadgetState>][] = [
    ['hip', {}],
    ['half aim', { aim: 0.5 }],
    ['aim', { aim: 1 }],
    ['sprint', { sprint: 1, speed: 6.5 }],
    ['crouch', { crouch: 1 }],
    ['draw', { draw: 0.6 }],
  ]
  const wrong: string[] = []
  for (const [name, state] of poses) {
    rig.reset()
    rig.update(carrying('saw', state), DT, eye)
    const over = strained(bendOf(rig.reach.left, rig.camera), SUPPORTING)
    if (over.length) wrong.push(`${name}: ${over.join(', ')}`)
  }
  assert.deepEqual(wrong, [])
})

test('the hand follows every throw in line with the arm', async () => {
  const rig = await loadGadgetRig()
  const eye = new PerspectiveCamera(62, 16 / 9, 0.05, 1000)
  const wrong: string[] = []
  TOOLS.forEach(({ file }, variant) => {
    const s = carrying('tools', { variant })
    rig.reset()
    for (let i = 0; i < 12; i++) rig.update(s, DT, eye)
    rig.motion.fire('tools', variant)
    for (let i = 1; i <= 9; i++) {
      rig.update(s, DT, eye)
      const over = i < 3 ? [] : strained(bendOf(rig.reach.right, rig.camera), THROWING)
      if (over.length) wrong.push(`${file} after ${i} frames: ${over.join(', ')}`)
    }
  })
  assert.deepEqual(wrong, [])
})

test('the hand is open by the third frame of a throw', async () => {
  const rig = await loadGadgetRig()
  const eye = new PerspectiveCamera(62, 16 / 9, 0.05, 1000)
  const curl = (): number =>
    ['index', 'middle', 'ring']
      .flatMap((f) => [1, 2, 3].map((i) => rig.reach.right.bones.get(`${f}${i}`)!.quaternion))
      .reduce((sum, q) => sum + 2 * Math.acos(Math.min(1, Math.abs(q.w))), 0)
  const late: string[] = []
  TOOLS.forEach(({ file }, variant) => {
    const s = carrying('tools', { variant })
    rig.reset()
    for (let i = 0; i < 12; i++) rig.update(s, DT, eye)
    const closed = curl()
    rig.motion.fire('tools', variant)
    for (let i = 0; i < 3; i++) rig.update(s, DT, eye)
    const left = curl() / closed
    if (left > 0.4) late.push(`${file} is still ${Math.round(left * 100)} percent closed`)
  })
  assert.deepEqual(late, [])
})
