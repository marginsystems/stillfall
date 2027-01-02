import { Group, Mesh } from 'three'
import type { Color, IUniform, Object3D, Texture, Vector3 } from 'three'
import type { Fit, FittingId, OpticId } from '../../sim/fittings.ts'
import type { CarryId } from '../../sim/kinds.ts'
import { makeGlass } from './glass.ts'
import type { Sight } from './glass.ts'
import type { SightLine } from './motion.ts'

export interface Hanger {
  hang(arm: CarryId, root: Object3D, fit: Fit): SightLine | null
}

interface Mounted extends Sight {
  eye: number
}

type Hung = Exclude<OpticId, 'observatory'>

const MAGNIFIED = 1.56
const NAME = 'optic'

export const OPTICS: Record<Hung, Mounted> = {
  meridian: { dot: 0.0031, ring: 0, glass: 1, flat: false, eye: 0.15, tint: [0.1, 0.34, 0.5] },
  openheart: { dot: 0.0021, ring: 0.0165, glass: 1, flat: true, eye: 0.16, tint: [0.42, 0.3, 0.16] },
  regulator: { dot: 0.0019, ring: 0, glass: MAGNIFIED, flat: false, eye: 0.108, tint: [0.1, 0.3, 0.44] },
  second: { dot: 0.0032, ring: 0, glass: 1, flat: true, eye: 0.34, tint: [0.16, 0.3, 0.46] },
}

const isHung = (id: FittingId): id is Hung => id in OPTICS

export function createOptics(scene: Object3D): Hanger {
  const spot = (name: string): Vector3 | undefined => scene.getObjectByName(name)?.position
  const part = (name: string): Mesh => {
    const node = scene.getObjectByName(name)
    if (!(node instanceof Mesh)) throw Error(`the scopes have no ${name}`)
    return node.clone() as Mesh
  }

  return {
    hang(arm, root, { optic }) {
      const worn = root.getObjectByName(NAME)
      if (worn) worn.parent?.remove(worn)
      if (!optic || !isHung(optic)) return null
      const rail = root.getObjectByName('seat')?.position
      const seat = rail ?? spot(`${arm}_seat`)
      const foot = spot(`${optic}_foot`)
      const eye = spot(`${optic}_eye`)
      if (!seat || !foot || !eye) return null
      const group = new Group()
      const sight = new Group()
      sight.add(part(optic), part(`${optic}_glass`))
      sight.position.copy(seat).sub(foot)
      group.name = NAME
      group.add(sight)
      if (!rail && arm === 'carbine') group.add(part('bracket'))
      root.add(group)
      const { x, y, z } = sight.position
      return { x: x + eye.x, y: y + eye.y, z: z + eye.z, tip: 0, eye: OPTICS[optic].eye }
    },
  }
}

export function glaze(scene: Object3D, ambient: Color, town: IUniform<Texture | null>): void {
  for (const id of Object.keys(OPTICS) as Hung[]) {
    const pane = scene.getObjectByName(`${id}_glass`)
    if (!(pane instanceof Mesh)) continue
    pane.material = makeGlass(OPTICS[id], ambient, town)
    pane.renderOrder = 2
  }
}
