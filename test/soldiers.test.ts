import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { floorAt } from '../src/sim/collide.ts'
import { loadGround } from '../tools/net-rig.ts'
import type { SoldierPose } from '../src/view/contract.ts'
import { animate, jointOf, kill, makeAnimator, muzzleOf, shoot, strike } from '../src/view/soldiers/animator.ts'
import type { Animator, Build, Library, Room } from '../src/view/soldiers/animator.ts'
import { jolt, makeTicker, tick } from '../src/view/soldiers/clock.ts'
import { causeOf } from '../src/view/soldiers/fall.ts'
import { DIRS, makeGaits, pickOctant, ringWeights } from '../src/view/soldiers/gait.ts'
import { gunSpec, makeHands } from '../src/view/soldiers/hold.ts'
import { advance, measureFlow, measureSlide, stand, walk } from '../src/view/soldiers/measure.ts'
import { clipOf, makePose, parseMotion, sample } from '../src/view/soldiers/motion.ts'
import { BLAST_TURN, chooseDeath, DEATHS } from '../src/view/soldiers/react.ts'
import type { DeathName } from '../src/view/soldiers/react.ts'
import { restsNow } from '../src/view/soldiers/remains.ts'
import { floorUnder, roomAlong, roomIn, slopeAt } from '../src/view/soldiers/lie.ts'
import type { Ground } from '../src/view/soldiers/lie.ts'
import { refine } from '../src/view/soldiers/refine.ts'
import { B, BONES, COUNT } from '../src/view/soldiers/skeleton.ts'
import { thin } from '../src/view/soldiers/thin.ts'
import { armourGeometry } from '../src/view/soldiers/warden.ts'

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
  assert.equal(chooseDeath({ ...f, crouch: 1 }), 'die_crouch_back')
  assert.equal(chooseDeath({ ...f, running: true }), 'die_run')
  assert.equal(chooseDeath({ ...f, force: 5, crouch: 1 }), 'die_blast')
  assert.equal(chooseDeath({ ...f, force: 5, from: 3 }), 'die_blast_back')
  assert.equal(chooseDeath({ ...f, force: 5, from: 1.6 }), 'die_blast_left')
  assert.equal(chooseDeath({ ...f, force: 3 }), 'die_gut')
  assert.equal(chooseDeath({ ...f, force: 1.7, from: 3 }), 'die_stab')
  assert.equal(chooseDeath({ ...f, part: 'leg', chance: 0.1 }), 'die_leg_left')
  assert.equal(chooseDeath({ ...f, crouch: 1, from: 3 }), 'die_crouch')
})

test('a body on stairs lies along them and a flat place costs nothing', () => {
  const level = slopeAt(() => 0, new Vector3())
  assert.equal(level, null)
  const stairs = (_x: number, z: number): number => Math.floor(z / 0.3) * 0.17
  const tops: number[] = []
  for (const ground of [undefined, stairs]) {
    const p = stand(3)
    const a = soldier(libs[0], p)
    kill(a, 'chest', [0, 0, 1], 2, undefined, undefined, false, ground)
    p.alive = false
    run(a, p, 6)
    const height = (b: number): number => {
      const at = a.rig.wp[b].clone().applyMatrix4(a.world)
      return at.y - (ground ? stairs(at.x, at.z) : 0)
    }
    tops.push(Math.max(...[B.head, B.hips, B.chest, B.lFoot, B.rFoot].map(height)))
    assert.ok(Math.min(...[B.head, B.hips, B.chest].map(height)) > -0.08)
    assert.ok(a.dropped?.still)
  }
  assert.ok(tops[1] < tops[0] + 0.25, tops.join(' '))
})

test('there is room to fall along stairs but not over an edge or through a wall', () => {
  const at = new Vector3(0, 2, 0)
  const clear = (_from: Vector3, length: number): number => length
  const steps = (_x: number, z: number): number => 2 + Math.floor(z / 0.3 + 0.01) * 0.2
  const solid = (from: Vector3, length: number): number =>
    from.y + 0.5 < steps(0, from.z + length) ? length / 2 : length
  for (const way of [1, -1]) assert.equal(roomAlong(steps, solid, at, [0, way], 1.9), 1.9)
  const edge = (_x: number, z: number): number => (z > 1 ? 0 : 2)
  assert.ok(Math.abs(roomAlong(edge, clear, at, [0, 1], 1.9) - 1.2) < 1e-6)
  const wall = (from: Vector3, length: number): number => Math.min(length, 0.8 - from.z)
  assert.ok(Math.abs(roomAlong(() => 2, wall, at, [0, 1], 1.9) - 0.8) < 1e-6)
  assert.ok(Math.abs(roomAlong(steps, wall, at, [0, 1], 1.9) - 0.8) < 1e-6)
})

test('a blast never turns a body by more than its cap, also beside a wall', () => {
  for (const lib of libs)
    for (const wide of [0.75, 0.6, 0.5, 0.4])
      for (const [x, z] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ]) {
        const a = soldier(lib, stand(1))
        kill(a, 'chest', [x, 0, z], 5, undefined, (_at, dx, dz, max) => (dx * x + dz * z > wide ? 0.3 : max))
        assert.ok(a.death)
        assert.ok(Math.abs(a.death.turn) <= BLAST_TURN, `${a.death.turn}`)
      }
})

test('no arm of a body on stairs stays in a step', () => {
  const stairs = (_x: number, z: number): number => Math.floor(z / 0.3) * 0.17
  for (const lib of libs)
    for (const id of [1, 2, 3, 4])
      for (const push of [1, -1]) {
        const p = stand(id)
        const a = soldier(lib, p)
        kill(a, 'chest', [0, 0, push], 2, undefined, undefined, false, stairs)
        p.alive = false
        run(a, p, 5)
        for (const b of [B.lFore, B.rFore, B.lHand, B.rHand]) {
          const at = a.rig.wp[b].clone().applyMatrix4(a.world)
          const gap = at.y - stairs(at.x, at.z)
          assert.ok(gap > 0, `${a.death?.name} ${BONES[b]} ${gap}`)
        }
      }
})

test('a weapon thrown by a blast lies on the step under it', () => {
  const stairs = (_x: number, z: number): number => Math.floor(z / 0.3) * 0.17
  for (const lib of libs)
    for (const id of [1, 2, 3, 4, 5, 6])
      for (const push of [1, -1]) {
        const p = stand(id)
        const a = soldier(lib, p)
        kill(a, 'chest', [0, 0, push], 5, undefined, undefined, false, stairs)
        p.alive = false
        run(a, p, 6)
        assert.ok(a.dropped?.still)
        const over = a.dropped.pos.y - stairs(a.dropped.pos.x, a.dropped.pos.z)
        assert.ok(over > 0 && over < 0.16, `${a.death?.name} gun ${over} over its step`)
      }
})

test('a blast throws the weapon also when a wall forces an ordinary fall', () => {
  let ordinary = 0
  for (const lib of libs)
    for (const wide of [0.6, 0.4, 0, -0.5]) {
      const p = stand(1)
      const a = soldier(lib, p)
      kill(a, 'chest', [0, 0, 1], 5, undefined, (_at, _dx, dz, max) => (dz > wide ? 0.3 : max))
      if (!a.death?.name.startsWith('die_blast')) ordinary++
      p.alive = false
      for (let i = 0; i < 240 && !a.dropped; i++) animate(a, p, 1 / 120)
      assert.ok(a.dropped && a.dropped.vel.y > 2, `${a.death?.name} ${a.dropped?.vel.y}`)
    }
  assert.ok(ordinary > 0)
})

test('somebody killed in the middle of a slide goes down without a jump and ends on the floor', () => {
  const was = new Vector3()
  const now = new Vector3()
  for (const lib of libs)
    for (const part of ['chest', 'head', 'leg'] as const)
      for (const push of [1, -1]) {
        const p = stand(2)
        const a = soldier(lib, p)
        p.low = p.crouch = 1
        walk(p, 7, 0)
        run(a, p, 0.6)
        kill(a, part, [0, 0, push], 1)
        p.alive = false
        was.copy(a.rig.wp[B.hips])
        let jump = 0
        let top = 0
        for (let i = 0; i < 480; i++) {
          animate(a, p, 1 / 120)
          now.copy(a.rig.wp[B.hips])
          jump = Math.max(jump, now.distanceTo(was))
          top = Math.max(top, now.y)
          was.copy(now)
        }
        const what = `${a.death?.name} ${part} ${push}: jump ${jump.toFixed(3)} top ${top.toFixed(2)} end ${now.y.toFixed(2)}`
        assert.ok(jump < 0.06, what)
        assert.ok(now.y > 0.03 && now.y < 0.45, what)
      }
})

test('a shot from behind on the stairs lays nearly every body on the steps and hardly ever against the shot', () => {
  const { field } = loadGround()
  const room: Room = (at, dx, dz, max) => roomIn(field, at, dx, dz, max)
  const ground: Ground = (x, z, y) => floorUnder(field, x, z, y)
  let all = 0
  let against = 0
  let hanging = 0
  for (const lib of libs)
    for (let step = 0; step < 17; step++)
      for (const z of [4.2, 4.5, 4.8])
        for (let id = 1; id <= 6; id++) {
          const p = stand(id)
          const x = 24.8 + step * 0.2
          p.pos = [x, floorAt(field, x, z, 3), z]
          p.yaw = -Math.PI / 2
          const a = soldier(lib, p)
          kill(a, 'chest', [1, 0, 0], 1, undefined, room, false, ground)
          p.alive = false
          run(a, p, 2.5)
          all++
          const hips = a.rig.wp[B.hips].clone().applyMatrix4(a.world)
          if (hips.y - floorUnder(field, hips.x, hips.z, p.pos[1] + (x - hips.x) * 0.65) > 0.8) hanging++
          if (a.rig.wp[B.head].clone().applyMatrix4(a.world).x < x - 0.3) against++
        }
  assert.ok(against / all < 0.03, `${against} of ${all} against the shot`)
  assert.ok(hanging / all < 0.005, `${hanging} of ${all} in the air`)
})

test('a heavy tool lets the weapon drop, only a blast throws it', () => {
  for (const lib of libs)
    for (let id = 1; id <= 8; id++) {
      const p = stand(id)
      const a = soldier(lib, p)
      kill(a, 'chest', [0, 0, 1], 4.5)
      p.alive = false
      for (let i = 0; i < 240 && !a.dropped; i++) animate(a, p, 1 / 120)
      assert.ok(a.dropped && a.dropped.vel.y < 1, `${a.death?.name} ${a.dropped?.vel.y}`)
    }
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
    for (const weapon of ['carbine', 'repeater', 'sniper', 'pistol'] as const) {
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

  for (const weapon of [1, 2] as const)
    test(`${tag} a slide goes down and up again without a jump and stays above the ground with gun ${weapon}`, () => {
      const p = stand(weapon)
      const a = soldier(lib, p)
      walk(p, 7, 0)
      run(a, p, 0.8)
      const last = a.rig.wp.map((v) => v.clone().applyMatrix4(a.world))
      const now = new Vector3()
      const from = new Vector3()
      let worst = 0
      let deep = 1
      let where = ''
      let lowest = 2
      const carried = 7 / 60
      const watch = (): void => {
        for (let i = 0; i < COUNT; i++) {
          now.copy(a.rig.wp[i]).applyMatrix4(a.world)
          const d = Math.max(0, now.distanceTo(last[i]) - carried)
          if (d > worst) {
            worst = d
            where = BONES[i]
          }
          deep = Math.min(deep, now.y)
          last[i].copy(now)
        }
        from.copy(a.rig.wp[B.head]).applyMatrix4(a.world)
        lowest = Math.min(lowest, from.y)
      }
      for (let i = 0; i < 8; i++) {
        p.low = Math.min(1, (i + 1) / 7)
        p.crouch = p.low
        run(a, p, 1 / 60, watch)
      }
      run(a, p, 0.6, watch)
      for (let i = 0; i < 10; i++) {
        p.low = Math.max(0, 1 - (i + 1) / 9)
        p.crouch = p.low
        run(a, p, 1 / 60, watch)
      }
      run(a, p, 0.6, watch)
      assert.ok(lowest < 1 && lowest > 0.6, `head down to ${lowest.toFixed(2)} m`)
      assert.ok(deep > -0.01, `${deep.toFixed(3)} m`)
      assert.ok(worst < 0.24, `${where} moved ${worst.toFixed(3)} m in one frame`)
    })

  test(`${tag} a slide bends no wrist further than a standing aim does`, () => {
    const bent = (p: SoldierPose): number => {
      const a = soldier(lib, p)
      run(a, p, 0.7)
      const arm = a.rig.wq[B.rFore].clone().invert().multiply(a.rig.wq[B.rHand])
      const along = a.rig.offset[B.rHand].clone().normalize()
      return along.angleTo(along.clone().applyQuaternion(arm))
    }
    const aiming = stand(1)
    aiming.aim = 1
    const sliding = stand(1)
    walk(sliding, 7, 0)
    sliding.low = sliding.crouch = 1
    assert.ok(bent(sliding) < bent(aiming) + 0.1)
  })

  test(`${tag} a long coat does not lift a sliding body off the ground`, () => {
    const p = stand(1)
    const coat = { bone: B.hips, at: new Vector3(0, -0.7, 0) }
    const a = soldier(lib, p, { ...body, probes: [...body.probes, coat] })
    walk(p, 7, 0)
    p.low = p.crouch = 1
    run(a, p, 0.5)
    assert.ok(a.rig.wp[B.hips].y < 0.22, `${a.rig.wp[B.hips].y.toFixed(2)} m`)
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

  test(`${tag} no arm of a fallen body stays in the ground`, () => {
    for (const name of m.clips.keys()) {
      if (!name.startsWith('die_') || name.includes('@')) continue
      const p = stand(4)
      const a = soldier(lib, p)
      kill(a, 'chest', [0, 0, 1], 1, name as DeathName)
      p.alive = false
      run(a, p, 4)
      for (const b of [B.lFore, B.rFore, B.lHand, B.rHand]) assert.ok(a.rig.wp[b].y > -0.03, `${name} ${BONES[b]}`)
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

interface Accessor {
  bufferView: number
  byteOffset?: number
  componentType: 5121 | 5123 | 5125 | 5126
  count: number
  type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4'
}
interface Mesh {
  materials: { name: string }[]
  accessors: Accessor[]
  bufferViews: { byteOffset?: number; byteStride?: number }[]
  meshes: { primitives: { material: number; indices: number; attributes: Record<string, number> }[] }[]
}

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }

function geometryOf(kind: string): BufferGeometry {
  const raw = readFileSync(`public/soldiers/${kind}.glb`)
  const d = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()) as Mesh
  const base = 28 + raw.readUInt32LE(12)
  const read = (i: number): BufferAttribute => {
    const a = d.accessors[i]
    const view = d.bufferViews[a.bufferView]
    const size = WIDTH[a.type]
    const bytesEach = a.componentType === 5121 ? 1 : a.componentType === 5123 ? 2 : 4
    const step = view.byteStride ?? size * bytesEach
    const out = new Float32Array(a.count * size)
    for (let k = 0; k < out.length; k++) {
      const at =
        base + (view.byteOffset ?? 0) + (a.byteOffset ?? 0) + Math.floor(k / size) * step + (k % size) * bytesEach
      if (a.componentType === 5126) out[k] = raw.readFloatLE(at)
      else if (a.componentType === 5125) out[k] = raw.readUInt32LE(at)
      else out[k] = a.componentType === 5123 ? raw.readUInt16LE(at) : raw.readUInt8(at)
    }
    return new BufferAttribute(out, size)
  }
  const all = d.meshes.flatMap((m) => m.primitives)
  const prim = all.find((x) => d.materials[x.material].name === 'body')
  assert.ok(prim)
  const g = new BufferGeometry()
  const names = {
    POSITION: 'position',
    NORMAL: 'normal',
    TEXCOORD_0: 'uv',
    JOINTS_0: 'skinIndex',
    WEIGHTS_0: 'skinWeight',
  }
  for (const [from, to] of Object.entries(names)) g.setAttribute(to, read(prim.attributes[from]))
  const weight = g.getAttribute('skinWeight')
  const full = weight.getX(0) + weight.getY(0) + weight.getZ(0) + weight.getW(0)
  for (let i = 0; i < weight.array.length; i++) weight.array[i] /= full
  g.setIndex(Array.from(read(prim.indices).array))
  return g
}

const faces = (g: BufferGeometry): number => (g.getIndex()?.count ?? 0) / 3

function sound(g: BufferGeometry, name: string): void {
  const count = g.getAttribute('position').count
  for (const [n, a] of Object.entries(g.attributes)) assert.ok(a.array.every(Number.isFinite), `${name} ${n}`)
  const index = g.getIndex()
  assert.ok(index)
  assert.ok(
    Array.from(index.array).every((i) => i < count),
    `${name} index`,
  )
  const w = g.getAttribute('skinWeight')
  for (let i = 0; i < count; i += 7)
    assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 0.02, `${name} weights of ${i}`)
}

function openEdge(g: BufferGeometry): number {
  const pos = g.getAttribute('position')
  const index = g.getIndex()
  assert.ok(index)
  const key = (i: number): string => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => Math.round(v * 5e3)).join()
  const uses = new Map<string, { n: number; long: number }>()
  const a = new Vector3()
  const b = new Vector3()
  for (let t = 0; t < index.count; t += 3)
    for (const k of [0, 1, 2]) {
      const [i, j] = [index.getX(t + k), index.getX(t + ((k + 1) % 3))]
      const name = [key(i), key(j)].sort().join('|')
      const long = a.fromBufferAttribute(pos, i).distanceTo(b.fromBufferAttribute(pos, j))
      uses.set(name, { n: (uses.get(name)?.n ?? 0) + 1, long })
    }
  return [...uses.values()].reduce((sum, e) => sum + (e.n === 1 ? e.long : 0), 0)
}

test('the round close-up body has no new gaps and the far body is light', () => {
  for (const kind of ['rifleman', 'marksman']) {
    const g = geometryOf(kind)
    const fine = refine(g, (a, b) => a.y > 1.3 && a.distanceTo(b) > 0.02, 2)
    const far = thin(g, 0.03)
    for (const [name, x] of Object.entries({ g, fine, far })) sound(x, `${kind} ${name}`)
    const up = far.getAttribute('normal')
    for (let i = 0; i < up.count; i++) {
      const long = Math.hypot(up.getX(i), up.getY(i), up.getZ(i))
      assert.ok(Math.abs(long - 1) < 1e-3, `${kind} far normal ${i} is ${long} long`)
    }
    assert.ok(faces(fine) > faces(g) * 1.3, `${kind} fine ${faces(fine)}`)
    assert.ok(faces(far) < faces(g) * 0.5, `${kind} far ${faces(far)} of ${faces(g)}`)
    const [before, after] = [openEdge(g), openEdge(fine)]
    assert.ok(after < before * 1.02, `${kind} open edge ${before.toFixed(2)} m, then ${after.toFixed(2)} m`)
  }
})

test('the armour fits the body and has a lighter level', () => {
  const [near, light] = armourGeometry(geometryOf('warden'))
  sound(near, 'near')
  sound(light, 'light')
  assert.ok(faces(light) < faces(near) * 0.75, `${faces(light)} of ${faces(near)}`)
  near.computeBoundingBox()
  const box = near.boundingBox
  assert.ok(box)
  assert.ok(box.max.y > 2.2 && box.max.y < 2.35, `helmet ends at ${box.max.y}`)
  assert.ok(box.min.y > 0.1, `greaves end at ${box.min.y}`)
})

test('the force of a hit tells its cause', () => {
  assert.deepEqual([1, 1.2, 2.5, 3, 4.5, 5].map(causeOf), ['shot', 'shot', 'shot', 'saw', 'tool', 'blast'])
})

test('a regulator runs true, stops with its owner and fades like a filament', () => {
  const t = makeTicker(4)
  const [second, minute] = [t.second, t.minute]
  for (let i = 0; i < 600; i++) tick(t, true, 1 / 60)
  assert.ok(Math.abs((t.second - second) / (t.minute - minute) - 60) < 1e-6)
  const held = t.second
  let last = 1
  let worst = 0
  for (let i = 0; i < 240; i++) {
    tick(t, false, 1 / 120)
    if (i > 8) worst = Math.max(worst, last - t.light)
    last = t.light
  }
  assert.equal(t.second, held)
  assert.ok(t.light < 0.02 && worst < 0.12, `light ${t.light}, largest step ${worst}`)
})

test('a lamp that flickers from a hit does not jump when its owner dies', () => {
  const t = makeTicker(4)
  jolt(t, 1)
  tick(t, true, 1 / 240)
  const before = t.light
  assert.ok(before < 0.85, `flicker ${before}`)
  tick(t, false, 1 / 240)
  assert.ok(Math.abs(t.light - before) < 0.12, `${before} then ${t.light}`)
})

test('a body rests only once the fall, the gun and the lamp are over', () => {
  const p = stand(5)
  const a = soldier(libs[0], p)
  const clock = makeTicker(1)
  assert.equal(restsNow(a, null), false)
  kill(a, 'chest', [0, 0, 1], 2)
  p.alive = false
  run(a, p, 0.8)
  assert.equal(restsNow(a, null), false)
  run(a, p, 8)
  assert.equal(restsNow(a, null), true)
  assert.equal(restsNow(a, clock), false)
  tick(clock, false, 4)
  assert.equal(restsNow(a, clock), true)
})

test('the same fall does not come back at once', () => {
  const lib = libs[0]
  delete lib.recent
  for (let id = 0; id < 12; id++) {
    const p = stand(20 + id)
    const a = soldier(lib, p)
    kill(a, 'chest', [0, 0, 1], 1)
    const list: readonly string[] = lib.recent ?? []
    assert.ok(new Set(list.slice(-2)).size === Math.min(2, list.length), list.join(' '))
  }
})
