import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh } from 'three'
import type { BufferGeometry, IUniform, Material, MeshStandardMaterial, Texture } from 'three'
import type { Box } from './format.ts'
import { bracket, column, drumCase, fourFaces, hung, panel, rails, wallCase } from './clock-cases.ts'
import type { Finishes } from './clock-cases.ts'
import { createDrive } from './clock-drive.ts'
import { Forge } from './clock-forge.ts'
import type { Finish } from './clock-forge.ts'
import { dialShape, glassShape, handShapes } from './clock-hands.ts'
import { CLOCKS } from './clock-places.ts'
import type { ClockPlace } from './clock-places.ts'
import { dialSkin, glassSkin, handSkin } from './clock-skin.ts'

interface Setup {
  shared: Record<string, IUniform>
  body: MeshStandardMaterial
  layer: (name: string) => number
  face: Texture
  data: Texture
  groups: readonly Box[]
  zoneAt: (x: number, y: number, z: number) => number
}

interface Clocks {
  group: Group
  indoor: Map<number, Mesh>
  show(where: number, on: boolean): void
  update(real: number, slow: number): void
}

interface Face {
  clock: number
  m: Matrix4
  r: number
  where: number
}

const DEGREE = Math.PI / 180
const HOUR = 231 * DEGREE
const MINUTE = 252 * DEGREE
const SECOND = 354 * DEGREE
const LAMP = 0.95
const WAKE = 0.55

const turned = (yaw: number, x = 0, y = 0, z = 0): Matrix4 =>
  new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeTranslation(x, y, z))

function shape(g: Forge, f: Finishes, p: ClockPlace): Matrix4[] {
  const r = p.r
  const reach = p.reach ?? 1
  const both = (z: number): Matrix4[] => [turned(0, 0, 0, z), turned(Math.PI, 0, 0, z)]
  if (p.kind === 'post') {
    fourFaces(g, f, r)
    g.within([0, -reach, 0], 0, () => column(g, f, reach - 1.5 * r, r))
    return [0, 1, 2, 3].map((i) => turned((i * Math.PI) / 2, 0, 0, 1.27 * r))
  }
  if (p.kind === 'tower') {
    const z = 1.08
    for (const yaw of [0, Math.PI])
      g.within([0, 0, 0], yaw, () =>
        g.within([0, 0, z], 0, () => {
          wallCase(g, f, r, 0.3)
          rails(g, f, r, 0.3, 0.12)
        }),
      )
    return both(z)
  }
  if (p.kind === 'panel') {
    const count = p.count ?? 1
    g.within([0, 0, 0.05], 0, () => panel(g, f, count, r))
    return Array.from({ length: count }, (_, i) => turned(0, (i - (count - 1) / 2) * 2.75 * r, 0, 0.05 + 0.05 * r))
  }
  if (p.kind === 'wall') {
    const deep = 0.045 + 0.16 * r
    g.within([0, 0, deep], 0, () => wallCase(g, f, r, deep))
    return [turned(0, 0, 0, deep)]
  }
  const half = 0.36 * r
  drumCase(g, f, r, half)
  if (p.kind === 'hung') hung(g, f, r, reach)
  else bracket(g, f, r, reach)
  return both(half)
}

export function createClocks(s: Setup): Clocks {
  const finish = (layer: string, metres: number, tint: Finish['tint'], grime: number): Finish => ({
    layer: s.layer(layer),
    metres,
    tint,
    grime,
  })
  const finishes = (brass: Finish['tint']): Finishes => ({
    brass: finish('brass', 0.5, brass, 0.35),
    body: finish('enamel', 1, [0.1, 0.118, 0.115], 0.3),
    steel: finish('steel', 2, [0.55, 0.57, 0.6], 0.4),
    rust: finish('rust', 2, [0.8, 0.75, 0.7], 0.5),
  })
  const outdoors = finishes([0.86, 0.8, 0.72])
  const indoors = finishes([0.6, 0.72, 1.35])
  const forges = new Map<number, Forge>()
  const faces: Face[] = []
  CLOCKS.forEach((p, clock) => {
    const [x, y, z] = p.at
    const zone = s.zoneAt(x + Math.sin(p.yaw) * 0.3, y, z + Math.cos(p.yaw) * 0.3)
    const where =
      zone < 0 ? -1 : s.groups.findIndex((b) => x > b[0] - 0.5 && x < b[3] + 0.5 && z > b[2] - 0.5 && z < b[5] + 0.5)
    const g = forges.get(where) ?? new Forge()
    forges.set(where, g)
    g.zone = zone
    const base = new Matrix4().makeRotationY(p.yaw).setPosition(x, y, z)
    g.within([x, y, z], p.yaw, () => {
      for (const m of shape(g, zone < 0 ? outdoors : indoors, p))
        faces.push({ clock, m: base.clone().multiply(m), r: p.r, where })
    })
  })

  const group = new Group()
  group.name = 'clocks'
  const indoor = new Map<number, Mesh>()
  for (const [where, g] of forges) {
    const mesh = new Mesh(g.build(), s.body)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    if (where >= 0) indoor.set(where, mesh)
    group.add(mesh)
  }

  const hands = new InstancedBufferAttribute(new Float32Array(faces.length * 4), 4)
  const spots = new InstancedBufferAttribute(new Float32Array(faces.length * 2), 2)
  faces.forEach((f, i) => spots.setXY(i, i * 1.37, f.where < 0 ? 1 : 0))
  const scale = new Matrix4()
  const add = (g: BufferGeometry, m: Material, order: number): void => {
    g.setAttribute('aHands', hands)
    g.setAttribute('aSpot', spots)
    const mesh = new InstancedMesh(g, m, faces.length)
    faces.forEach((f, i) => mesh.setMatrixAt(i, f.m.clone().multiply(scale.makeScale(f.r, f.r, f.r))))
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.renderOrder = order
    group.add(mesh)
  }
  add(dialShape(), dialSkin(s.shared, s.face, s.data), 0)
  add(handShapes(), handSkin(s.shared), 0)
  add(glassShape(), glassSkin(s.shared), 1)

  const drive = createDrive(CLOCKS.length)
  const away = new Set<number>()
  const write = (): void => {
    const t = drive.turned
    faces.forEach((f, i) => {
      const lamp = LAMP * (0.82 + 0.18 * Math.sin(f.clock * 2.4)) * (1 + WAKE * drive.run)
      hands.setXYZW(
        i,
        HOUR + (t / 720) * DEGREE,
        MINUTE + (t / 60) * DEGREE,
        SECOND + (t + drive.second(f.clock)) * DEGREE,
        away.has(f.where) ? -1 : lamp,
      )
    })
    hands.needsUpdate = true
  }
  write()
  return {
    group,
    indoor,
    show(where, on) {
      if (on) away.delete(where)
      else away.add(where)
    },
    update(real, slow) {
      if (real <= 0) return
      drive.advance(real, slow)
      write()
    },
  }
}
