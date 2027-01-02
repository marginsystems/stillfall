import { CircleGeometry, Euler, Group, Mesh, MeshBasicMaterial, PerspectiveCamera } from 'three'
import type { Object3D, Vector3 } from 'three'
import type { Fit } from '../../sim/fittings.ts'
import type { HeldId } from '../../sim/kinds.ts'
import type { ArmsState } from '../contract.ts'
import { scopeOpen } from '../scope.ts'
import { createAway } from './away.ts'
import { HELD } from './feel.ts'
import type { MarkName } from './grips.ts'
import type { Fitted } from './hand/fitting.ts'
import { createHeading } from './heading.ts'
import { assemble } from './model.ts'
import type { Model } from './model.ts'
import { createMotion } from './motion.ts'
import type { Motion } from './motion.ts'
import { beyond } from './fittings.ts'
import type { Hanger } from './optics.ts'
import { reproject } from './project.ts'
import { createReach } from './reach.ts'
import type { Baked, Reach, Stance } from './reach.ts'
import { clamp, lerp } from './spring.ts'

const ARMS_FOV = 46
const PUT_AWAY = 0.34

export interface Rig {
  root: Group
  camera: PerspectiveCamera
  reach: Reach
  motion: Motion
  models: Map<HeldId, Model>
  fitted: Partial<Record<HeldId, Record<string, Fitted>>>
  readonly shown: Model
  dress(hanger: Hanger): void
  update(state: ArmsState, dt: number, eye: PerspectiveCamera): boolean
  spot(name: MarkName, out: Vector3): Vector3
  add(id: HeldId, gun: Object3D): Model
  reset(): void
}

export function createRig(skin: Object3D, guns: readonly Object3D[], baked?: Baked): Rig {
  const root = new Group()
  root.name = 'arms'
  root.visible = false
  const camera = new PerspectiveCamera(ARMS_FOV, 16 / 9, 0.01, 20)
  const iris = new Mesh(new CircleGeometry(1, 64), new MeshBasicMaterial({ colorWrite: false }))
  iris.name = 'iris'
  iris.renderOrder = -1
  iris.frustumCulled = false
  iris.visible = false
  root.add(iris)
  const reach = createReach(skin)
  const motion = createMotion()
  const heading = createHeading()
  const away = createAway()
  const models = new Map<HeldId, Model>()
  const fitted: Rig['fitted'] = {}
  const add = (id: HeldId, gun: Object3D): Model => {
    const model = assemble(id, gun)
    fitted[id] = reach.add(model, undefined, baked)
    motion.sights[id] = model.line
    model.root.visible = false
    model.root.traverse((o) => (o.frustumCulled = false))
    models.set(id, model)
    root.add(model.root)
    return model
  }
  guns.forEach((gun, i) => add(HELD[i], gun))
  root.add(reach.root)

  let shown = models.get(motion.weapon) ?? [...models.values()][0]
  shown.root.visible = true
  let eye = camera
  let stale = true
  const turn = new Euler()
  const worn = new Map<HeldId, Fit | undefined>()
  const hangers: Hanger[] = []

  function hold(dt: number, id: HeldId, stance: Stance): true {
    reach.frame(dt, id, stance)
    root.updateMatrixWorld(true)
    reach.watch.place(camera.matrixWorldInverse, true)
    return true
  }

  function wear(model: Model, fit: Fit | undefined): void {
    if (worn.get(model.id) === fit) return
    worn.set(model.id, fit)
    motion.sights[model.id] = model.line
    reach.support(model.id, fit?.grip ? 'grip' : 'gun')
    for (const hanger of hangers) {
      const line = hanger.hang(model.id, model.root, fit ?? {})
      if (line) motion.sights[model.id] = line
    }
  }

  function look(model: Model, aim: number): void {
    const { scope } = motion.feel
    const open = scope ? scopeOpen(aim) : 0
    iris.visible = open > 0
    if (!scope || open === 0) return
    iris.position.copy(model.mark('sight'))
    iris.position.z -= scope.deep
    iris.position.applyMatrix4(model.root.matrix)
    iris.quaternion.copy(model.root.quaternion)
    iris.scale.setScalar(scope.glass * open)
  }

  const rig: Rig = {
    root,
    camera,
    reach,
    motion,
    models,
    fitted,
    add,
    dress(hanger) {
      hangers.push(hanger)
      worn.clear()
    },
    get shown() {
      return shown
    },
    reset() {
      motion.reset()
      heading.reset()
    },
    spot(name, out) {
      out.copy(shown.mark(name))
      if (name === 'muzzle') out.z -= beyond(worn.get(shown.id))
      out.applyMatrix4(shown.root.matrix)
      return reproject(out, camera, eye)
    },
    update(state, seconds, view) {
      eye = view
      eye.updateMatrixWorld()
      eye.matrixWorld.decompose(root.position, root.quaternion, root.scale)
      root.scale.set(1, 1, 1)
      camera.position.copy(root.position)
      camera.quaternion.copy(root.quaternion)
      camera.updateMatrixWorld()

      const dt = clamp(seconds || 0, 0, 0.1)
      heading.step(root.position, root.quaternion, dt)
      motion.step({
        state,
        dt,
        yaw: state.turnX || 0,
        pitch: state.turnY || 0,
        rise: heading.rise,
        side: heading.side,
        aspect: eye.aspect,
      })

      const model = models.get(motion.weapon)!
      const changed = model !== shown
      const going = state.leave ?? (changed ? state.draw / PUT_AWAY : 1)
      if (going < 1 && !stale && !state.hidden && away.step(shown.root, going)) {
        root.visible = true
        iris.visible = false
        return hold(dt, shown.id, away.stance)
      }
      if (changed) {
        shown.root.visible = false
        model.root.visible = true
        shown = model
      }
      wear(model, state.fit)
      const fov = ARMS_FOV * lerp(1, motion.feel.zoom, motion.aim)
      if (camera.aspect !== eye.aspect || camera.fov !== fov) {
        camera.aspect = eye.aspect
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
      const o = motion.at
      model.root.position.set(o[0], o[1], o[2])
      model.root.quaternion.setFromEuler(turn.set(o[3], o[4], o[5]))
      model.root.scale.set(motion.trim[0], motion.trim[0], motion.trim[1])
      model.apply(motion)
      model.root.updateMatrix()
      look(model, state.aim)
      root.visible = !state.hidden && !motion.scoped
      if (!root.visible) {
        stale = true
        heading.reset()
        return false
      }
      const stance = {
        left: motion.pose.left,
        right: motion.pose.right,
        t: motion.pose.t,
        pull: motion.pull,
        aim: motion.aim,
        busy: motion.busy,
        fresh: motion.fresh || stale || changed,
      }
      stale = false
      return hold(dt, model.id, away.keep(stance))
    },
  }
  return rig
}
