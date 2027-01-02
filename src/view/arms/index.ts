import { Color, Vector3 } from 'three'
import type { IUniform, Object3D, Texture } from 'three'
import type { HeldId } from '../../sim/kinds.ts'
import { ARMS_LAYER, loadJson, setLayer } from '../assets.ts'
import type { LoadArms } from '../contract.ts'
import { loadModel, sharpenAtOnce } from '../models.ts'
import { MOVEMENT } from './chrono.ts'
import { createDial } from './dial.ts'
import { handShadows } from './contact.ts'
import { FEEL, HELD } from './feel.ts'
import { createFinish } from './finish.ts'
import { createFittings, seatFrontGrip } from './fittings.ts'
import { createLook, standardIn } from './look.ts'
import type { Model } from './model.ts'
import { OUTFIT, rooted } from './outfit.ts'
import type { Baked } from './reach.ts'
import { createOptics, glaze } from './optics.ts'
import { createRig } from './rig.ts'
import { loadRoom } from './room.ts'
import { clamp, ease, smooth } from './spring.ts'

const AT_ONCE = HELD.filter((id) => id !== 'repeater')

export const loadArms: LoadArms = async (scene, coming) => {
  const saved = loadJson(rooted('arms/grips.json')).then(
    (b) => b as Baked,
    () => ({}),
  )
  const room = loadRoom(rooted('arms/room.webp'))
  const [skin, scopes, fittings, ...guns] = await Promise.all(
    ['arms', 'optics', 'fittings', ...AT_ONCE].map((n) => loadModel(rooted(`arms/${n}.glb`))),
  )
  await room
  const world = await coming
  AT_ONCE.forEach((id, i) => seatFrontGrip(fittings.scene, id, guns[i].scene))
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
  const coats = new Map(HELD.map((id) => [id, createFinish()]))
  let warm = (): void => undefined
  const finish = (model: Model): void => {
    const { grain, tower } = FEEL[model.id]
    const open = new Vector3(tower?.[0], tower?.[1])
    if (tower) towers.set(model.id, open)
    look.dress(model.root, { scale: grain, detail: 1, gloss: model.id === 'pistol' ? 0.85 : 1, contact: true, open })
    if (coats.get(model.id)?.hold(standardIn(model.root))) warm()
  }
  for (const model of rig.models.values()) finish(model)
  const spare = (kit: Object3D): Object3D => {
    look.dress(kit, { scale: FEEL.carbine.grain, detail: 1, gloss: 1, contact: true })
    world.light(kit)
    setLayer(kit, ARMS_LAYER)
    kit.traverse((o) => {
      o.castShadow = false
      o.receiveShadow = true
      o.frustumCulled = false
    })
    kit.visible = false
    root.add(kit)
    return kit
  }
  const town: IUniform<Texture | null> = { value: null }
  const glass = scopes.scene.clone()
  glaze(glass, look.ambient, town)
  rig.dress(createOptics(spare(glass)))
  rig.dress(createFittings(spare(fittings.scene.clone())))
  look.dress(rig.reach.root, { scale: 1, detail: 0, gloss: 0.7, contact: false })
  const dial = createDial(rig.reach.root)
  root.traverse((o) => {
    o.castShadow = false
    o.receiveShadow = true
  })
  setLayer(root, ARMS_LAYER)
  scene.add(root)
  root.userData.rig = rig

  const fetched = new Map<HeldId, Promise<void>>()
  const fetchGun = async (id: HeldId): Promise<void> => {
    const path = rooted(`arms/${id}.glb`)
    const { scene: gun } = await loadModel(path)
    seatFrontGrip(fittings.scene, id, gun)
    await sharpenAtOnce(path)
    const model = rig.add(id, gun)
    world.light(model.root)
    finish(model)
    model.root.traverse((o) => {
      o.castShadow = false
      o.receiveShadow = true
    })
    setLayer(model.root, ARMS_LAYER)
  }
  const here = (id: HeldId): HeldId => (rig.models.has(id) ? id : 'carbine')

  const seen = new Color()
  let lit = false
  return {
    root,
    camera,
    town,
    bring(id) {
      if (rig.models.has(id)) return Promise.resolve()
      const known = fetched.get(id)
      if (known) return known
      const made = fetchGun(id).finally(() => fetched.delete(id))
      fetched.set(id, made)
      return made
    },
    update(asked, frame) {
      const weapon = here(asked.weapon)
      const state = weapon === asked.weapon ? asked : { ...asked, weapon }
      const dt = clamp(frame.dt || 0, 0, 0.1)
      const real = clamp(frame.real || 0, 0, 0.1)
      MOVEMENT.step(state.charge ?? 1, frame.slow, real)
      dial.step(real)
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
      motion.fire(here(weapon))
      look.flash.value = weapon === 'sniper' || weapon === 'pistol' ? 1.5 : 1
    },
    kick: (out) => out.set(motion.kick.pitch, motion.kick.yaw, motion.kick.roll),
    muzzle: (out) => rig.spot('muzzle', out),
    eject: (out) => rig.spot('eject', out),
    wear: (look) => void OUTFIT.wear(look),
    rank: (level) => dial.rank(level),
    polish(finishes, ready) {
      warm = ready
      const first = [...coats].filter(([id, coat]) => coat.wear(finishes[id] ?? null, true))
      if (first.length) warm()
    },
  }
}
