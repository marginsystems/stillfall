import { Color, Vector3 } from 'three'
import type { IUniform, Object3D, Texture } from 'three'
import type { HeldId } from '../../sim/kinds.ts'
import { ARMS_LAYER, loadJson, setLayer } from '../assets.ts'
import type { Arrival, LoadArms } from '../contract.ts'
import { loadModel } from '../models.ts'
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

const [FIRST] = HELD

export const gunFile = (id: HeldId): string => rooted(`arms/${id}.glb`)
export const SCOPES_FILE = rooted('arms/optics.glb')
export const HANDS_FILE = rooted('arms/arms.glb')

export const loadArms: LoadArms = async (scene, coming, whole = false) => {
  const saved = loadJson(rooted('arms/grips.json')).then(
    (b) => b as Baked,
    () => ({}),
  )
  const room = loadRoom(rooted('arms/room.webp'))
  const [skin, fittings, first] = await Promise.all(
    [HANDS_FILE, rooted('arms/fittings.glb'), gunFile(FIRST)].map(loadModel),
  )
  await room
  const world = await coming
  seatFrontGrip(fittings.scene, FIRST, first.scene)
  const rig = createRig(skin.scene, [first.scene], await saved)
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

  const fetchGun = async (id: HeldId): Promise<Arrival> => {
    const { scene: gun } = await loadModel(gunFile(id))
    seatFrontGrip(fittings.scene, id, gun)
    const model = rig.add(id, gun)
    world.light(model.root)
    finish(model)
    model.root.traverse((o) => {
      o.castShadow = false
      o.receiveShadow = true
    })
    setLayer(model.root, ARMS_LAYER)
    return { roots: [model.root] }
  }
  const fetchScopes = async (): Promise<Arrival> => {
    const { scene: scopes } = await loadModel(SCOPES_FILE)
    const glass = scopes.clone()
    glaze(glass, look.ambient, town)
    rig.dress(createOptics(spare(glass)))
    return { roots: [glass] }
  }
  const fetched = new Map<HeldId | 'scopes', Promise<Arrival>>()
  const once = (id: HeldId | 'scopes', work: () => Promise<Arrival>): Promise<Arrival> => {
    const made = fetched.get(id) ?? work()
    fetched.set(id, made)
    made.catch(() => fetched.delete(id))
    return made
  }
  const bring = (id: HeldId): Promise<Arrival> =>
    id === FIRST ? Promise.resolve({ roots: [] }) : once(id, () => fetchGun(id))
  const scopes = (): Promise<Arrival> => once('scopes', fetchScopes)
  if (whole) await Promise.all([scopes(), ...HELD.map(bring)])
  const here = (id: HeldId): HeldId => (rig.models.has(id) ? id : FIRST)

  const seen = new Color()
  let lit = false
  return {
    root,
    camera,
    town,
    bring,
    scopes,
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
