import { Color, Vector3 } from 'three'
import type { IUniform, Texture } from 'three'
import type { HeldId } from '../../sim/kinds.ts'
import { ARMS_LAYER, loadJson, setLayer } from '../assets.ts'
import type { LoadArms } from '../contract.ts'
import { loadModel } from '../models.ts'
import { MOVEMENT } from './chrono.ts'
import { handShadows } from './contact.ts'
import { FEEL, HELD } from './feel.ts'
import { createLook } from './look.ts'
import type { Baked } from './reach.ts'
import { createOptics, glaze } from './optics.ts'
import { createRig } from './rig.ts'
import { loadRoom } from './room.ts'
import { clamp, ease, smooth } from './spring.ts'

export const rooted = (path: string): string =>
  import.meta.env.BASE_URL.startsWith('./') && /\/lab\/[^/]*$/.test(location.pathname) ? `../${path}` : path

export const loadArms: LoadArms = async (scene, coming) => {
  const saved = loadJson(rooted('arms/grips.json')).then(
    (b) => b as Baked,
    () => ({}),
  )
  const room = loadRoom(rooted('arms/room.webp'))
  const [skin, scopes, ...guns] = await Promise.all(
    ['arms', 'optics', ...HELD].map((n) => loadModel(rooted(`arms/${n}.glb`))),
  )
  await room
  const world = await coming
  const rig = createRig(
    skin.scene,
    guns.map((g) => g.scene),
    await saved,
  )
  const { root, camera, motion } = rig
  camera.layers.set(ARMS_LAYER)
  const shadows = handShadows()
  const look = createLook(shadows.uniform)
  look.sky(world.toSun, world.sunColor, world.skyColor, world.groundColor)
  shadows.bind(rig.reach)

  setLayer(root, ARMS_LAYER)
  world.light(root)
  const towers = new Map<HeldId, Vector3>()
  for (const model of rig.models.values()) {
    const { grain, tower } = FEEL[model.id]
    const open = new Vector3(tower?.[0], tower?.[1])
    if (tower) towers.set(model.id, open)
    look.dress(model.root, { scale: grain, detail: 1, gloss: model.id === 'pistol' ? 0.85 : 1, contact: true, open })
  }
  const spare = scopes.scene.clone()
  const town: IUniform<Texture | null> = { value: null }
  glaze(spare, look.ambient, town)
  look.dress(spare, { scale: FEEL.carbine.grain, detail: 1, gloss: 1, contact: true })
  world.light(spare)
  setLayer(spare, ARMS_LAYER)
  spare.traverse((o) => {
    o.castShadow = false
    o.receiveShadow = true
    o.frustumCulled = false
  })
  spare.visible = false
  root.add(spare)
  rig.dress(createOptics(spare))
  look.dress(rig.reach.root, { scale: 1, detail: 0, gloss: 0.7, contact: false })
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
    town,
    update(state, frame) {
      const dt = clamp(frame.dt || 0, 0, 0.1)
      MOVEMENT.step(state.charge ?? 1, frame.slow, clamp(frame.real || 0, 0, 0.1))
      look.flash.value = ease(look.flash.value, 0, 40, dt)
      if (!rig.update(state, dt, frame.camera)) {
        lit = false
        return
      }
      for (const [id, open] of towers) open.z = motion.sights[id].eye ? smooth((motion.aim - 0.55) / 0.4) : 0
      world.ambient(root.position, seen)
      const roof = clamp(world.shelter(root.position) || 0, 0, 1)
      const damp = 1 - 0.6 * roof
      if (!lit || motion.fresh) {
        look.ambient.copy(seen)
        look.shelter.value = roof
        look.wet.value = damp
      } else {
        look.ambient.lerp(seen, 1 - Math.exp(-6 * dt))
        look.shelter.value = ease(look.shelter.value, roof, 6, dt)
        look.wet.value = ease(look.wet.value, damp, 0.5, dt)
      }
      lit = true
      shadows.frame(camera.matrixWorldInverse, true)
    },
    fire(weapon) {
      motion.fire(weapon)
      look.flash.value = weapon === 'sniper' || weapon === 'pistol' ? 1.5 : 1
    },
    kick: (out) => out.set(motion.kick.pitch, motion.kick.yaw, motion.kick.roll),
    muzzle: (out) => rig.spot('muzzle', out),
    eject: (out) => rig.spot('eject', out),
  }
}
