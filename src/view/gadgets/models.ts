import { Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, MeshStandardMaterial, Object3D } from 'three'
import type { HeldId } from '../../sim/kinds.ts'
import type { MarkName, PartName } from '../arms/grips.ts'
import type { Model, Part } from '../arms/model.ts'
import { BLADE_RADIUS } from './flight.ts'
import { SLOTS } from './grips.ts'
import { TOOLS } from './kit.ts'

export type Shape = Mesh<BufferGeometry, MeshStandardMaterial>
export type Scenes = Record<string, Object3D>

export function shapeOf(scene: Object3D): Shape {
  let found: Shape | null = null
  scene.traverse((o) => {
    if (!found && o instanceof Mesh) found = o as Shape
  })
  if (!found) throw Error(`${scene.name} has no mesh`)
  return found
}

export function copyOf(shape: Shape, own = false): Shape {
  const m = new Mesh(shape.geometry, own ? shape.material.clone() : shape.material)
  m.name = shape.name
  return m
}

export function sizeOf(shape: Shape): Vector3 {
  const s = shape.userData.size as number[] | undefined
  if (s) return new Vector3(s[0], s[1], s[2])
  shape.geometry.computeBoundingBox()
  return shape.geometry.boundingBox!.getSize(new Vector3())
}

function model(id: HeldId, root: Group, parts: Map<PartName, Part>, marks: Map<string, Vector3>): Model {
  return {
    id,
    root,
    parts,
    mark: (name: MarkName) => marks.get(name) ?? new Vector3(),
    line: { x: 0, y: 0, z: 0, tip: 0 },
    apply() {},
  }
}

export const THIN = 0.6

export interface Ripper {
  model: Model
  marks: Map<string, Vector3>
  live: Shape
  head: Group
  cant: number
  tilt: number
  spare: number
  stack: Shape[]
  gear: Shape
  pitch: number
  dial(turns: number): void
}

function pointer(hand: Object3D, way: readonly number[]): (turns: number) => void {
  const z = new Vector3(way[0], way[1], way[2]).normalize()
  const x = new Vector3(0, 1, 0).cross(z).normalize()
  const rest = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z))
  const axis = new Vector3(0, 0, 1)
  const spin = new Quaternion()
  const turn = (turns: number): void => {
    hand.quaternion.copy(rest).multiply(spin.setFromAxisAngle(axis, -turns * 2 * Math.PI))
  }
  turn(0)
  return turn
}

export function buildRipper(scenes: Scenes): Ripper {
  const gun = scenes.ripper.getObjectByName('gun')
  if (!gun) throw Error('ripper.glb has no gun node')
  const held = (gun.userData.held as number) / BLADE_RADIUS
  const pitch = gun.userData.pitch as number
  const root = new Group()
  root.name = 'ripper'
  const parts = new Map<PartName, Part>()
  const marks = new Map<string, Vector3>()
  for (const c of gun.children.slice()) {
    if (c instanceof Mesh) {
      parts.set(c.name as PartName, { node: c, home: c.position.clone() })
      root.add(c)
    } else marks.set(c.name, c.position.clone())
  }
  const at = (n: string): Vector3 => marks.get(n) ?? new Vector3()
  const body = new Group()
  body.name = 'body'
  const frame = parts.get('body')!.node
  const driver = copyOf(shapeOf(scenes.driver))
  driver.position.copy(at('driver'))
  body.add(frame, driver)
  root.add(body)
  parts.set('body', { node: body, home: new Vector3() })

  const gear = copyOf(shapeOf(scenes.gear))
  gear.position.copy(at('gear'))
  gear.rotation.z = -Math.PI / 2
  gear.scale.set(1, 0.6, 1)
  root.add(gear)

  const blade = shapeOf(scenes.blade)
  const cant = gun.userData.cant as number
  const head = new Group()
  head.position.copy(at('live'))
  const tilt = gun.userData.tilt as number
  const spare = (gun.userData.spare as number) / BLADE_RADIUS
  head.rotation.set(tilt, 0, cant, 'ZYX')
  const live = copyOf(blade, true)
  live.scale.set(held, held * THIN, held)
  head.add(live)
  root.add(head)
  const mag = parts.get('mag')!.node
  const hand = mag.getObjectByName('hand')
  const ring = mag.getObjectByName('spacer')
  if (!hand || !(ring instanceof Mesh)) throw Error('ripper.glb has no dial hand or no spacer')
  ring.removeFromParent()
  const dial = pointer(hand, gun.userData.dial as number[])
  const stack: Shape[] = []
  for (let i = 0; i < 5; i++) {
    const b = copyOf(blade)
    b.scale.set(spare, spare * THIN, spare)
    b.position.y = i * pitch
    b.rotation.y = i * 0.7
    const s = new Mesh(ring.geometry as BufferGeometry, ring.material as MeshStandardMaterial)
    s.scale.set(1 / spare, 1 / (spare * THIN), 1 / spare)
    s.position.y = -pitch / (2 * spare * THIN)
    b.add(s)
    mag.add(b)
    stack.push(b)
  }
  return { model: model('carbine', root, parts, marks), marks, live, head, cant, tilt, spare, stack, gear, pitch, dial }
}

export interface Knife {
  model: Model
  root: Vector3
  tip: Vector3
}

export function buildKnife(scenes: Scenes): Knife {
  const shape = shapeOf(scenes.knife)
  const root = new Group()
  root.name = 'knife'
  const mesh = copyOf(shape, true)
  root.add(mesh)
  const parts = new Map<PartName, Part>([['body', { node: mesh, home: new Vector3() }]])
  const { root: from, tip } = shape.userData as Record<'root' | 'tip', number[]>
  return {
    model: model('sniper', root, parts, new Map()),
    root: new Vector3(from[0], from[1], from[2]),
    tip: new Vector3(tip[0], tip[1], tip[2]),
  }
}

export interface Toolbox {
  model: Model
  tools: Group[]
  centres: Vector3[]
}

export function buildToolbox(scenes: Scenes): Toolbox {
  const root = new Group()
  root.name = 'toolbox'
  const parts = new Map<PartName, Part>()
  const centres: Vector3[] = []
  const tools = TOOLS.map((t, i) => {
    const holder = new Group()
    holder.name = t.file
    const turn = new Group()
    turn.rotation.y = t.yaw
    turn.scale.setScalar(t.scale)
    const mesh = copyOf(shapeOf(scenes[t.file]), true)
    mesh.position.set(-t.grip[0], -t.grip[1], -t.grip[2])
    turn.add(mesh)
    holder.add(turn)
    root.add(holder)
    parts.set(SLOTS[i], { node: holder, home: new Vector3() })
    centres.push(mesh.position.clone().multiplyScalar(t.scale).applyEuler(turn.rotation))
    return holder
  })
  return { model: model('pistol', root, parts, new Map()), tools, centres }
}
