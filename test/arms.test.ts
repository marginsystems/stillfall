import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import test from 'node:test'
import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import type { HeldId } from '../src/sim/kinds.ts'
import { clearPose, createPose, perform } from '../src/view/arms/drill.ts'
import { CYCLES, RELOADS } from '../src/view/arms/drills.ts'
import { FEEL, HELD } from '../src/view/arms/feel.ts'
import { GRIPS } from '../src/view/arms/grips.ts'
import { createHeading } from '../src/view/arms/heading.ts'
import { createMotion } from '../src/view/arms/motion.ts'
import type { Motion } from '../src/view/arms/motion.ts'
import { reproject } from '../src/view/arms/project.ts'
import type { Key } from '../src/view/arms/track.ts'
import type { ArmsState } from '../src/view/contract.ts'

const state = (weapon: HeldId, more: Partial<ArmsState> = {}): ArmsState => ({
  weapon,
  aim: 0,
  speed: 0,
  sprint: 0,
  crouch: 0,
  grounded: true,
  turnX: 0,
  turnY: 0,
  reload: -1,
  cycle: -1,
  draw: 1,
  ammo: 5,
  hidden: false,
  ...more,
})

function run(m: Motion, s: ArmsState, seconds: number, yaw = 0, dt = 1 / 60): void {
  for (let t = 0; t < seconds - 1e-9; t += dt) m.step({ state: s, dt, yaw, pitch: 0, rise: 0, aspect: 16 / 9 })
}

test('full aim puts the sight line on the view axis', () => {
  for (const id of ['carbine', 'pistol'] as const) {
    const m = createMotion()
    m.sights[id] = { x: 0.001, y: 0.08, z: -0.18, tip: -0.005 }
    run(m, state(id, { aim: 1, speed: 0, crouch: 1 }), 1, 0.01)
    assert.ok(Math.abs(m.at[0] + 0.001 * m.trim[0]) < 1e-6)
    assert.ok(Math.abs(m.at[1] + 0.08 * m.trim[0]) < 1e-6)
    assert.ok(Math.abs(m.at[3] + 0.005) < 1e-6)
    assert.ok(Math.abs(m.at[4]) < 1e-6)
  }
})

test('the scoped rifle hides once the eye is at the scope', () => {
  const m = createMotion()
  run(m, state('sniper', { aim: 0.94 }), 0.1)
  assert.equal(m.scoped, false)
  run(m, state('sniper', { aim: 0.95 }), 0.1)
  assert.equal(m.scoped, true)
  run(m, state('carbine', { aim: 1 }), 0.1)
  assert.equal(m.scoped, false)
})

test('a reload in the scope takes the rifle from the eye before it turns it', () => {
  const m = createMotion()
  run(m, state('sniper', { aim: 1 }), 1)
  const line = [m.at[0], m.at[1]]
  const off = (): number => Math.hypot(m.at[0] - line[0], m.at[1] - line[1])
  for (let i = 1; i <= 4; i++) {
    const aim = 1 - i * 0.064
    run(m, state('sniper', { aim, reload: i / 150 }), 1 / 60)
    assert.ok(off() < 0.006, `${(off() * 1000).toFixed(1)} mm from the sight line at ${aim.toFixed(2)}`)
  }
  run(m, state('sniper', { aim: 0, reload: 0.4 }), 0.5)
  assert.ok(off() > 0.05)
})

test('firing kicks back and up, then settles', () => {
  for (const id of HELD) {
    const m = createMotion()
    const s = state(id)
    run(m, s, 0.5)
    const rest = [...m.at]
    m.fire(id)
    run(m, s, 0.05)
    assert.ok(m.at[2] > rest[2] + 0.005, `${id} moves back`)
    assert.ok(m.at[3] > rest[3] + 0.01, `${id} rises`)
    assert.ok(m.kick.pitch > 0.002, `${id} kicks the view`)
    if (FEEL[id].action) assert.ok(m.pose.slide > 0, `${id} cycles`)
    run(m, s, 3)
    assert.ok(Math.abs(m.at[2] - rest[2]) < 0.002)
    assert.ok(Math.abs(m.kick.pitch) < 1e-3)
    assert.equal(m.pose.slide, 0)
  }
})

test('motion follows dt and holds still at zero', () => {
  const m = createMotion()
  const s = state('carbine')
  run(m, s, 0.2)
  m.fire('carbine')
  run(m, s, 0.02)
  const before = [...m.at]
  for (let i = 0; i < 10; i++) m.step({ state: s, dt: 0, yaw: 0, pitch: 0, rise: 0, aspect: 16 / 9 })
  assert.deepEqual([...m.at], before)
})

test('sprint, landing, draw and turning move the weapon', () => {
  const m = createMotion()
  run(m, state('carbine'), 0.5)
  const rest = [...m.at]
  run(m, state('carbine', { sprint: 1, speed: 6 }), 1)
  assert.ok(m.at[1] < rest[1] - 0.01 && m.at[5] > rest[5] + 0.2)
  run(m, state('carbine'), 2)
  run(m, state('carbine', { grounded: false }), 0.6)
  run(m, state('carbine'), 0.1)
  assert.ok(m.at[1] < rest[1] - 0.01)
  run(m, state('carbine'), 2)
  run(m, state('carbine'), 0.2, 0.05)
  assert.ok(Math.abs(m.at[4] - rest[4]) > 0.02)
  run(m, state('carbine', { draw: 0 }), 0.1)
  assert.ok(m.at[1] < rest[1] - 0.3)
})

test('an empty pistol locks its slide open', () => {
  const m = createMotion()
  run(m, state('pistol', { ammo: 0 }), 0.2)
  assert.equal(m.pose.slide, 1)
  assert.equal(m.loaded, false)
  run(m, state('pistol', { ammo: 0, reload: 0.3 }), 0.1)
  assert.equal(m.pose.slide, 1)
  run(m, state('pistol', { ammo: 8, reload: 0.95 }), 0.1)
  assert.equal(m.pose.slide, 0)
  assert.equal(m.loaded, true)
})

test('every drill starts and ends at rest and names known grips', () => {
  for (const id of HELD)
    for (const d of [RELOADS[id], CYCLES[id]]) {
      if (!d) continue
      for (const side of ['left', 'right'] as const) {
        const keys: readonly Key[] = d[side] ?? []
        keys.forEach((k, i) => {
          assert.ok(GRIPS[id][side][k.take], `${id} ${side} ${k.take}`)
          if (i) assert.ok(k.t >= keys[i - 1].t, `${id} ${side} key ${i} in order`)
        })
        if (keys.length) assert.ok(keys[0].take === 'gun' && keys[keys.length - 1].take === 'gun')
      }
      for (const end of [0, 1]) {
        const p = createPose()
        clearPose(p)
        perform(d, end, FEEL[id].hip, p)
        for (const v of [...p.gun, ...p.mag, p.slide, p.lift]) assert.ok(Math.abs(v) < 0.01, `${id} at ${end}: ${v}`)
      }
    }
})

test('the bolt lifts before it slides and locks after it closes', () => {
  const p = createPose()
  let most = 0
  for (let t = 0; t <= 1; t += 0.01) {
    perform(CYCLES.sniper!, t, FEEL.sniper.hip, p)
    if (p.slide > 0.01) assert.ok(p.lift > 0.99)
    most = Math.max(most, p.slide)
  }
  assert.equal(most, 1)
})

test('reprojected points land on the same screen point', () => {
  const a = new PerspectiveCamera(52, 2, 0.01, 20),
    b = new PerspectiveCamera(70, 2, 0.05, 3000)
  b.position.set(3, 1.6, -2)
  b.rotation.set(0.2, 1, 0)
  b.updateMatrixWorld()
  const local = new Vector3(0.1, -0.12, -0.8)
  const want = local.clone().project(a)
  const got = reproject(local.clone(), a, b).project(b)
  assert.ok(Math.hypot(got.x - want.x, got.y - want.y) < 1e-9)
})

test('camera motion gives rise and sideways speed', () => {
  const h = createHeading()
  const q = new Quaternion()
  h.step(new Vector3(), q, 0.1)
  h.step(new Vector3(0.2, -0.5, 0), q, 0.1)
  assert.ok(Math.abs(h.side - 2) < 1e-9 && Math.abs(h.rise + 5) < 1e-9)
})

test('cycling the bolt while scoped keeps the rifle hidden', () => {
  const m = createMotion()
  run(m, state('sniper', { aim: 1, cycle: 0.4 }), 0.1)
  assert.equal(m.scoped, true)
  assert.equal(m.aim, 1)
})

interface Gltf {
  nodes: { name: string }[]
  materials: {
    name: string

    normalTexture?: object
    pbrMetallicRoughness: { baseColorTexture?: object; metallicRoughnessTexture?: object }
  }[]
}

test('shipped models carry their parts and maps within budget', () => {
  let total = 0
  for (const f of readdirSync('public/arms')) total += statSync(`public/arms/${f}`).size
  assert.ok(total < 35e6, `${total} bytes`)
  for (const id of HELD) {
    const raw = readFileSync(`public/arms/${id}.glb`)
    const doc = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()) as Gltf
    const names = new Set(doc.nodes.map((n) => n.name))
    for (const n of ['gun', 'body', 'bolt', 'mag', 'ammo', 'trigger', 'sight', 'front', 'muzzle', 'eject'])
      assert.ok(names.has(n), `${id} ${n}`)
    for (const side of ['left', 'right'] as const)
      for (const t of Object.values(GRIPS[id][side])) if (t.from) assert.ok(names.has(t.from), `${id} ${t.from}`)
    for (const m of doc.materials)
      assert.ok(
        m.normalTexture && m.pbrMetallicRoughness.baseColorTexture && m.pbrMetallicRoughness.metallicRoughnessTexture,
      )
  }
})

test('aiming keeps every weapon at full size', () => {
  for (const id of HELD) {
    const m = createMotion()
    run(m, state(id, { aim: 1 }), 0.2)
    assert.deepEqual([...m.trim], [1, 1])
    assert.ok(FEEL[id].zoom <= 1.05, `${id} aimed field of view`)
  }
})

test('the hand cannon flips hard and recovers before the next shot', () => {
  const m = createMotion()
  const s = state('pistol')
  run(m, s, 0.5)
  const rest = [...m.at]
  assert.equal(FEEL.pistol.interval, 0.26)
  for (let shot = 0; shot < 3; shot++) {
    m.fire('pistol')
    let flip = 0,
      kick = 0
    for (let i = 0; i < 26; i++) {
      run(m, s, 0.01, 0, 0.01)
      flip = Math.max(flip, m.at[3] - rest[3])
      kick = Math.max(kick, m.kick.pitch)
    }
    assert.ok(flip > 0.32, `flip ${flip}`)
    assert.ok(kick > 0.02, `kick ${kick}`)
    assert.ok(Math.abs(m.at[3] - rest[3]) < flip * 0.08, `left ${m.at[3] - rest[3]}`)
    assert.ok(Math.abs(m.at[2] - rest[2]) < 0.005)
    assert.ok(m.kick.pitch < kick * 0.08)
  }
})

test('drill events keep the timings the audio expects', () => {
  const p = createPose()
  const at = (id: HeldId, share: number, cycle = false): typeof p => {
    clearPose(p)
    perform(cycle ? CYCLES[id]! : RELOADS[id], share, FEEL[id].hip, p)
    return p
  }
  assert.equal(RELOADS.sniper.seconds, 2.6)
  assert.equal(RELOADS.carbine.seconds, 2.1)
  assert.equal(RELOADS.pistol.seconds, 1.5)
  assert.ok(at('sniper', 0.5, true).slide > 0.99)
  assert.ok(at('sniper', 0.8, true).lift < 0.01)
  assert.ok(at('carbine', 0.81).slide > 0.9)
  assert.ok(at('carbine', 0.87).slide < 0.01)
  assert.ok(at('pistol', 0.76).slide > 1)
  assert.ok(at('pistol', 0.81).slide < 0.01)
})
