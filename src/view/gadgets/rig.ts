import { Euler, Group, PerspectiveCamera, Vector3 } from 'three'
import type { Object3D } from 'three'
import type { GadgetId, HeldId } from '../../sim/kinds.ts'
import { createAway } from '../arms/away.ts'
import type { Fitted } from '../arms/hand/fitting.ts'
import { createHeading } from '../arms/heading.ts'
import { reproject } from '../arms/project.ts'
import { createReach } from '../arms/reach.ts'
import type { Baked, Reach, Stance } from '../arms/reach.ts'
import { clamp, lerp, smooth } from '../arms/spring.ts'
import type { Key } from '../arms/track.ts'
import type { GadgetState } from '../contract.ts'
import { HELD_SCALE } from './flight.ts'
import { SAW_GRIPS, takeOf, TOOL_GRIPS } from './grips.ts'
import { TOOLS } from './kit.ts'
import { buildRipper, buildToolbox, THIN } from './models.ts'
import type { Ripper, Scenes, Toolbox } from './models.ts'
import { createGadgetMotion } from './motion.ts'
import type { GadgetMotion } from './motion.ts'
import { fed, FEED_FROM, FEED_TO, LET_GO, SWAP_AT, THROW_HAND, THROW_TIME } from './moves.ts'

const FOV = 52
const DIAL_GEAR = 5
const PUT_AWAY = { saw: 0.34, tools: 0.2 }
const SAW_CARRY: Stance['carry'] = {
  left: [-0.06, -0.38, -0.28],
  right: [0.2, -0.38, 0.05],
  out: { left: 0.1, right: 0.35 },
  aim: { left: [-0.24, -0.38, -0.3], right: [0.15, -0.5, -0.05] },
}

export interface GadgetRig {
  root: Group
  camera: PerspectiveCamera
  reach: Reach
  motion: GadgetMotion
  ripper: Ripper
  box: Toolbox
  fitted: Record<string, Fitted>
  update(state: GadgetState, dt: number, eye: PerspectiveCamera): boolean
  muzzle(out: Vector3): Vector3
  reset(): void
}

export function createGadgetRig(skin: Object3D, scenes: Scenes, baked?: Baked): GadgetRig {
  const root = new Group()
  root.name = 'gadgets'
  const camera = new PerspectiveCamera(FOV, 16 / 9, 0.01, 20)
  const reach = createReach(skin)
  const motion = createGadgetMotion()
  const heading = createHeading()
  const away = createAway()
  const ripper = buildRipper(scenes)
  const box = buildToolbox(scenes)
  const fitted: Record<string, Fitted> = {}
  for (const [k, f] of Object.entries(reach.add(ripper.model, SAW_GRIPS, baked))) fitted[`saw ${k}`] = f
  for (const [k, f] of Object.entries(reach.add(box.model, TOOL_GRIPS, baked))) fitted[`tools ${k}`] = f
  const holds: Key[][] = TOOLS.map((_, i) => [{ t: 0, take: takeOf(i) }])
  const throws: Key[][] = TOOLS.map((_, i) => THROW_HAND.map((k) => ({ ...k, take: takeOf(i) })))
  root.add(ripper.model.root, box.model.root, reach.root)
  root.traverse((o) => (o.frustumCulled = false))
  root.visible = false

  const parts = ripper.model.parts
  const mag = parts.get('mag')!,
    lever = parts.get('bolt')!,
    ram = parts.get('shroud')!
  const liveAt = ripper.marks.get('live')!.clone()
  const muzzleAt = ripper.marks.get('muzzle')!.clone()
  const from = new Vector3()
  const turn = new Euler(0, 0, 0, 'YXZ')
  let eye = camera
  let stale = true
  let shown: GadgetId | null = null
  let held: GadgetId | null = null

  function work(): void {
    const { pose, since } = motion
    const o = pose.mag
    mag.node.position.set(mag.home.x + o[0], mag.home.y + o[1], mag.home.z + o[2])
    mag.node.rotation.set(o[3], o[4], o[5])
    lever.node.position.z = lever.home.z + pose.slide * 0.07
    const kick = since < 0.3 ? Math.sin(clamp(since / 0.3, 0, 1) * Math.PI) : 0
    ram.node.position.z = ram.home.z - kick * 0.05
    const f = fed(since)
    const feeding = since >= FEED_FROM && since < FEED_TO
    const head = ripper.head
    head.visible = motion.jaws
    from.copy(mag.home)
    head.position.lerpVectors(from, liveAt, feeding ? f : 1)
    head.rotation.set(ripper.tilt * (feeding ? f : 1), 0, ripper.cant * (feeding ? f : 1), 'ZYX')
    const wide = lerp(ripper.spare, HELD_SCALE, feeding ? f : 1)
    ripper.live.scale.set(wide, wide * THIN, wide)
    if (feeding) head.position.y += Math.sin(f * Math.PI) * 0.03
    ripper.live.rotation.y = motion.spin
    ripper.stack.forEach((b, i) => {
      b.visible = i < motion.stack
      b.position.y = (i + (feeding ? 1 - f : 0)) * ripper.pitch
    })
    ripper.gear.rotation.y = motion.spin * 0.5
    ripper.dial(motion.spin / (2 * Math.PI * DIAL_GEAR))
  }

  function follow(view: PerspectiveCamera): void {
    view.updateMatrixWorld()
    for (const o of [root, camera]) {
      view.getWorldPosition(o.position)
      view.getWorldQuaternion(o.quaternion)
    }
    camera.updateMatrixWorld()
  }

  function hold(dt: number, id: HeldId, stance: Stance, both: boolean): true {
    reach.frame(dt, id, stance)
    root.updateMatrixWorld(true)
    reach.watch.place(camera.matrixWorldInverse, both)
    return true
  }

  return {
    root,
    camera,
    reach,
    motion,
    ripper,
    box,
    fitted,
    reset() {
      motion.reset()
      heading.reset()
      stale = true
    },
    muzzle(out) {
      if (motion.kind === 'saw') out.copy(muzzleAt).applyMatrix4(ripper.model.root.matrix)
      else out.copy(box.centres[motion.tool]).applyMatrix4(box.model.root.matrix)
      if (out.z > -0.2) out.z = -0.2
      return reproject(out, camera, eye)
    },
    update(state, seconds, view) {
      eye = view
      if (!state.weapon || state.hidden) {
        root.visible = false
        stale = true
        heading.reset()
        motion.kick.step(clamp(seconds || 0, 0, 0.1))
        held = null
        if (!state.weapon) shown = null
        return false
      }
      if (shown !== state.weapon) {
        if (shown !== null || motion.since > 0) motion.reset()
        shown = state.weapon
        stale = true
      }
      const dt = clamp(seconds || 0, 0, 0.1)
      follow(view)
      heading.step(root.position, root.quaternion, dt)
      motion.step({ state, dt, aspect: view.aspect, rise: heading.rise, side: heading.side })

      if (held && (held !== state.weapon || state.leave !== undefined)) {
        const last = held === 'saw' ? ripper.model : box.model
        const going = state.leave ?? state.draw / PUT_AWAY[held]
        if (away.step(last.root, going)) return hold(dt, last.id, away.stance, held === 'saw')
      }
      held = state.weapon
      const saw = motion.kind === 'saw'
      const fov = FOV * lerp(1, saw ? 1.08 : 1.04, motion.aim)
      if (camera.aspect !== eye.aspect || camera.fov !== fov) {
        camera.aspect = eye.aspect
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
      ripper.model.root.visible = saw
      box.model.root.visible = !saw
      reach.left.mesh.visible = saw
      const model = saw ? ripper.model : box.model
      const a = motion.at
      model.root.position.set(a[0], a[1], a[2])
      model.root.quaternion.setFromEuler(turn.set(a[3], a[4], a[5], saw ? 'XYZ' : 'YXZ'))
      model.root.updateMatrix()
      let right: readonly Key[] | null = motion.pose.right
      let t = motion.pose.t
      if (saw) work()
      else {
        box.tools.forEach((h, i) => {
          h.visible = motion.holding && i === motion.tool
        })
        const throwing = motion.since < THROW_TIME && state.reload < 0
        right = throwing ? throws[motion.tool] : holds[motion.tool]
        t = throwing ? motion.since : 0
      }
      root.visible = true
      const stance = {
        left: saw ? motion.pose.left : null,
        right,
        t,
        pull: motion.pull,
        aim: saw ? smooth(motion.aim) * 0.4 : 0,
        busy: motion.busy,
        fresh: motion.fresh || stale,
        ...(saw && { carry: SAW_CARRY }),
        ...(!saw && motion.since < SWAP_AT && { settle: LET_GO }),
      }
      stale = false
      return hold(dt, model.id, away.keep(stance), saw)
    },
  }
}
