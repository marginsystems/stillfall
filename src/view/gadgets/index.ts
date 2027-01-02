import { Color } from 'three'
import { handShadows } from '../arms/contact.ts'
import { createLook } from '../arms/look.ts'
import type { Baked } from '../arms/reach.ts'
import { clamp, ease } from '../arms/spring.ts'
import { ARMS_LAYER, loadJson, setLayer } from '../assets.ts'
import type { LoadGadgets } from '../contract.ts'
import { loadModel, loadOwnModel } from '../models.ts'
import { createBalls } from './balls.ts'
import { createFlyers } from './flyers.ts'
import { impact, launch, slice } from './impacts.ts'
import { FILES } from './kit.ts'
import type { Scenes } from './models.ts'
import { createGadgetRig } from './rig.ts'

const STEEL = 1.7

const rooted = (path: string): string =>
  import.meta.env.BASE_URL.startsWith('./') && location.pathname.includes('/lab/') ? `../${path}` : path

export const loadGadgets: LoadGadgets = async (scene, coming) => {
  const saved = loadJson(rooted('gadgets/grips.json')).then(
    (b) => b as Baked,
    () => undefined,
  )
  const [skin, ...loaded] = await Promise.all([
    loadOwnModel(rooted('arms/arms.glb')),
    ...FILES.map((f) => loadModel(rooted(`gadgets/${f}.glb`))),
  ])
  const world = await coming
  const scenes: Scenes = {}
  FILES.forEach((f, i) => (scenes[f] = loaded[i].scene))
  const flyers = createFlyers(world, scenes)
  scene.add(flyers.group)
  const rig = createGadgetRig(skin.scene, scenes, await saved)
  const { root, camera, motion, blade } = rig
  const balls = createBalls(world, rig.lobs.shapes)
  scene.add(balls.group)

  const shadows = handShadows()
  shadows.bind(rig.reach)
  const look = createLook(shadows.uniform)
  look.sky(world.toSun, world.sunColor, world.skyColor, world.groundColor)
  camera.layers.set(ARMS_LAYER)
  world.light(root)
  setLayer(root, ARMS_LAYER)
  scene.add(root)
  root.userData.rig = rig
  root.traverse((o) => Object.assign(o, { castShadow: false, receiveShadow: true }))
  for (const held of [rig.ripper, rig.box, rig.knife, rig.lobs])
    look.dress(held.model.root, { scale: 8, detail: 1, gloss: held === rig.knife ? STEEL : 1, contact: true })
  look.dress(rig.reach.root, { contact: false, detail: 0, gloss: 0.7, scale: 1 })

  const seen = new Color()
  let lit = false
  return {
    root,
    camera,
    hold(state, frame) {
      const dt = clamp(frame.dt || 0, 0, 0.1)
      look.flash.value = ease(look.flash.value, 0, 18, dt)
      lit = rig.update(state, dt, frame.camera) && lit
      if (!root.visible) return
      world.ambient(root.position, seen)
      const roof = clamp(world.shelter(root.position) || 0, 0, 1)
      const k = lit && !rig.fresh ? dt : 10
      look.ambient.lerp(seen, 1 - Math.exp(-6 * k))
      look.shelter.value = ease(look.shelter.value, roof, 6, k)
      look.wet.value = ease(look.wet.value, 0.8 - 0.5 * roof, 1, k)
      lit = true
      shadows.frame(camera.matrixWorldInverse, true)
    },
    fire(kind, variant, at, dir) {
      motion.fire(kind, variant)
      if (kind !== 'saw') return
      look.flash.value = 1.6
      launch(flyers.fx, at, dir)
    },
    strike: (blow) => blade.strike(blow),
    cut(at, normal, dir, surface, power, own) {
      if (own) blade.bite(power)
      slice(flyers.fx, at, normal, dir, surface)
    },
    kick: (out) =>
      out.set(
        motion.kick.pitch + blade.kick.pitch,
        motion.kick.yaw + blade.kick.yaw,
        motion.kick.roll + blade.kick.roll,
      ),
    muzzle: (out) => rig.muzzle(out),
    clank: (kind, variant, at, normal, dir, surface, power) =>
      impact(flyers.fx, kind, variant, at, normal, dir, surface, power),
    fly: (list, frame) => flyers.update(list, frame),
    lobs: (list, frame) => balls.update(list, frame),
    clear() {
      flyers.clear()
      balls.clear()
      rig.reset()
    },
  }
}
