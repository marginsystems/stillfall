import { Color } from 'three'
import { ARMS_LAYER, loadJson, loadModel, setLayer } from '../assets.ts'
import type { LoadArms } from '../contract.ts'
import { handShadows } from './contact.ts'
import { FEEL, HELD } from './feel.ts'
import { createLook } from './look.ts'
import type { Baked } from './reach.ts'
import { createRig } from './rig.ts'
import { clamp, ease } from './spring.ts'

const rooted = (path: string): string =>
  import.meta.env.BASE_URL.startsWith('./') && /\/lab\/[^/]*$/.test(location.pathname) ? `../${path}` : path

export const loadArms: LoadArms = async (scene, world) => {
  const saved = loadJson(rooted('arms/grips.json')).then(
    (b) => b as Baked,
    () => ({}),
  )
  const [skin, ...guns] = await Promise.all(['arms', ...HELD].map((n) => loadModel(rooted(`arms/${n}.glb`))))
  const rig = createRig(
    skin.scene,
    guns.map((g) => g.scene),
    await saved,
  )
  const { root, camera, motion } = rig
  camera.layers.set(ARMS_LAYER)
  const shadows = handShadows()
  const look = createLook(shadows.uniform)
  for (const model of rig.models.values())
    look.dress(model.root, { repeat: FEEL[model.id].grain, depth: 1, gloss: 1, contact: true })
  look.dress(rig.reach.root, { repeat: 9, depth: 0.5, gloss: 0.6, contact: false })
  shadows.bind(rig.reach)

  setLayer(root, ARMS_LAYER)
  world.light(root)
  root.traverse((o) => {
    o.castShadow = false
    o.receiveShadow = true
  })
  setLayer(root, ARMS_LAYER)
  scene.add(root)
  root.userData.rig = rig

  const seen = new Color()
  let lit = false
  return {
    root,
    camera,
    update(state, frame) {
      const dt = clamp(frame.dt || 0, 0, 0.1)
      look.flash.value = ease(look.flash.value, 0, 40, dt)
      if (!rig.update(state, dt, frame.camera)) {
        lit = false
        return
      }
      world.ambient(root.position, seen)
      if (!lit || motion.fresh) look.ambient.copy(seen)
      else look.ambient.lerp(seen, 1 - Math.exp(-6 * dt))
      lit = true
      shadows.frame(camera.matrixWorldInverse, true)
    },
    fire(weapon) {
      motion.fire(weapon)
      look.flash.value = weapon === 'sniper' ? 1.5 : 1
    },
    kick: (out) => out.set(motion.kick.pitch, motion.kick.yaw, motion.kick.roll),
    muzzle: (out) => rig.spot('muzzle', out),
    eject: (out) => rig.spot('eject', out),
  }
}
