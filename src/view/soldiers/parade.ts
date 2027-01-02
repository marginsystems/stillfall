import { Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, MeshStandardMaterial } from 'three'
import type { LookId } from '../../sim/cast.ts'
import type { Vec3 } from '../../sim/level.ts'
import type { Frame, Parade, WorldView } from '../contract.ts'
import { UNMIRRORED_LAYER } from '../assets.ts'
import { sway } from './cloth.ts'
import { clamp, damp, smooth } from './ease.ts'
import { disposeHolder, makeBlob, makeFigure } from './looks.ts'
import type { BodyAsset, Figure } from './looks.ts'
import { clipOf, copyPose, makePose, mixPose, sample } from './motion.ts'
import type { Clip, Motion, Pose } from './motion.ts'
import { fitHips, makeRig, solve, turnBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { B, COUNT } from './skeleton.ts'
import type { Wardrobe } from './wardrobe.ts'

interface Slung {
  geometry: BufferGeometry
  material: MeshStandardMaterial
  middle: Vector3
}

interface ParadeParts {
  layer: Group
  world: WorldView
  wardrobe: Wardrobe
  first: BodyAsset
  fingers: readonly Quaternion[]
  gun(look: LookId): Slung
  motion(): Promise<Motion>
}

interface Star {
  figure: Figure
  holder: Group
  gun: Mesh
  blob: Mesh
  rig: Rig
  pose: Pose
  shown: Pose
  from: Pose
  motion: Motion
  acts: Clip[]
  act: number
  t: number
  mix: number
  glance: number
  root: Matrix4
  sling: Vector3
}

const BLEND = 0.45
const GLANCE = 0.62
const WIDEST = 0.95
const UP = new Vector3(0, 1, 0)
const FLIP = new Quaternion().setFromAxisAngle(UP, Math.PI)
const ONE = new Vector3(1, 1, 1)
const SLANT = 0.55
const MUZZLE = new Vector3(Math.sin(SLANT), Math.cos(SLANT), 0)
const SIGHTS = new Vector3(Math.cos(SLANT), -Math.sin(SLANT), 0)
const ACROSS = new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(new Vector3().crossVectors(MUZZLE, SIGHTS), SIGHTS, MUZZLE.clone().negate()),
)
const still = new Vector3()
const v = new Vector3()
const q = new Quaternion()
const next = makePose()
const inverse = new Matrix4()

function actsOf(m: Motion, look: LookId): Clip[] {
  const own = ['enter', 'greet', 'idle'].map((n) => m.clips.get(`${look}.${n}`)).filter((c) => c !== undefined)
  return own.length ? own : [clipOf(m, 'surveyor.idle')]
}

function play(s: Star, real: number): void {
  const clip = s.acts[s.act]
  s.t += real
  const last = s.act === s.acts.length - 1
  const left = clip.duration - s.t
  if (!last && left < BLEND) {
    copyPose(s.from, s.pose)
    s.act++
    s.t = 0
    s.mix = 0
  }
  const now = s.acts[s.act]
  sample(s.motion, now, s.t / now.duration, next)
  s.mix = Math.min(1, s.mix + real / BLEND)
  copyPose(s.pose, s.from)
  mixPose(s.pose, next, smooth(0, 1, s.mix), false)
}

function glance(s: Star, frame: Frame): void {
  const { rig, shown: pose } = s
  v.copy(frame.camera.position).applyMatrix4(inverse.copy(s.root).invert()).sub(rig.wp[B.head])
  const want = Math.atan2(v.x, v.z)
  v.set(0, 0, 1).applyQuaternion(rig.wq[B.head])
  const off = clamp(want - Math.atan2(v.x, v.z), -WIDEST, WIDEST) * (s.act > 0 ? GLANCE : 0.3)
  s.glance += (off - s.glance) * damp(3, frame.real)
  turnBone(rig, pose, B.neck, q.setFromAxisAngle(UP, s.glance * 0.4))
  turnBone(rig, pose, B.head, q.setFromAxisAngle(UP, s.glance * 0.6))
}

function draw(s: Star, frame: Frame): void {
  const { rig, figure } = s
  const pose = copyPose(s.shown, s.pose)
  fitHips(pose, rig, s.motion.rest)
  solve(rig, pose)
  glance(s, frame)
  figure.bones[0].position.copy(pose.hips)
  for (let i = 0; i < COUNT; i++) figure.bones[i].quaternion.fromArray(pose.q, i * 4)
  for (const m of figure.meshes) m.boundingSphere?.center.copy(pose.hips)
  if (figure.cloth) sway(figure.cloth, rig, s.root, Math.min(frame.real, 0.05), still, s.root.elements[13])
  s.gun.quaternion.copy(rig.wq[B.chest]).multiply(ACROSS)
  s.gun.position.copy(s.sling).applyQuaternion(rig.wq[B.chest]).add(rig.wp[B.chest])
  s.gun.position.applyMatrix4(s.root)
  s.gun.quaternion.premultiply(q.setFromRotationMatrix(s.root))
  v.copy(rig.wp[B.hips]).applyMatrix4(s.root)
  s.blob.position.set(v.x, s.root.elements[13] + 0.015, v.z)
}

export function createParade(parts: ParadeParts): Parade {
  const { layer, world, wardrobe } = parts
  let star: Star | null = null
  let turn = 0

  const clear = (): void => {
    if (!star) return
    layer.remove(star.holder, star.blob)
    disposeHolder(star.holder, star.figure.skeleton)
    star = null
  }

  const enter = (body: BodyAsset, look: LookId, motion: Motion, at: Vec3, yaw: number): void => {
    clear()
    const figure = makeFigure(body, 0)
    figure.fingers.forEach((f, i) => f.quaternion.copy(parts.fingers[i]))
    figure.root.matrixAutoUpdate = false
    for (const { mesh, levels } of figure.swaps) mesh.geometry = levels[0]
    const holder = new Group()
    const { geometry, material, middle } = parts.gun(look)
    const gun = new Mesh(geometry, material)
    gun.castShadow = gun.receiveShadow = true
    holder.add(figure.root, gun)
    const root = new Matrix4().compose(new Vector3(...at), q.setFromAxisAngle(UP, yaw).multiply(FLIP), ONE)
    figure.root.matrix.copy(root)
    layer.add(holder)
    world.light(holder)
    const blob = makeBlob()
    blob.layers.set(UNMIRRORED_LAYER)
    blob.scale.set(1.15, 1, 1.15)
    layer.add(blob)
    const rig = makeRig(body.build.rest, motion.rest)
    const acts = actsOf(motion, look)
    const from = makePose()
    sample(motion, acts[0], 0, from)
    const back = Math.min(...body.build.probes.filter((p) => p.bone === B.chest).map((p) => p.at.z), -0.12)
    star = {
      figure,
      holder,
      gun,
      blob,
      rig,
      pose: makePose(),
      shown: makePose(),
      from,
      motion,
      acts,
      act: 0,
      t: 0,
      mix: 1,
      glance: 0,
      root,
      sling: new Vector3(0, 0.02, Math.min(back, body.build.pack.z) - 0.05).sub(middle.clone().applyQuaternion(ACROSS)),
    }
  }

  return {
    show(look, at, yaw) {
      const mine = ++turn
      void Promise.all([wardrobe.want(look), parts.motion()]).then(([body, motion]) => {
        if (mine !== turn) return
        enter(body ?? parts.first, body ? look : 'surveyor', motion, at, yaw)
        wardrobe.rest(look)
      })
    },
    update(frame) {
      if (!star) return
      play(star, Math.min(frame.real, 0.05))
      draw(star, frame)
    },
    clear() {
      turn++
      clear()
      wardrobe.rest()
    },
  }
}
