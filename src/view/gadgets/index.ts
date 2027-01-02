import { Color, Group, PerspectiveCamera } from 'three'
import { handShadows } from '../arms/contact.ts'
import { createLook } from '../arms/look.ts'
import type { Baked } from '../arms/reach.ts'
import { clamp, ease } from '../arms/spring.ts'
import { ARMS_LAYER, loadJson, setLayer } from '../assets.ts'
import type { Arrival, Gadgets, LoadGadgets } from '../contract.ts'
import { loadModel, loadOwnModel } from '../models.ts'
import { createBalls } from './balls.ts'
import { createFlyers } from './flyers.ts'
import { impact, launch, slice } from './impacts.ts'
import { FILES } from './kit.ts'
import type { Scenes } from './models.ts'
import { createGadgetRig } from './rig.ts'

type Hands = Omit<Gadgets, 'root' | 'bring'>

const STEEL = 1.7
const NOTHING: Omit<Hands, 'camera'> = {
  hold() {},
  fire() {},
  strike() {},
  cut() {},
  kick: (out) => out.set(0, 0, 0),
  muzzle: (out) => out,
  clank() {},
  fly() {},
  lobs() {},
  clear() {},
}

const rooted = (path: string): string =>
  import.meta.env.BASE_URL.startsWith('./') && location.pathname.includes('/lab/') ? `../${path}` : path

export const toolFile = (name: string): string => rooted(`gadgets/${name}.glb`)

export const loadGadgets: LoadGadgets = async (scene, coming, whole = false) => {
  const saved = loadJson(rooted('gadgets/grips.json')).then(
    (b) => b as Baked,
    () => undefined,
  )
  const skin = await loadOwnModel(rooted('arms/arms.glb'))
  const world = await coming
  const root = new Group()
  root.name = 'gadgets'
  root.visible = false
  scene.add(root)
  let hands: Hands = { ...NOTHING, camera: new PerspectiveCamera() }

  const arrive = async (): Promise<Arrival> => {
    const loaded = await Promise.all(FILES.map((f) => loadModel(toolFile(f))))
    const baked = await saved
    const scenes: Scenes = {}
    FILES.forEach((f, i) => (scenes[f] = loaded[i].scene))
    const flyers = createFlyers(world, scenes)
    scene.add(flyers.group)
    const rig = createGadgetRig(skin.scene, scenes, baked, root)
    const { camera, motion, blade } = rig
    const balls = createBalls(world, rig.lobs.shapes)
    scene.add(balls.group)

    const shadows = handShadows()
    shadows.bind(rig.reach)
    const look = createLook(shadows.uniform)
    look.sky(world.toSun, world.sunColor, world.skyColor, world.groundColor)
    camera.layers.set(ARMS_LAYER)
    world.light(root)
    setLayer(root, ARMS_LAYER)
    root.userData.rig = rig
    root.traverse((o) => Object.assign(o, { castShadow: false, receiveShadow: true }))
    for (const held of [rig.ripper, rig.box, rig.knife, rig.lobs])
      look.dress(held.model.root, { scale: 8, detail: 1, gloss: held === rig.knife ? STEEL : 1, contact: true })
    look.dress(rig.reach.root, { contact: false, detail: 0, gloss: 0.7, scale: 1 })

    const seen = new Color()
    let lit = false
    hands = {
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
    return { roots: [root, flyers.group, balls.group] }
  }
  let arrived: Promise<Arrival> | null = null
  const bring = (): Promise<Arrival> => {
    const coming = (arrived ??= arrive())
    coming.catch(() => (arrived = null))
    return coming
  }
  if (whole) await bring()

  return {
    root,
    get camera() {
      return hands.camera
    },
    bring,
    hold: (state, frame) => hands.hold(state, frame),
    fire: (kind, variant, at, dir) => hands.fire(kind, variant, at, dir),
    strike: (blow) => hands.strike(blow),
    cut: (at, normal, dir, surface, power, own) => hands.cut(at, normal, dir, surface, power, own),
    kick: (out) => hands.kick(out),
    muzzle: (out) => hands.muzzle(out),
    clank: (kind, variant, at, normal, dir, surface, power) =>
      hands.clank(kind, variant, at, normal, dir, surface, power),
    fly: (list, frame) => hands.fly(list, frame),
    lobs: (list, frame) => hands.lobs(list, frame),
    clear: () => hands.clear(),
  }
}
