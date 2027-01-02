import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  Bone,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Skeleton,
  Texture,
  Vector3,
} from 'three'
import type { WorldView } from '../src/view/contract.ts'
import { makeTicker } from '../src/view/soldiers/clock.ts'
import { disposeHolder, makeFigure, onceMoved, SHADE } from '../src/view/soldiers/looks.ts'
import type { BodyAsset } from '../src/view/soldiers/looks.ts'
import { createRegulators } from '../src/view/soldiers/regulators.ts'
import { COUNT, FINGERS } from '../src/view/soldiers/skeleton.ts'
import { createSteam } from '../src/view/soldiers/steam.ts'
import { makeRig } from '../src/view/soldiers/rig.ts'
import type { Animator } from '../src/view/soldiers/animator.ts'

test('a skeleton is worked out once after it moved, however many passes ask', () => {
  const hips = new Bone()
  const spine = new Bone()
  hips.add(spine)
  const skeleton = new Skeleton([hips, spine], [new Matrix4(), new Matrix4()])
  let sent = 0
  const plain = skeleton.update.bind(skeleton)
  skeleton.update = () => {
    sent++
    plain()
  }
  onceMoved(skeleton, hips)
  const pass = (): number => {
    skeleton.update()
    return skeleton.boneMatrices[16 + 13]
  }
  spine.position.y = 2
  hips.updateMatrixWorld()
  assert.deepEqual([pass(), pass(), pass(), sent], [2, 2, 2, 1])
  hips.position.y = 1
  hips.updateMatrixWorld()
  assert.deepEqual([pass(), pass(), sent], [3, 3, 2])
})

function stubBodyAsset(): BodyAsset {
  const rest = Array.from({ length: COUNT }, (_, i) => new Vector3(0, i * 0.05, 0))
  const g = new BufferGeometry()
  const mat = (name: string): MeshStandardMaterial => {
    const m = new MeshStandardMaterial()
    m.name = name
    return m
  }
  const piece = (name: string) => ({ name, geometry: g, levels: [g, g, g], material: mat(name) })
  return {
    kind: 'warden',
    build: { rest, probes: [], head: new Vector3(0, 1.7, 0), pack: new Vector3(0, 1.3, -0.2), pace: 0.6, heft: 0.35 },
    pieces: [piece('body'), piece('tanks'), piece('coolant'), piece('lens')],
    inverses: Array.from({ length: COUNT + FINGERS.length }, () => new Matrix4()),
    fingerAt: FINGERS.map(() => new Vector3()),
    palm: [new Vector3(), new Vector3()],
    skins: [null, null],
    cape: [],
    looks: new Map(),
  }
}

test('figures share static body materials per team and disposeHolder frees only owned and bore depth materials', () => {
  const asset = stubBodyAsset()
  const a = makeFigure(asset, 1)
  const b = makeFigure(asset, 1)
  const byName = (fig: typeof a, name: string) => {
    const m = fig.meshes.find((x) => x.name === name)
    assert.ok(m)
    return m
  }
  assert.equal(byName(a, 'body').material, byName(b, 'body').material)
  assert.equal(byName(a, 'tanks').material, byName(b, 'tanks').material)
  assert.notEqual(byName(a, 'coolant').material, byName(b, 'coolant').material)
  assert.notEqual(byName(a, 'lens').material, byName(b, 'lens').material)

  const disposed: string[] = []
  const track = (m: MeshStandardMaterial | MeshDepthMaterial, label: string): void => {
    m.addEventListener('dispose', () => disposed.push(label))
  }
  track(byName(a, 'body').material as MeshStandardMaterial, 'shared-body')
  track(byName(a, 'tanks').material as MeshStandardMaterial, 'shared-tanks')
  track(byName(a, 'coolant').material as MeshStandardMaterial, 'a-coolant')
  track(byName(a, 'lens').material as MeshStandardMaterial, 'a-lens')
  track(SHADE, 'shared-shade')

  const gunMat = new MeshStandardMaterial()
  gunMat.userData.shared = true
  track(gunMat, 'shared-gun')
  const holderA = new Group()
  holderA.add(a.root, new Mesh(new BufferGeometry(), gunMat))
  disposeHolder(holderA, a.skeleton)
  assert.deepEqual(disposed, ['a-coolant', 'a-lens'])

  const boreMat = (byName(b, 'body').material as MeshStandardMaterial).clone()
  boreMat.userData.shared = false
  track(boreMat, 'bore-body')
  byName(b, 'body').material = boreMat
  const boreDepth = new MeshDepthMaterial()
  track(boreDepth, 'bore-depth')
  for (const m of b.meshes) m.customDepthMaterial = boreDepth
  track(byName(b, 'coolant').material as MeshStandardMaterial, 'b-coolant')
  track(byName(b, 'lens').material as MeshStandardMaterial, 'b-lens')
  const holderB = new Group()
  holderB.add(b.root)
  disposeHolder(holderB, b.skeleton)
  assert.deepEqual(disposed, ['a-coolant', 'a-lens', 'bore-body', 'b-coolant', 'b-lens', 'bore-depth'])
})

const stubWorld: WorldView = {
  level: {
    half: 20,
    sun: [0, 1, 0],
    solids: [],
    panes: [],
    hazards: [],
    rooms: [],
    spawns: [],
    spots: [],
    puddles: [],
    lamps: [],
    opening: { at: [0, 0, 0], yaw: 0, team: 0 },
    boss: { at: [0, 0, 0], yaw: 0, team: 1 },
  },
  sun: new DirectionalLight(0xffffff, 1),
  toSun: new Vector3(0, 1, 0),
  sunColor: new Color(1, 1, 1),
  skyColor: new Color(0.5, 0.5, 0.5),
  groundColor: new Color(0.1, 0.1, 0.1),
  light: () => undefined,
  ambient: (_at, out) => out.setRGB(0.2, 0.2, 0.2),
  shelter: () => 0,
  setPane: () => undefined,
  setHazard: () => undefined,
  refine: () => Promise.resolve(),
  prepare: () => undefined,
  toggle: () => undefined,
}

test('steam and regulator batches stay hidden at zero instances and show only when populated', () => {
  const rest = Array.from({ length: COUNT }, (_, i) => new Vector3(0, i * 0.05, 0))
  const rig = makeRig(rest, rest)
  const anim = { id: 1, rig, world: new Matrix4(), at: new Vector3(), death: null } as unknown as Animator

  const steamLayer = new Group()
  const steam = createSteam(steamLayer, stubWorld)
  const steamMesh = steamLayer.children[0] as Mesh
  assert.equal(steamMesh.visible, false)
  steam.end()
  assert.equal(steamMesh.visible, false)
  steam.add(anim, 0.2)
  steam.end()
  assert.equal(steamMesh.visible, true)
  steam.clear()
  assert.equal(steamMesh.visible, false)

  const regLayer = new Group()
  const regs = createRegulators(
    regLayer,
    stubWorld,
    [
      { kind: 'rifleman', chest: [] },
      { kind: 'marksman', chest: [] },
      { kind: 'warden', chest: [] },
    ],
    new Texture(),
  )
  const batches = regLayer.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh)
  assert.equal(batches.length, 6)
  for (const b of batches) assert.equal(b.visible, false)
  regs.begin()
  regs.add('rifleman', anim, makeTicker(1), false)
  regs.end()
  assert.equal(batches.filter((b) => b.visible).length, 1)
  regs.begin()
  regs.end()
  for (const b of batches) assert.equal(b.visible, false)
})
