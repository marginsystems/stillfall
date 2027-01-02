import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { Bone, Matrix4, Quaternion, Vector3 } from 'three'
import { createMuster } from '../src/game/muster.ts'
import { CAST, factsOf, FIRST_LOOK, lookOf } from '../src/sim/cast.ts'
import { parseLevel } from '../src/sim/parse.ts'
import { createActing, follow } from '../src/view/soldiers/acts.ts'
import { hang, readChains, sway } from '../src/view/soldiers/cloth.ts'
import type { Cloth } from '../src/view/soldiers/cloth.ts'
import { makePose, parseMotion, sample } from '../src/view/soldiers/motion.ts'
import type { Motion, Pose } from '../src/view/soldiers/motion.ts'
import { fitHips, makeRig, solve } from '../src/view/soldiers/rig.ts'
import type { Rig } from '../src/view/soldiers/rig.ts'
import { B, BONES, COUNT, FINGERS } from '../src/view/soldiers/skeleton.ts'
import type { BodyAsset } from '../src/view/soldiers/looks.ts'
import { createWardrobe } from '../src/view/soldiers/wardrobe.ts'
import { openGlb } from '../tools/glb.ts'

interface Node {
  name: string
  translation?: number[]
  children?: number[]
}
interface Accessor {
  bufferView: number
  count: number
}
interface Primitive {
  attributes: Record<string, number>
  indices: number
}
interface Doc {
  asset: { copyright?: string }
  nodes: Node[]
  skins: { joints: number[] }[]
  accessors: Accessor[]
  bufferViews: { byteOffset: number; byteLength: number }[]
  meshes: { name: string; primitives: Primitive[] }[]
  scenes: { nodes: number[]; extras: Record<string, unknown> }[]
}

interface Body {
  doc: Doc
  bin: Buffer
  rest: Vector3[]
  names: string[]
}
interface Dressed {
  cloth: Cloth
  rig: Rig
  pose: Pose
}

const BARE = CAST.filter((c) => c.id !== FIRST_LOOK).map((c) => c.id)
const WIND = new Vector3(3, 0, 2)
const CALM = new Vector3()

function read(id: string): Body {
  const { doc, bin } = openGlb<Doc>(readFileSync(`public/cast/${id}.glb`))
  const at = new Map<number, Vector3>()
  const visit = (i: number, up: Vector3): void => {
    const p = new Vector3().fromArray(doc.nodes[i].translation ?? [0, 0, 0]).add(up)
    at.set(i, p)
    for (const c of doc.nodes[i].children ?? []) visit(c, p)
  }
  for (const r of doc.scenes[0].nodes) visit(r, new Vector3())
  const { joints } = doc.skins[0]
  return {
    doc,
    bin,
    rest: joints.map((j) => at.get(j) ?? new Vector3()),
    names: joints.map((j) => doc.nodes[j].name),
  }
}

const slice = ({ doc, bin }: Body, accessor: number): Buffer => {
  const view = doc.bufferViews[doc.accessors[accessor].bufferView]
  return bin.subarray(view.byteOffset, view.byteOffset + view.byteLength)
}

function dressed(id: string): Dressed {
  const { doc, rest } = read(id)
  const body = rest.slice(0, COUNT)
  const rig = makeRig(body, body)
  const pose = makePose()
  pose.hips.copy(body[B.hips])
  solve(rig, pose)
  const bones = body.map(() => new Bone())
  const [cloth] = hang(readChains(doc.scenes[0].extras.cloth), bones, body)
  return { cloth, rig, pose }
}

const bare = (): Promise<{ body: BodyAsset; small: [] }> => Promise.resolve({ body: {} as BodyAsset, small: [] })
const show = (): Motion => {
  const b = readFileSync('public/cast/show.bin')
  return parseMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}
const length = (c: Cloth, i: number, j: number): number => c.at[i][j].distanceTo(c.at[i][j - 1])
const wanted = (c: Cloth, i: number, j: number): number => c.chains[i].joints[j].distanceTo(c.chains[i].joints[j - 1])

test('the cast starts with one character for everybody and opens the others level by level', () => {
  assert.equal(factsOf(FIRST_LOOK).level, 1)
  assert.equal(new Set(CAST.map((c) => c.id)).size, CAST.length)
  for (let i = 1; i < CAST.length; i++) assert.ok(CAST[i].level > CAST[i - 1].level, `${CAST[i].id} opens too early`)
  for (const c of CAST)
    assert.ok(c.name.length <= 9 && c.year > 999 && c.year < 10000, `${c.id} does not fit the boards`)
  assert.equal(lookOf('diver'), 'diver')
  for (const odd of ['nobody', '', null, 7, {}]) assert.equal(lookOf(odd), null)
})

test('every character stands on the shared skeleton at a human size, with three levels of detail', () => {
  for (const id of BARE) {
    const file = read(id)
    assert.deepEqual(file.names.slice(0, COUNT + FINGERS.length), [...BONES, ...FINGERS], id)
    const head = file.rest[B.head].y
    assert.ok(head > 1.5 && head < 1.75, `${id} has its head at ${head}`)
    const arm = file.rest[B.lArm].distanceTo(file.rest[B.lFore]) + file.rest[B.lFore].distanceTo(file.rest[B.lHand])
    assert.ok(arm > 0.46 && arm < 0.62, `${id} has arms of ${arm}`)
    for (const [l, r] of [
      [B.lArm, B.rArm],
      [B.lThigh, B.rThigh],
    ])
      assert.ok(file.rest[l].x > 0 && file.rest[r].x < 0, `${id} has its sides mixed up`)
    const bodies = file.doc.meshes.filter((m) => m.name.startsWith('body'))
    const [near, mid, far] = bodies.map((m) => file.doc.accessors[m.primitives[0].indices].count / 3)
    assert.ok(near > 24000 && near < 52000, `${id} has ${near} triangles up close`)
    assert.ok(mid < 25000 && mid < near, `${id} has ${mid} triangles further off`)
    assert.ok(far < 11000 && far < mid, `${id} has ${far} triangles far away`)
    assert.match(file.doc.asset.copyright ?? '', /CC BY 4\.0, https:\/\/sketchfab\.com\//, `${id} names no source`)
  }
})

test('every corner of every character hangs on bones that exist, with its whole weight', () => {
  for (const id of BARE) {
    const file = read(id)
    for (const mesh of file.doc.meshes) {
      const { attributes } = mesh.primitives[0]
      const joints = slice(file, attributes.JOINTS_0)
      const weights = slice(file, attributes.WEIGHTS_0)
      for (let i = 0; i < joints.length; i += 4) {
        assert.equal(weights[i] + weights[i + 1] + weights[i + 2] + weights[i + 3], 255, `${id} ${mesh.name} ${i / 4}`)
        for (let k = 0; k < 4; k++) assert.ok(joints[i + k] < file.names.length, `${id} ${mesh.name} has a lost bone`)
      }
    }
  }
})

test('loose cloth brings as many bones as its lines have pieces', () => {
  for (const id of BARE) {
    const file = read(id)
    const chains = readChains(file.doc.scenes[0].extras.cloth)
    const pieces = chains.reduce((sum, c) => sum + c.joints.length - 1, 0)
    assert.equal(file.names.length, COUNT + FINGERS.length + pieces, id)
    for (const c of chains) assert.ok(c.ring < chains.length, `${id} is tied to nothing`)
  }
  for (const id of ['watchman', 'surgeon', 'aviator'] as const)
    assert.ok(readChains(read(id).doc.scenes[0].extras.cloth).length > 8, `${id} has stiff clothes`)
})

test('cloth keeps its length, stays off the floor and comes to rest', () => {
  for (const id of ['watchman', 'surgeon', 'aviator'] as const) {
    const { cloth, rig } = dressed(id)
    const root = new Matrix4()
    for (let i = 0; i < 240; i++) {
      root.makeTranslation(0, 0, Math.min(i, 120) * 0.07)
      sway(cloth, rig, root, 1 / 60, WIND, 0)
    }
    for (let i = 0; i < 420; i++) sway(cloth, rig, root, 1 / 60, CALM, 0)
    cloth.chains.forEach((c, i) => {
      for (let j = 1; j < c.joints.length; j++) {
        const off = length(cloth, i, j) / wanted(cloth, i, j)
        assert.ok(off > 0.8 && off < 1.2, `${id} line ${i} is ${off} of its length at ${j}`)
        assert.ok(cloth.at[i][j].y > 0.02, `${id} drags through the floor`)
        assert.ok(cloth.v[i][j].length() < 0.25, `${id} never comes to rest: ${cloth.v[i][j].length()}`)
      }
    })
  }
})

test('cloth swings back when somebody starts to run, and forgets a jump across the town', () => {
  const { cloth, rig } = dressed('watchman')
  const root = new Matrix4()
  sway(cloth, rig, root, 1 / 60, CALM, 0)
  const low = (): number => {
    const ends = cloth.at.map((line) => line[line.length - 1].z - root.elements[14])
    return ends.reduce((sum, z) => sum + z, 0) / ends.length
  }
  const before = low()
  for (let i = 1; i <= 30; i++) {
    root.makeTranslation(0, 0, i * 0.08)
    sway(cloth, rig, root, 1 / 60, CALM, 0)
  }
  assert.ok(low() < before - 0.08, `the hem moved ${low() - before}`)
  root.makeTranslation(40, 0, -25)
  sway(cloth, rig, root, 1 / 60, CALM, 0)
  for (const line of cloth.at) for (const p of line) assert.ok(Math.abs(p.x - 40) < 1, 'the coat was left behind')
})

test('cloth survives stopped time, a long frame and a lying body', () => {
  const { cloth, rig, pose } = dressed('surgeon')
  const root = new Matrix4()
  for (const dt of [1 / 60, 1e-4, 2e-6, 0, 0.1, 1 / 144]) sway(cloth, rig, root, dt, WIND, 0)
  new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2).toArray(pose.q, 0)
  pose.hips.y = 0.15
  solve(rig, pose)
  for (let i = 0; i < 200; i++) sway(cloth, rig, root, 1 / 60, CALM, 0)
  for (const line of cloth.at) for (const p of line) assert.ok(Number.isFinite(p.x + p.y + p.z) && p.length() < 3)
  for (const line of cloth.bones) for (const b of line) assert.ok(Math.abs(b.quaternion.length() - 1) < 1e-3)
})

test('everybody steps in, makes a gesture and then stands without a visible seam', () => {
  const motion = show()
  for (const { id } of CAST) {
    const [enter, greet, idle, more] = ['enter', 'greet', 'idle', 'more'].map((n) => motion.clips.get(`${id}.${n}`))
    assert.ok(enter && greet && idle && more, `${id} lacks a clip`)
    assert.ok(enter.duration < 2.2, `${id} takes ${enter.duration} s to arrive`)
    assert.ok(idle.loop && idle.duration > 4, `${id} stands for ${idle.duration} s`)
    const [end, start] = [makePose(), makePose()]
    sample(motion, idle, 1 - 1e-4, end)
    sample(motion, idle, 0, start)
    assert.ok(end.hips.distanceTo(start.hips) < 0.01, `${id} jumps by ${end.hips.distanceTo(start.hips)}`)
    const rig = makeRig(read(id === FIRST_LOOK ? 'diver' : id).rest.slice(0, COUNT), motion.rest)
    for (const clip of [enter, greet, idle, more])
      for (let u = 0; u <= 1; u += 0.05) {
        sample(motion, clip, u, start)
        fitHips(start, rig, motion.rest)
        solve(rig, start)
        const sole = Math.min(rig.wp[B.lFoot].y, rig.wp[B.rFoot].y) - rig.rest[B.lFoot].y
        assert.ok(Math.abs(sole) < 0.07, `${id} has its lower foot ${sole} off the ground in ${clip.name}`)
      }
  }
})

test('a gesture follows now and then, and the first one comes round again', () => {
  const length = { enter: 1.5, greet: 5, idle: 7, more: 4 }
  const seen: string[] = []
  let act: keyof typeof length = 'enter'
  let [t, waits] = [0, 0]
  for (let i = 0; i < 60 * 40; i++) {
    t += 1 / 60
    const next = follow(act, t, length[act], waits, () => true)
    if (next === act) continue
    if (act === 'idle') waits++
    seen.push(next)
    act = next
    t = 0
  }
  assert.deepEqual(seen, ['greet', 'idle', 'more', 'idle', 'greet', 'idle', 'more', 'idle'])
  assert.equal(
    follow('enter', 1.4, 1.5, 0, () => false),
    'idle',
  )
  assert.equal(
    follow('idle', 60, 7, 0, () => false),
    'idle',
  )
})

test('no foot slides while one movement runs into the next', () => {
  const motion = show()
  for (const { id } of CAST) {
    const acting = createActing(motion, id, read(id === FIRST_LOOK ? 'diver' : id).rest.slice(0, COUNT))
    const feet = [B.lFoot, B.rFoot].map((bone) => ({ bone, was: new Vector3(), slid: 0 }))
    let most = 0
    for (let i = 0; i < 60 * 45; i++) {
      acting.step(1 / 60)
      for (const foot of feet) {
        const now = acting.rig.wp[foot.bone]
        const down = now.y < acting.rig.rest[foot.bone].y + 0.012
        const moved = Math.hypot(now.x - foot.was.x, now.z - foot.was.z)
        foot.slid = down && i > 0 ? foot.slid * 0.9 + moved : 0
        foot.was.copy(now)
        if (acting.act !== 'enter') most = Math.max(most, foot.slid)
      }
    }
    assert.ok(most < 0.03, `${id} slides by ${(most * 100).toFixed(1)} cm`)
  }
})

test('the character screen stops the town, then lets it run again', () => {
  const shown: string[] = []
  const parade = {
    show: (look: string) => void shown.push(look),
    update: () => undefined,
    clear: () => void shown.push('-'),
  }
  const level = parseLevel(JSON.parse(readFileSync('public/world/level.json', 'utf8')))
  const muster = createMuster(parade, level)
  assert.equal(muster.flow(1 / 60), 1)
  assert.equal(muster.stand, null)
  muster.enter('diver')
  let last = 1
  for (let i = 0; i < 90; i++) {
    const now = muster.flow(1 / 60)
    assert.ok(now <= last)
    last = now
  }
  assert.equal(last, 0)
  assert.ok(muster.stand)
  for (const aspect of [0.7, 1.78, 2.4]) {
    const { pos, at, fov } = muster.camera(aspect)
    const away = Math.hypot(pos[0] - muster.stand[0], pos[2] - muster.stand[2])
    assert.ok(away > 3 && away < 6 && fov > 20)
    assert.ok(Number.isFinite(at[0] + at[1] + at[2]))
  }
  muster.show('surgeon')
  muster.leave()
  for (let i = 0; i < 60; i++) last = muster.flow(1 / 60)
  assert.equal(last, 1)
  assert.deepEqual(shown, ['diver', 'surgeon', '-'])
})

test('a body that does not arrive is asked for once, and again when somebody looks at it', async (t) => {
  const warn = t.mock.method(console, 'warn', () => undefined)
  const wardrobe = createWardrobe((name) => `nowhere/${name}`)
  for (let i = 0; i < 5; i++) {
    assert.equal(wardrobe.get('diver'), null)
    await setImmediate()
  }
  assert.equal(warn.mock.callCount(), 1)
  assert.equal(await wardrobe.want('diver'), null)
  assert.equal(warn.mock.callCount(), 2)
  assert.equal(wardrobe.get(FIRST_LOOK), null)
  assert.equal(warn.mock.callCount(), 2)
})

test('whoever leaves while a body is on its way gets no big pictures afterwards', async () => {
  const grownAfter = async (leaves: boolean): Promise<number> => {
    let grown = 0
    const enlarge = (): Promise<() => void> => Promise.resolve((grown++, () => undefined))
    const wardrobe = createWardrobe(String, bare, enlarge)
    const coming = wardrobe.want('diver')
    if (leaves) wardrobe.rest()
    assert.ok(await coming)
    return grown
  }
  assert.equal(await grownAfter(false), 1)
  assert.equal(await grownAfter(true), 0)
})

test('whoever comes back at once keeps the big pictures, and gives them back at the end', async () => {
  const sizes: string[] = []
  const waits: (() => void)[] = []
  const enlarge = (): Promise<() => void> =>
    new Promise((done) => {
      waits.push(() => {
        sizes.push('big')
        done(() => void sizes.push('small'))
      })
    })
  const wardrobe = createWardrobe(String, bare, enlarge)
  const first = wardrobe.want('diver')
  await setImmediate()
  wardrobe.rest()
  const second = wardrobe.want('diver')
  await setImmediate()
  for (const arrive of waits.reverse()) arrive()
  await Promise.all([first, second])
  assert.deepEqual(sizes, ['big', 'big'])
  wardrobe.rest()
  await setImmediate()
  assert.deepEqual(sizes, ['big', 'big', 'small'])
})
