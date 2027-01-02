import { Group, Mesh, MeshStandardMaterial, Quaternion, Texture, Vector3 } from 'three'
import type { BufferGeometry, PerspectiveCamera, Scene } from 'three'
import { FIRST_LOOK } from '../../sim/cast.ts'
import type { LookId } from '../../sim/cast.ts'
import { cast, createField, floorAt } from '../../sim/collide.ts'
import type { Field } from '../../sim/collide.ts'
import { ISSUED } from '../../sim/kinds.ts'
import type { SoldierKind, WeaponId } from '../../sim/kinds.ts'
import type { Team } from '../../sim/level.ts'
import { hasLocal, inflate, loadBytes, pictureFrom, UNMIRRORED_LAYER } from '../assets.ts'
import type { Arrival, LoadSoldiers, SoldierPose, Soldiers, WorldSoon } from '../contract.ts'
import { shapeOf } from '../gadgets/models.ts'
import { loadModel } from '../models.ts'
import { straighten } from '../world/lanes.ts'
import { texturesOf } from '../render/pictures.ts'
import { clockwork } from './armour-shade.ts'
import { sway } from './cloth.ts'
import { animate, jointOf, kill, makeAnimator, muzzleOf, shoot, strike } from './animator.ts'
import type { Animator, Library, Room } from './animator.ts'
import { age, drill, follow } from './bore.ts'
import type { Tunnel } from './bore.ts'
import { mayCrumble } from './crumble.ts'
import { createDust } from './dust.ts'
import { jolt, makeTicker, tick as turnClock } from './clock.ts'
import type { Ticker } from './clock.ts'
import { makeGaits } from './gait.ts'
import { watchMirror } from './ghost.ts'
import { gunSpec, makeHands } from './hold.ts'
import type { GunSpec, Hands } from './hold.ts'
import { disposeHolder, makeBlob, makeFigure, readBody } from './looks.ts'
import type { BodyAsset, Figure } from './looks.ts'
import { parseMotion, isMotion } from './motion.ts'
import type { Motion } from './motion.ts'
import { createParade } from './parade.ts'
import { createRegulators } from './regulators.ts'
import { B, COUNT } from './skeleton.ts'
import { begin, freeze, restsNow, TAKES, wither } from './remains.ts'
import type { Remains } from './remains.ts'
import { createSteam } from './steam.ts'
import { SEAT } from './stroke.ts'
import { thin } from './thin.ts'
import { createWardrobe } from './wardrobe.ts'
import { patternOf } from './worn.ts'

interface GunAsset {
  geometry: BufferGeometry
  levels: BufferGeometry[]
  material: MeshStandardMaterial
  marks: Record<string, number[]>
}

interface Kit {
  spec: GunSpec
  hands: Hands
}

interface Soldier {
  look: LookId | undefined
  anim: Animator
  body: BodyAsset
  figure: Figure
  holder: Group
  gun: Group
  blob: Mesh
  kind: SoldierKind
  team: number
  seen: number
  loose: number
  free: number
  glow: number[]
  ghost: boolean
  clock: Ticker | null
  level: number
  blade: Mesh
  tunnel?: Tunnel | null
  still: boolean
  dust: Remains | null
}

interface SoldierView extends Soldiers {
  lib: Library
  find(id: number): Animator | undefined
  has(look: LookId): boolean
}

const KINDS: SoldierKind[] = ['rifleman', 'marksman']
const GUNS: WeaponId[] = ['carbine', 'repeater', 'sniper', 'pistol', 'heavy']
const STEPS = [3.4, 14.4]
const LEFT_HAND = 15
const CHEST = 0.16
const FLIP = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
const STORM = new Vector3(3.4, 0.3, 2.2)
const v = new Vector3()
const w = new Vector3()
const wind = new Vector3()

const sideOf = (p: SoldierPose): Team => (p.look ? 0 : p.team)

const up = import.meta.env.BASE_URL === './' && location.pathname.includes('/lab/') ? '../' : ''
const file = (name: string): string => `${up}soldiers/${name}`
const dressed = (name: string): string => `${up}cast/${name}`

async function loadMotion(local: boolean): Promise<ArrayBuffer> {
  if (local) {
    try {
      const bytes = await loadBytes(`${up}local/soldiers/motion.bin`)
      if (isMotion(bytes)) return bytes
    } catch (e) {
      console.warn('soldiers: private motion unavailable, using the public set', e)
    }
  }
  const bytes = await loadBytes(file('motion.bin'))
  return isMotion(bytes) ? bytes : straighten(await inflate(bytes))
}

const skinFile = (kind: SoldierKind): string => file(`${kind}1.webp`)

export const modelFile = (kind: SoldierKind): string => file(`${kind}.glb`)

const skins = new Map<SoldierKind, Promise<Texture>>()

async function fetchSkin(kind: SoldierKind): Promise<Texture> {
  const texture = new Texture(await pictureFrom(await loadBytes(skinFile(kind))))
  texture.needsUpdate = true
  return texture
}

function loadSkin(kind: SoldierKind): Promise<Texture> {
  const skin = skins.get(kind) ?? fetchSkin(kind)
  skins.set(kind, skin)
  skin.catch(() => skins.delete(kind))
  return skin
}

export const fetchBody = (kind: SoldierKind): Promise<unknown> =>
  Promise.all([loadModel(modelFile(kind)), loadSkin(kind)])

async function loadBody(kind: SoldierKind): Promise<BodyAsset> {
  const [gltf, other] = await Promise.all([loadModel(modelFile(kind)), loadSkin(kind)])
  return readBody(kind, gltf.scene, other)
}

const standing = (kind: SoldierKind): SoldierPose => ({
  id: -1,
  team: 1,
  kind,
  weapon: ISSUED[kind],
  pos: [0, 0, 0],
  vel: [0, 0, 0],
  yaw: 0,
  pitch: 0,
  crouch: 0,
  aim: 0,
  sprint: false,
  reload: -1,
  alive: true,
})

export async function createSoldiers(
  scene: Scene,
  coming: WorldSoon,
  local: boolean,
  whole = false,
): Promise<SoldierView> {
  const [bytes, guns, blade, ...bodies] = await Promise.all([
    loadMotion(local),
    loadModel(file('guns.glb')),
    loadModel(`${up}gadgets/knife.glb`),
    ...KINDS.map(loadBody),
  ])
  const world = await coming
  const motion = parseMotion(bytes)
  const lib: Library = { motion, gaits: makeGaits(motion) }
  const bodyOf = new Map(bodies.map((b) => [b.kind, b]))
  const gunOf = new Map<WeaponId, GunAsset>()
  for (const id of GUNS) {
    const o = guns.scene.getObjectByName(id)
    if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) throw Error(`guns.glb lacks ${id}`)
    const geometry = o.geometry as BufferGeometry
    const material = o.material.clone()
    material.userData.shared = true
    gunOf.set(id, {
      geometry,
      levels: [geometry, geometry, thin(geometry, 0.012)],
      material,
      marks: o.userData as Record<string, number[]>,
    })
  }
  const kits = new Map<string, Kit>()
  const wardrobe = createWardrobe(dressed)
  const bodyFor = (p: SoldierPose): BodyAsset =>
    wardrobe.get(p.look) ?? bodyOf.get(p.look ? 'rifleman' : p.kind) ?? bodies[0]
  const knife = shapeOf(blade.scene)
  const blades = [knife.geometry, thin(knife.geometry, 0.004), thin(knife.geometry, 0.012)]
  const layer = new Group()
  layer.name = 'soldiers'
  scene.add(layer)
  const pattern = patternOf()
  layer.add(pattern)
  world.light(pattern)
  const live = new Map<number, Soldier>()
  const mirror = watchMirror(scene)
  const clocks = createRegulators(
    layer,
    world,
    bodies.map((b) => ({ kind: b.kind, chest: b.pieces.map((p) => p.geometry) })),
  )
  const steam = createSteam(layer, world)
  const dust = createDust(layer, world)
  const passing = new Set<Soldier>()
  let tick = 0
  let field: Field | null = null
  let shown: Promise<Motion> | null = null
  const room: Room = (at, dx, dz, max) => {
    field ??= createField(world.level)
    const hit = cast(field, [at.x, at.y + 0.5, at.z], [dx, 0, dz], max)
    let free = hit ? hit.t : max
    if (at.y > 0.6)
      for (let s = 0.5; s < free; s += 0.5)
        if (floorAt(field, at.x + dx * s, at.z + dz * s, at.y) < at.y - 0.5) {
          free = s
          break
        }
    return free
  }

  function spawn(p: SoldierPose): Soldier {
    const body = bodyFor(p)
    const gunAsset = gunOf.get(p.weapon)
    if (!gunAsset) throw Error(`unknown weapon ${p.weapon}`)
    const kitKey = `${p.kind}/${body.finish ? p.look : body.kind}/${p.weapon}`
    let kit = kits.get(kitKey)
    if (!kit) {
      const size = p.kind === 'warden' ? 1.25 : 1
      kit = {
        spec: gunSpec(p.weapon, gunAsset.marks, size),
        hands: makeHands(motion, p.weapon, body.palm[0], body.palm[1]),
      }
      kits.set(kitKey, kit)
    }
    const side = sideOf(p)
    const figure = makeFigure(body, side)
    figure.fingers.forEach((f, i) => f.quaternion.copy(kit.hands.fingers[i]))
    figure.root.matrixAutoUpdate = false
    const holder = new Group()
    holder.add(figure.root)
    const gun = new Group()
    const mesh = new Mesh(gunAsset.geometry, gunAsset.material)
    mesh.quaternion.copy(FLIP)
    mesh.scale.setScalar(kit.spec.size)
    mesh.castShadow = mesh.receiveShadow = true
    gun.add(mesh)
    figure.swaps.push({ mesh, levels: gunAsset.levels })
    const edge = new Mesh(blades[1], knife.material.clone())
    edge.castShadow = edge.receiveShadow = true
    figure.swaps.push({ mesh: edge, levels: blades })
    holder.add(gun, edge)
    layer.add(holder)
    holder.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) mayCrumble(o.material)
    })
    world.light(holder)
    const blob = makeBlob()
    blob.layers.set(UNMIRRORED_LAYER)
    layer.add(blob)
    const anim = makeAnimator(lib, body.build, kit.spec, kit.hands, p)
    return {
      anim,
      body,
      figure,
      holder,
      gun,
      blob,
      kind: p.kind,
      team: side,
      look: p.look,
      seen: tick,
      loose: 0,
      free: 0,
      ghost: false,
      clock: side === 1 ? makeTicker(p.id) : null,
      glow: figure.glow.map((m) => m.emissiveIntensity),
      level: 1,
      blade: edge,
      still: false,
      dust: null,
    }
  }

  function remove(s: Soldier): void {
    if (mirror.holder === s.holder) mirror.holder = null
    layer.remove(s.holder, s.blob)
    disposeHolder(s.holder, s.figure.skeleton)
  }

  function turnToDust(s: Soldier): void {
    const meshes: Mesh[] = [...s.figure.meshes]
    if (s.gun.visible) meshes.push(...s.gun.children.filter((o): o is Mesh => o instanceof Mesh))
    if (s.blade.visible) meshes.push(s.blade)
    s.holder.updateWorldMatrix(true, true)
    dust.from(meshes, TAKES, s.anim.id)
    s.dust = begin(meshes)
    passing.add(s)
  }

  function part(s: Soldier, id: number): void {
    live.delete(id)
    if (s.ghost || id < 0 || !s.holder.visible) remove(s)
    else turnToDust(s)
  }

  function detail(s: Soldier, reach: number): void {
    const past = (k: number): boolean => reach > STEPS[k] * (s.level > k ? 0.94 : 1.06)
    const level = s.ghost || past(0) ? (past(1) ? 2 : 1) : 0
    if (level === s.level) return
    s.level = level
    for (const { mesh, levels } of s.figure.swaps) mesh.geometry = levels[level]
  }

  function dress(camera: PerspectiveCamera): void {
    const eye = camera.getWorldPosition(v)
    const half = Math.tan((camera.fov * Math.PI) / 360)
    clocks.begin()
    for (const s of [...live.values(), ...passing]) {
      detail(s, eye.distanceTo(s.anim.at) * half)
      if (s.clock && s.holder.visible) clocks.add(s.kind, s.anim, s.clock, s.level > 1, s.dust?.gone.value)
    }
    clocks.end()
  }

  let lens: PerspectiveCamera | null = null
  layer.updateMatrixWorld = (force) => {
    if (lens) dress(lens)
    lens = null
    Group.prototype.updateMatrixWorld.call(layer, force)
  }

  function show(s: Soldier, p: SoldierPose, time: number, dt: number): void {
    const { anim: a, figure, gun, blade, blob } = s
    const { rig, pose } = a
    figure.root.matrix.copy(a.world)
    figure.root.matrixWorldNeedsUpdate = true
    figure.bones[0].position.copy(pose.hips)
    for (let i = 0; i < COUNT; i++) figure.bones[i].quaternion.fromArray(pose.q, i * 4)
    for (const m of figure.meshes) m.boundingSphere?.center.copy(pose.hips)
    if (figure.cloth) sway(figure.cloth, rig, a.world, dt, gust(a.at, time), a.at.y)
    const free = Math.max(a.loose, a.guard)
    if (Math.abs(a.loose - s.loose) + Math.abs(free - s.free) > 0.01) {
      s.loose = a.loose
      s.free = free
      figure.fingers.forEach((f, i) =>
        f.quaternion.slerpQuaternions(a.hands.fingers[i], motion.loose[i], i < LEFT_HAND ? free : a.loose),
      )
    }
    if (a.dropped) {
      gun.position.copy(a.dropped.pos)
      gun.quaternion.copy(a.dropped.q)
    } else {
      gun.position.copy(a.held.pos).applyMatrix4(a.world)
      gun.quaternion.setFromRotationMatrix(a.world).multiply(a.held.q)
    }
    gun.visible = !p.blade || !!a.dropped
    blade.visible = a.edge > 0.02
    blade.scale.setScalar(a.edge)
    blade.position.copy(a.hands.palm[1]).applyQuaternion(rig.wq[B.rHand]).add(rig.wp[B.rHand]).applyMatrix4(a.world)
    blade.quaternion.setFromRotationMatrix(a.world).multiply(rig.wq[B.rHand]).multiply(SEAT)
    const k = rig.scale
    v.copy(rig.wp[B.hips]).applyMatrix4(a.world)
    w.copy(rig.wp[B.head]).applyMatrix4(a.world).sub(v)
    const spread = Math.hypot(w.x, w.z)
    blob.position.set(v.x, a.at.y + 0.015, v.z)
    blob.rotation.y = spread > 0.05 ? Math.atan2(w.x, w.z) : 0
    blob.scale.set(1.1 * k, 1, 1.1 * k + spread * 2.2)
    const light = s.clock ? s.clock.light : 1 - 0.85 * a.loose
    figure.glow.forEach((m, i) => {
      const pulse = m.name === 'coolant' ? 0.9 + 0.1 * Math.sin(time * 3 + a.id) : 1
      m.emissiveIntensity = s.glow[i] * pulse * light
    })
  }

  const gust = (at: Vector3, time: number): Vector3 => {
    const blow = 1.1 + Math.sin(time * 1.7 + at.x) * 0.5 + Math.sin(time * 4.3 + at.z) * 0.35
    return wind.copy(STORM).multiplyScalar(blow * (1 - 0.9 * world.shelter(at)))
  }

  const showing = (): Promise<Motion> => (shown ??= loadBytes(dressed('show.bin')).then(parseMotion))
  const parade = createParade({
    layer,
    world,
    wardrobe,
    first: bodies[0],
    fingers: motion.loose,
    motion: showing,
    gun(look) {
      const asset = gunOf.get(look === 'watchman' ? 'sniper' : 'carbine')
      if (!asset) throw Error('The parade has no gun')
      const middle = new Vector3().fromArray(asset.marks.lo).add(w.fromArray(asset.marks.hi)).multiplyScalar(0.5)
      return { geometry: asset.geometry, material: asset.material, middle }
    },
  })

  const admit = async (kind: SoldierKind): Promise<Arrival> => {
    const body = await loadBody(kind)
    bodies.push(body)
    bodyOf.set(kind, body)
    const clock = clocks.include({ kind, chest: body.pieces.map((p) => p.geometry) })
    const aside = new Group()
    aside.visible = false
    scene.add(aside)
    const all = [0, 1, 2].map((level) => {
      const s = spawn(standing(kind))
      for (const { mesh, levels } of s.figure.swaps) mesh.geometry = levels[level]
      aside.add(s.holder, s.blob)
      return s
    })
    return {
      roots: [aside, ...clock],
      seen() {
        scene.remove(aside)
        for (const s of all) disposeHolder(s.holder, s.figure.skeleton)
      },
    }
  }
  const admitted = new Map<SoldierKind, Promise<Arrival>>()
  const bring = (kind: SoldierKind): Promise<Arrival> => {
    if (KINDS.includes(kind)) return Promise.resolve({ roots: [] })
    const made = admitted.get(kind) ?? admit(kind)
    admitted.set(kind, made)
    made.catch(() => admitted.delete(kind))
    return made
  }
  if (whole) (await bring('warden')).seen?.()

  const looks = [
    ...bodies.flatMap((b) => b.pieces.map((p) => p.material)),
    ...[...gunOf.values()].map((g) => g.material),
  ]
  return {
    lib,
    textures: [...bodies.flatMap((b) => b.skins.filter((t) => t !== null)), ...looks.flatMap((m) => texturesOf(m))],
    parade,
    bring,
    find: (id) => live.get(id)?.anim,
    has: (look) => look === FIRST_LOOK || wardrobe.get(look) !== null,
    update(poses, frame) {
      tick++
      lens = frame.camera
      clockwork.value = frame.time
      for (const p of poses) {
        let s = live.get(p.id)
        const changed = s && !s.anim.death && s.body !== bodyFor(p)
        if (s && (changed || s.kind !== p.kind || s.team !== sideOf(p) || s.anim.spec.id !== p.weapon)) {
          remove(s)
          s = undefined
        }
        if (!s) {
          s = spawn(p)
          live.set(p.id, s)
        }
        s.seen = tick
        s.holder.visible = p.hidden !== true
        const ghost = p.ghost === true
        if (ghost !== s.ghost) {
          s.ghost = ghost
          s.holder.traverse((o) => (o.userData.ghost = ghost))
        }
        s.blob.visible = !ghost && !p.hidden
        if (ghost) {
          mirror.holder = s.holder
          mirror.floor = p.pos[1]
        } else if (mirror.holder === s.holder) mirror.holder = null
        if (s.tunnel) age(s.tunnel, frame.real)
        if (s.still) continue
        const dt = frame.dt * (p.pace ?? 1)
        animate(s.anim, p, dt)
        if (s.clock) turnClock(s.clock, !s.anim.death, frame.slow > 0.5 && !s.anim.death ? 0 : dt)
        if (s.kind === 'warden') steam.add(s.anim, dt)
        show(s, p, frame.time, dt)
        if (restsNow(s.anim, s.clock)) {
          s.still = true
          freeze(s.holder)
        }
      }
      for (const [id, s] of live) if (s.seen !== tick) part(s, id)
      for (const s of passing) {
        if (!s.dust) continue
        const over = wither(s.dust, frame.dt)
        s.blob.scale.multiplyScalar(1 - frame.dt / TAKES)
        if (!over) continue
        passing.delete(s)
        remove(s)
      }
      if (poses.some((p) => p.id < 0)) dust.warm()
      dust.step(frame.dt)
      steam.end()
    },
    fire(id) {
      const s = live.get(id)
      if (s) shoot(s.anim)
    },
    hit(id, part, dir, strength) {
      const s = live.get(id)
      if (!s) return
      strike(s.anim, part, dir, strength)
      if (s.clock) jolt(s.clock, strength)
    },
    die(id, part, dir, force, brisk) {
      const s = live.get(id)
      if (s) kill(s.anim, part, dir, force, undefined, room, brisk)
    },
    muzzle(id, out) {
      const s = live.get(id)
      if (s) muzzleOf(s.anim, out)
      return !!s
    },
    joint(id, part, out) {
      const s = live.get(id)
      if (s) jointOf(s.anim, part, out)
      return !!s
    },
    bore(id, part, dir, toward) {
      const s = live.get(id)
      if (!s) return null
      s.tunnel = drill(s.figure, s.anim, part, dir, toward)
      return s.tunnel?.bore ?? null
    },
    bored(id, at, dir) {
      const s = live.get(id)
      return !!s?.tunnel && follow(s.tunnel, s.anim, at, dir)
    },
    regulator(id, at, facing) {
      const s = live.get(id)
      if (s?.clock) {
        clocks.face(s.kind, s.anim, at, facing)
        if (s.anim.death) s.clock.broken = true
        return true
      }
      if (!s?.look) return false
      const { rig, world: root } = s.anim
      facing.set(0, 0, 1).applyQuaternion(rig.wq[B.chest]).transformDirection(root)
      jointOf(s.anim, 'chest', at)
      at.addScaledVector(facing, CHEST)
      return true
    },
    clear() {
      for (const s of [...live.values(), ...passing]) remove(s)
      live.clear()
      passing.clear()
      dust.clear()
      steam.clear()
    },
  }
}

export const loadSoldiers: LoadSoldiers = (scene, coming, whole) => createSoldiers(scene, coming, hasLocal(), whole)
