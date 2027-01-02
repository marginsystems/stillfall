import { Group, Vector3 } from 'three'
import type { Object3D } from 'three'
import type { HeldId } from '../../sim/kinds.ts'
import { ammo } from './ammo.ts'
import { BOLT_LIFT, BOLT_TRAVEL } from './drills/sniper.ts'
import { FEEL } from './feel.ts'
import type { MarkName, PartName } from './grips.ts'
import type { Motion, SightLine } from './motion.ts'

const PARTS: readonly PartName[] = ['body', 'bolt', 'shroud', 'mag', 'trigger', 'crowngrip']
const MARKS: readonly MarkName[] = ['sight', 'front', 'muzzle', 'eject', 'knob', 'pull', 'fore', 'hold', 'foot']

export interface Part {
  node: Object3D
  home: Vector3
}

export interface Model {
  id: HeldId
  root: Group
  parts: Map<PartName, Part>
  mark(name: MarkName): Vector3
  line: SightLine
  apply(m: Motion): void
}

export function assemble(id: HeldId, scene: Object3D): Model {
  const gun = scene.getObjectByName('gun')
  if (!gun) throw Error(`${id} has no gun node`)
  const root = new Group()
  root.name = id
  root.add(...gun.children.slice())
  const parts = new Map<PartName, Part>()
  for (const name of PARTS) {
    const node = root.getObjectByName(name)
    if (!node) continue
    const home = node.position.clone()
    node.userData.home = home
    parts.set(name, { node, home })
  }
  const grip = parts.get('crowngrip')?.node
  grip?.updateMatrixWorld()
  grip?.removeFromParent()
  const marks = new Map<string, Vector3>()
  for (const name of MARKS) {
    const node = root.getObjectByName(name)
    if (node) marks.set(name, node.position.clone())
  }
  const mark = (name: MarkName): Vector3 => marks.get(name) ?? marks.get('sight') ?? new Vector3()
  const rear = mark('sight'),
    front = marks.get('front')
  const tip = front ? -Math.atan2(front.y - rear.y, rear.z - front.z) : 0
  const turned = rear.clone().applyAxisAngle(new Vector3(1, 0, 0), tip)

  const mag = parts.get('mag'),
    bolt = parts.get('bolt'),
    shroud = parts.get('shroud'),
    trigger = parts.get('trigger')
  const rounds = root.getObjectByName('ammo')
  const split = rounds ? null : ammo(mag?.node)
  const travel = FEEL[id].action?.travel ?? BOLT_TRAVEL

  return {
    id,
    root,
    parts,
    mark,
    line: { x: turned.x, y: turned.y, z: turned.z, tip },
    apply({ pose, pull, loaded }) {
      if (mag) {
        const o = pose.mag
        mag.node.position.set(mag.home.x + o[0], mag.home.y + o[1], mag.home.z + o[2])
        mag.node.rotation.set(o[3], o[4], o[5])
      }
      if (bolt) {
        bolt.node.position.z = bolt.home.z + pose.slide * travel
        bolt.node.rotation.z = pose.lift * BOLT_LIFT
      }
      if (shroud) shroud.node.position.z = shroud.home.z + pose.slide * travel
      if (trigger) trigger.node.rotation.x = -0.22 * pull
      if (rounds) rounds.visible = loaded
      split?.show(loaded)
    },
  }
}
