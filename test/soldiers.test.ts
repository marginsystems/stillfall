import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Vector3 } from 'three'
import type { SoldierPose } from '../src/view/contract.ts'
import { animate, jointOf, kill, makeAnimator, muzzleOf, shoot, strike } from '../src/view/soldiers/animator.ts'
import type { Animator, Build, Library } from '../src/view/soldiers/animator.ts'
import { DIRS, makeGaits, pickOctant, ringWeights } from '../src/view/soldiers/gait.ts'
import { gunSpec, makeHands } from '../src/view/soldiers/hold.ts'
import { advance, measureFlow, measureSlide, stand, walk } from '../src/view/soldiers/measure.ts'
import { clipOf, makePose, parseMotion, sample } from '../src/view/soldiers/motion.ts'
import { chooseDeath, DEATHS } from '../src/view/soldiers/react.ts'
import type { DeathName } from '../src/view/soldiers/react.ts'
import { B, BONES, COUNT } from '../src/view/soldiers/skeleton.ts'

interface Node {
  name: string
  translation?: number[]
  children?: number[]
  extras?: Record<string, number[]>
}
interface Doc {
  nodes: Node[]
  scenes: { nodes: number[]; extras?: { probes: number[][]; head: number[]; pack: number[] } }[]
}

const bytes = (f: string): ArrayBuffer => {
  const b = readFileSync(f)
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
}
const doc = (f: string): Doc => {
  const b = readFileSync(f)
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as Doc
}

function build(kind: string): Build {
  const d = doc(`public/soldiers/${kind}.glb`)
  const at = new Map<string, Vector3>()
  const visit = (i: number, up: Vector3): void => {
    const n = d.nodes[i]
    const p = new Vector3().fromArray(n.translation ?? [0, 0, 0]).add(up)
    at.set(n.name, p)
    for (const c of n.children ?? []) visit(c, p)
  }
  for (const r of d.scenes[0].nodes) visit(r, new Vector3())
  const e = d.scenes[0].extras
  assert.ok(e)
  const rest = BONES.map((n) => {
    const p = at.get(n)
    assert.ok(p, `${kind} lacks ${n}`)
    return p
  })
  return {
    rest,
    probes: e.probes
      .filter((p) => p[0] <= B.head && p[0] !== B.neck)
      .map((p) => ({ bone: p[0], at: new Vector3(p[1], p[2], Math.max(p[3], -0.15)) })),
    head: new Vector3().fromArray(e.head),
    pack: new Vector3().fromArray(e.pack),
    pace: kind === 'warden' ? 0.6 : 1,
    heft: 1,
  }
}

const guns = doc('public/soldiers/guns.glb')
const marks = (id: string): Record<string, number[]> => guns.nodes.find((n) => n.name === id)?.extras ?? {}
const body = build('rifleman')

const sets = ['public/soldiers/motion.bin', 'private/soldiers/motion.bin'].filter((f) => existsSync(f))
const libs: Library[] = sets.map((f) => {
  const motion = parseMotion(bytes(f))
  return { motion, gaits: makeGaits(motion) }
})

function soldier(lib: Library, p: SoldierPose, b = body): Animator {
  const hands = makeHands(lib.motion, p.weapon, new Vector3(0.077, -0.032, 0.004), new Vector3(-0.077, -0.032, 0.004))
  return makeAnimator(lib, b, gunSpec(p.weapon, marks(p.weapon)), hands, p)
}

function run(a: Animator, p: SoldierPose, seconds: number, each?: () => void): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    advance(p, 1 / 60)
    animate(a, p, 1 / 60)
    each?.()
  }
}

const NAMES = [
  'idle',
  'idle_aim',
  'crouch_idle',
  'crouch_aim',
  ...['walk', 'run', 'crouch'].flatMap((g) => DIRS.map((d) => `${g}_${d}`)),
  'sprint_f',
  'turn_l',
  'turn_r',
  'reload',
  'reload_crouch',
  'hit_f',
  'hit_b',
  'hit_l',
  'hit_r',
  ...DEATHS,
]

test('deaths follow the direction, body part and force of the hit', () => {
  const f = { part: 'chest' as const, from: 0, force: 1, crouch: 0, running: false, chance: 0.9 }
  assert.equal(chooseDeath(f), 'die_front')
  assert.equal(chooseDeath({ ...f, from: 3 }), 'die_back')
  assert.equal(chooseDeath({ ...f, from: 1.6 }), 'die_left')
  assert.equal(chooseDeath({ ...f, from: -1.6 }), 'die_right')
  assert.equal(chooseDeath({ ...f, part: 'head' }), 'die_head')
  assert.equal(chooseDeath({ ...f, crouch: 1 }), 'die_crouch')
  assert.equal(chooseDeath({ ...f, running: true }), 'die_run')
  assert.equal(chooseDeath({ ...f, force: 5, crouch: 1 }), 'die_blast')
})

test('the blend ring and the choice of lower body direction', () => {
  assert.deepEqual(ringWeights(0), [0, 1, 0])
  assert.equal(ringWeights(-Math.PI / 2)[0], 6)
  assert.equal(pickOctant(0.1, false, 1, NaN), 0)
  assert.equal(pickOctant(0.5, false, 1, 0), 0)
  assert.equal(Math.abs(pickOctant(1.2, false, 1, NaN, 2)) % 2, 0)
})

for (const lib of libs) {
  const m = lib.motion
  const tag = `set ${m.set}:`

  test(`${tag} every clip exists and loops close`, () => {
    for (const n of NAMES) {
      const c = clipOf(m, n)
      if (!c.loop) continue
      const a = sample(m, c, 0, makePose())
      const b = sample(m, c, 0.999, makePose())
      assert.ok(a.hips.distanceTo(b.hips) < 0.01, n)
    }
    for (const g of ['walk', 'run', 'crouch'])
      DIRS.forEach((d, i) => {
        const c = clipOf(m, `${g}_${d}`)
        assert.ok(c.speed > 0.3, c.name)
        assert.ok(Math.cos(c.dir - (i * Math.PI) / 4) > 0.9, c.name)
      })
  })

  test(`${tag} walking feet stay near their footholds`, () => {
    const p = walk(stand(1), 1.6, 0)
    const s = measureSlide(soldier(lib, p), p, 2)
    assert.ok(s.samples > 20)
    assert.ok(s.mean < 250, `mean slip ${s.mean} mm/s`)
    assert.ok(s.low > -30, `sole ${s.low} mm`)
  })

  test(`${tag} the aimed gun points along yaw and pitch with both hands on it`, () => {
    for (const weapon of ['carbine', 'sniper', 'pistol'] as const) {
      const p = stand(2, 'rifleman', 0, weapon)
      p.yaw = 1
      p.pitch = 0.3
      p.aim = 1
      const a = soldier(lib, p)
      run(a, p, 0.5)
      const tip = muzzleOf(a, new Vector3())
      const grip = a.held.pos.clone().applyMatrix4(a.world)
      const along = tip.clone().sub(grip).normalize()
      const want = new Vector3(-Math.sin(1) * Math.cos(0.3), Math.sin(0.3), -Math.cos(1) * Math.cos(0.3))
      assert.ok(along.dot(want) > 0.97, `${weapon} ${along.dot(want)}`)
      assert.ok(a.held.miss[0] < 0.01 && a.held.miss[1] < 0.01, `${weapon} miss ${a.held.miss.join()}`)
    }
  })

  test(`${tag} joints are where a body has them`, () => {
    const p = stand(3)
    p.pos = [5, 0, -3]
    const a = soldier(lib, p)
    run(a, p, 0.2)
    const head = jointOf(a, 'head', new Vector3())
    const chest = jointOf(a, 'chest', new Vector3())
    const leg = jointOf(a, 'leg', new Vector3())
    const pack = jointOf(a, 'pack', new Vector3())
    assert.ok(head.y > 1.4 && head.y < 1.85, `head ${head.y}`)
    assert.ok(chest.y < head.y && leg.y < chest.y)
    assert.ok(Math.hypot(head.x - 5, head.z + 3) < 0.5)
    assert.ok(pack.distanceTo(chest) > 0.1)
  })

  test(`${tag} no joint jumps through starts, turns, hits and reloads`, () => {
    const p = stand(4)
    const a = soldier(lib, p)
    const last = a.rig.wp.map((v) => v.clone().applyMatrix4(a.world))
    let worst = 0
    let where = ''
    let stage = ''
    const now = new Vector3()
    const watch = (): void => {
      for (let i = 0; i < COUNT; i++) {
        now.copy(a.rig.wp[i]).applyMatrix4(a.world)
        assert.ok(Number.isFinite(now.x))
        const d = now.distanceTo(last[i])
        if (d > worst) {
          worst = d
          where = `${BONES[i]} in ${stage}`
        }
        last[i].copy(now)
      }
    }
    stage = 'step 1'
    run(a, p, 0.3, watch)
    walk(p, 1.6, 0)
    stage = 'step 2'
    run(a, p, 1, watch)
    p.aim = 1
    walk(p, 2.5, 1.5)
    stage = 'step 3'
    run(a, p, 1, watch)
    strike(a, 'chest', [0, 0, 1], 1)
    shoot(a)
    stage = 'step 4'
    run(a, p, 0.5, watch)
    walk(p, 0, 0)
    stage = 'step 5'
    run(a, p, 0.6, watch)
    p.yaw = 2
    stage = 'step 6'
    run(a, p, 1.5, watch)
    for (let i = 0; i <= 90; i++) {
      p.reload = i / 90
      stage = 'step 7'
      run(a, p, 1 / 60, watch)
    }
    p.reload = -1
    p.crouch = 1
    stage = 'step 8'
    run(a, p, 0.8, watch)
    assert.ok(worst < 0.25, `${where} moved ${worst.toFixed(3)} m in one frame`)
  })

  test(`${tag} every death ends on the floor and drops the gun`, () => {
    for (const name of DEATHS) {
      const p = stand(5)
      const a = soldier(lib, p)
      kill(a, 'chest', [0, 0, 1], 1, name)
      p.alive = false
      run(a, p, 4.5)
      const y = a.rig.wp[B.hips].y
      assert.ok(y > 0.03 && y < 0.45, `${name} hips at ${y}`)
      assert.ok(a.dropped, name)
      assert.ok(a.dropped.pos.y < 0.15, `${name} gun at ${a.dropped.pos.y}`)
    }
  })

  test(`${tag} every extra death ends on the floor`, () => {
    for (const name of m.clips.keys()) {
      if (!name.startsWith('die_') || !name.includes('@')) continue
      const p = stand(5)
      const a = soldier(lib, p)
      kill(a, 'chest', [0, 0, 1], 1, name as DeathName)
      p.alive = false
      run(a, p, 4.5)
      const y = a.rig.wp[B.hips].y
      assert.ok(y > 0.03 && y < 0.45, `${name} hips at ${y}`)
    }
  })

  test(`${tag} a bullet camera headshot holds the head before the fall`, () => {
    const p = stand(7)
    p.aim = 1
    const a = soldier(lib, p)
    run(a, p, 0.3)
    const at = jointOf(a, 'head', new Vector3())
    kill(a, 'head', [0, 0, 1], 2.5, undefined, undefined, true)
    p.alive = false
    for (let i = 0; i < 26; i++) animate(a, p, 1 / 240)
    assert.ok(jointOf(a, 'head', new Vector3()).distanceTo(at) < 0.04)
    run(a, p, 1.5)
    assert.ok(jointOf(a, 'head', new Vector3()).y < at.y - 0.5)
  })

  test(`${tag} starts, stops and reversals keep the head near its hit zone`, () => {
    const p = stand(1)
    p.aim = 1
    const f = measureFlow(soldier(lib, p), p)
    assert.ok(f.off < 250, `head ${f.off} mm off`)
    assert.ok(f.peak < 1500, `peak ${f.peak}`)
  })

  test(`${tag} slow motion moves smoothly between keys`, () => {
    const c = clipOf(m, 'die_front')
    const a = sample(m, c, 0.3, makePose())
    const b = sample(m, c, 0.3005, makePose())
    assert.ok(a.q.some((v, i) => v !== b.q[i]) || !a.hips.equals(b.hips))
  })
}

test('the warden stands taller on the same clips', () => {
  const p = stand(6, 'warden', 1, 'heavy')
  const a = soldier(libs[0], p, build('warden'))
  run(a, p, 0.3)
  assert.ok(jointOf(a, 'head', new Vector3()).y > 1.75)
})
