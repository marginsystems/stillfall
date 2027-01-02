import { AnimationMixer, Group, LoopOnce, Mesh, MeshStandardMaterial } from 'three'
import type { AnimationAction } from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import type { Wolf, WolfPose } from '../sim/types.ts'
import { clamp, ease } from '../sim/vec.ts'
import { blendWolf, POUNCE } from '../sim/wolves.ts'
import { rooted } from './arms/outfit.ts'
import { UNMIRRORED_LAYER } from './assets.ts'
import type { WorldView } from './contract.ts'
import { loadModel, sharpenAtOnce } from './models.ts'
import { makeBlob } from './soldiers/looks.ts'

type DrawPack = (states: readonly Wolf[], alpha: number, world: WorldView) => void
type Place = (pose?: WolfPose) => void

const start = (v: number): number => ease(clamp(v, 0, 1))

function show(action: AnimationAction, phase: number, weight: number): void {
  action.time = phase * action.getClip().duration
  action.setEffectiveWeight(weight)
}

function createWolf(root: Group, model: GLTF, world: WorldView): Place {
  const body = clone(model.scene)
  body.scale.setScalar(0.415)
  body.traverse((o) => {
    if (!(o instanceof Mesh)) return
    o.frustumCulled = false
    o.userData.changes = true
    const m: unknown = o.material
    if (!(m instanceof MeshStandardMaterial)) return
    m.userData.body = true
    for (const texture of [m.map, m.normalMap, m.roughnessMap]) if (texture) texture.anisotropy = 16
  })
  world.light(body)
  const shadow = makeBlob()
  shadow.scale.set(0.91, 1, 2.15)
  shadow.position.y = 0.01
  shadow.layers.set(UNMIRRORED_LAYER)
  const group = new Group()
  group.name = 'Blackbriar wolf'
  group.add(body, shadow)
  root.add(group)
  const mixer = new AnimationMixer(body)
  const take = (name: string): AnimationAction => {
    const clip = model.animations.find((c) => c.name === name)
    if (!clip) throw Error(`Wolf has no ${name}`)
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play()
    action.paused = action.clampWhenFinished = true
    return action
  }
  const idle = take('Idle')
  const walk = take('Walk')
  const run = take('Gallop')
  const pounce = take('Gallop_Jump')
  const fall = take('Death')
  return (p) => {
    group.visible = !!p && (p.health > 0 || p.time < 11)
    if (!group.visible || !p) return
    const down = p.health > 0 ? 0 : start(p.time / 0.1)
    const wind = p.bite / POUNCE
    const leap = start(wind * 6) * start((1 - wind) * 5)
    const move = start(p.speed / 0.87)
    const burst = start((p.speed - 1.25) / 1.4)
    const steps = (1 - down) * (1 - leap)
    show(idle, (p.time / idle.getClip().duration) % 1, steps * (1 - move))
    show(walk, p.stride % 1, steps * move * (1 - burst))
    show(run, p.stride % 1, steps * move * burst)
    show(pounce, clamp(wind, 0, 1), leap * (1 - down))
    show(fall, Math.min(p.time / fall.getClip().duration, 1), down)
    mixer.update(0)
    group.position.set(...p.pos)
    if (down) group.position.y += 0.055 * start(p.time / 0.5) - 0.7 * start(p.time - 10)
    group.rotation.y = p.yaw + Math.PI
  }
}

export async function loadWolves(root: Group): Promise<DrawPack> {
  const model = await loadModel(rooted('wildlife/wolf.glb'))
  await sharpenAtOnce('wildlife/')
  const pack: Place[] = []
  return (states, alpha, world) => {
    while (pack.length < states.length) pack.push(createWolf(root, model, world))
    pack.forEach((place, i) => {
      const wolf = states[i]
      place(wolf && blendWolf(wolf.prev, wolf, alpha))
    })
  }
}
