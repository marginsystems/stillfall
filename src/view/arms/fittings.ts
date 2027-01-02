import { Group, Vector3 } from 'three'
import type { Object3D } from 'three'
import type { Fit, FittingId } from '../../sim/fittings.ts'
import type { CarryId, HeldId, RifleId } from '../../sim/kinds.ts'
import { FRONT_GRIP } from './grips.ts'
import type { Hanger } from './optics.ts'

const FOLDED = { leaf: -Math.PI / 2, post: Math.PI / 2 }
const NAME = 'fittings'

const REACH: Partial<Record<FittingId, number>> = { brake: 0.0266, hush: 0.1222 }

export const beyond = (fit: Fit | undefined): number => (fit?.muzzle && REACH[fit.muzzle]) || 0

const isRifle = (arm: CarryId): arm is RifleId => arm in FRONT_GRIP

export function seatFrontGrip(fittings: Object3D, arm: HeldId, gun: Object3D): void {
  if (!isRifle(arm)) return
  const grip = fittings.getObjectByName('crowngrip')?.clone()
  if (!grip) throw Error('the fittings have no crowngrip')
  grip.position.set(...FRONT_GRIP[arm])
  gun.getObjectByName('gun')?.add(grip)
}

export function createFittings(scene: Object3D): Hanger {
  const part = (name: string, at: Vector3): Object3D => {
    const node = scene.getObjectByName(name)
    if (!node) throw Error(`the fittings have no ${name}`)
    const copy = node.clone()
    copy.position.copy(at)
    return copy
  }
  const holder = (parent: Object3D): Group => {
    for (const old of parent.children.filter((o) => o.name === NAME)) parent.remove(old)
    const group = new Group()
    group.name = NAME
    parent.add(group)
    return group
  }

  return {
    hang(arm, root, { optic, muzzle, grip, magazine }) {
      for (const [name, turn] of Object.entries(FOLDED)) {
        const sight = root.getObjectByName(name)
        if (sight) sight.rotation.x = optic ? turn : 0
      }
      if (!isRifle(arm)) return null
      const mark = (name: string): Vector3 => root.getObjectByName(name)?.position ?? new Vector3()
      const body = holder(root)
      if (muzzle) body.add(part(muzzle, mark('muzzle')))
      if (grip) body.add(part(grip, new Vector3(...FRONT_GRIP[arm])))
      const mag = root.getObjectByName('mag')
      if (mag) {
        const end = holder(mag)
        if (magazine)
          end.add(
            part(
              `${magazine}_${arm}`,
              mark('foot')
                .clone()
                .sub(mag.userData.home as Vector3),
            ),
          )
      }
      return null
    },
  }
}
