import { Box3, Group, Mesh, Vector3 } from 'three'
import type { Material, Matrix4, MeshStandardMaterial, Object3D, Quaternion } from 'three'
import type { Fit, Mount } from '../../sim/fittings.ts'
import type { CarryId } from '../../sim/kinds.ts'
import { Spring } from '../arms/spring.ts'
import { setLayer } from '../assets.ts'
import { skinOf } from './slide.ts'
import type { Skin } from './slide.ts'
import type { Turn, View } from './turn.ts'

export interface Hanger {
  hang(arm: CarryId, root: Object3D, fit: Fit): void
}

interface Source {
  arm: CarryId
  root: Object3D
  homes: ReadonlyMap<string, Vector3>
  dress: (material: MeshStandardMaterial) => void
}

export interface Gun {
  readonly arm: CarryId
  readonly root: Group
  fit(fit: Fit, jump: boolean): boolean
  step(dt: number): boolean
  view(mount: Mount | null): View
  hold(turn: Turn, across: number): void
}

interface Shape {
  mesh: Mesh
  key: string
  place: Matrix4
  skins: Skin[]
}

interface Slide {
  key: string
  mesh: Mesh
  skins: Skin[]
  home: Vector3
  way: Vector3
  travel: Spring
  coming: boolean
  clicked: boolean
}

interface Fold {
  node: Object3D
  from: Quaternion
  to: Quaternion
  travel: Spring
}

const WAYS: Readonly<Record<Mount, readonly [number, number, number]>> = {
  optic: [0, 0.055, 0.035],
  muzzle: [0, 0, -0.11],
  grip: [0, -0.08, 0],
  magazine: [0, -0.13, 0.015],
}
const ANGLES: Readonly<Record<Mount, Omit<View, 'at' | 'roams'>>> = {
  optic: { yaw: 2.06, pitch: 0.24, wide: 0.42 },
  muzzle: { yaw: 2.2, pitch: 0.12, wide: 0.36 },
  grip: { yaw: 1.92, pitch: -0.06, wide: 0.46 },
  magazine: { yaw: 1.8, pitch: -0.02, wide: 0.5 },
}
const SPOTS: Readonly<Record<Mount, string>> = { optic: 'sight', muzzle: 'muzzle', grip: 'fore', magazine: 'mag' }
const SCOPE_AHEAD = 0.15
const SLIDE_HZ = 3.9
const OUT_HZ = 3.2

const listed = (m: Material | Material[]): Material[] => (Array.isArray(m) ? m : [m])
const seen = (o: Object3D, top: Object3D): boolean => o.visible && (o === top || !o.parent || seen(o.parent, top))

export function createGun(source: Source, hanger: Hanger): Gun {
  const { arm } = source
  const root = new Group()
  const body = source.root.clone(true)
  body.position.set(0, 0, 0)
  body.rotation.set(0, 0, 0)
  body.scale.set(1, 1, 1)
  body.visible = true
  for (const [name, home] of source.homes) {
    const node = body.getObjectByName(name)
    node?.position.copy(home)
    node?.rotation.set(0, 0, 0)
  }
  const rounds = body.getObjectByName('ammo')
  if (rounds) rounds.visible = true
  const ghosts = new Group()
  const hull = new Group()
  hull.add(body, ghosts)
  root.add(hull)
  hanger.hang(arm, body, {})

  const known = new Map<string, Skin[]>()
  const raws = new WeakMap<Material, Material>()
  const wear = (mesh: Mesh, fresh: boolean): Skin[] => {
    const raw = listed(mesh.material).map((m) => raws.get(m) ?? m)
    const key = mesh.geometry.uuid
    const old = known.get(key)
    const skins = !fresh && old?.every((s, i) => s.raw === raw[i]) ? old : raw.map((m) => skinOf(m, source.dress))
    if (!fresh) known.set(key, skins)
    if (skins !== old) for (const s of skins) raws.set(s.worn, s.raw)
    mesh.material = skins.length > 1 ? skins.map((s) => s.worn) : skins[0].worn
    mesh.castShadow = !skins[0].raw.transparent
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    return skins
  }

  const shapes = (): Shape[] => {
    const out: Shape[] = []
    body.updateMatrixWorld(true)
    const back = body.matrixWorld.clone().invert()
    body.traverse((o) => {
      if (!(o instanceof Mesh) || !seen(o, body)) return
      const mesh = o as Mesh
      out.push({
        mesh,
        key: mesh.geometry.uuid,
        place: back.clone().multiply(mesh.matrixWorld),
        skins: wear(mesh, false),
      })
    })
    return out
  }

  let worn: Fit = {}
  let slides: Slide[] = []
  let folds: Fold[] = []
  let now = shapes()
  const whole = (): Box3 => {
    const all = new Box3()
    for (const { mesh, place } of now) {
      mesh.geometry.computeBoundingBox()
      if (mesh.geometry.boundingBox) all.union(mesh.geometry.boundingBox.clone().applyMatrix4(place))
    }
    return all
  }
  const box = whole()
  let scope: Vector3 | null = null
  let highest = box.max.y
  const middle = box.getCenter(new Vector3())
  setLayer(root, 0)

  const changed = (fit: Fit): Mount | null => {
    const mounts = Object.keys(WAYS) as Mount[]
    return mounts.find((m) => fit[m] !== worn[m]) ?? null
  }
  const poses = (): Map<Object3D, Quaternion> => {
    const out = new Map<Object3D, Quaternion>()
    body.traverse((o) => out.set(o, o.quaternion.clone()))
    return out
  }
  const fold = (before: ReadonlyMap<Object3D, Quaternion>): void => {
    folds = []
    for (const [node, from] of before) {
      if (node.quaternion.angleTo(from) < 0.001) continue
      const travel = new Spring(SLIDE_HZ, 1)
      travel.rest(1)
      folds.push({ node, from, to: node.quaternion.clone(), travel })
      node.quaternion.copy(from)
    }
  }
  const place = (s: Slide): void => {
    s.mesh.position.copy(s.home).addScaledVector(s.way, s.travel.x)
    for (const k of s.skins) k.shown.value = Math.min(1, Math.max(0, (1 - s.travel.x) * 1.7))
  }
  const finish = (s: Slide): void => {
    if (s.coming) {
      s.mesh.position.copy(s.home)
      for (const k of s.skins) k.shown.value = 1
      return
    }
    ghosts.remove(s.mesh)
    for (const k of s.skins) k.worn.dispose()
  }
  const begin = (slide: Omit<Slide, 'travel' | 'clicked'>, from: number, speed = 0): void => {
    const travel = new Spring(slide.coming ? SLIDE_HZ : OUT_HZ, 1)
    travel.rest(from)
    travel.v = speed
    const s: Slide = { ...slide, travel, clicked: false }
    slides.push(s)
    place(s)
  }
  const leave = (s: Shape, way: Vector3, last: Spring | undefined): void => {
    const ghost = new Mesh(s.mesh.geometry, s.mesh.material)
    s.place.decompose(ghost.position, ghost.quaternion, ghost.scale)
    ghosts.add(ghost)
    const moving = { key: s.key, mesh: ghost, skins: wear(ghost, true), way, coming: false }
    begin({ ...moving, home: ghost.position.clone() }, last?.x ?? 0, last?.v)
  }

  return {
    arm,
    root,
    hold(turn, across) {
      root.position.x = across
      root.rotation.set(turn.pitch, turn.yaw, 0)
      hull.position.set(-turn.at[0], -turn.at[1], -turn.at[2])
    },
    fit(fit, jump) {
      const mount = changed(fit)
      if (!mount) return false
      const before = now
      const moving = slides
      for (const s of moving) if (s.coming) s.mesh.position.copy(s.home)
      const stood = poses()
      hanger.hang(arm, body, fit)
      worn = { ...fit }
      now = shapes()
      setLayer(root, 0)
      if (mount === 'optic' && !scope) {
        const had = new Set(before.map((s) => s.key))
        const fresh = now.filter((s) => !had.has(s.key))
        const top = new Box3()
        for (const s of fresh) top.union(new Box3().setFromObject(s.mesh))
        if (fresh.length) {
          scope = body.worldToLocal(top.getCenter(new Vector3()))
          highest = Math.max(highest, scope.y + (top.max.y - top.min.y) / 2)
        }
      }
      if (jump) {
        slides = []
        folds = []
        moving.forEach(finish)
        return true
      }
      fold(stood)
      const way = new Vector3(...WAYS[mount])
      const arriving = new Map(moving.filter((s) => s.coming).map((s) => [s.key, s]))
      const had = new Set(before.map((s) => s.key))
      const has = new Map(now.map((s) => [s.key, s.mesh]))
      slides = moving.filter((s) => !s.coming)
      for (const s of arriving.values()) {
        const mesh = has.get(s.key)
        if (!mesh) continue
        const kept: Slide = { ...s, mesh, home: mesh.position.clone() }
        slides.push(kept)
        place(kept)
      }
      for (const s of before) if (!has.has(s.key)) leave(s, way, arriving.get(s.key)?.travel)
      const fresh = now.filter((s) => !had.has(s.key))
      const inner = new Set<Object3D>(fresh.map((s) => s.mesh))
      for (const { key, mesh, skins } of fresh) {
        let up = mesh.parent
        while (up && !inner.has(up)) up = up.parent
        if (!up) begin({ key, mesh, skins, home: mesh.position.clone(), way, coming: true }, 1)
      }
      return true
    },
    step(dt) {
      let click = false
      for (const s of slides) {
        s.travel.step(dt, s.coming ? 0 : 1)
        place(s)
        if (s.coming && !s.clicked && s.travel.x < 0.05) click = s.clicked = true
      }
      for (const f of folds) {
        f.travel.step(dt, 0)
        f.node.quaternion.slerpQuaternions(f.to, f.from, f.travel.x)
      }
      folds = folds.filter((f) => f.travel.x > 0.0005)
      const over = (s: Slide): boolean => Math.abs(s.travel.x - (s.coming ? 0 : 1)) < 0.0015
      for (const s of slides) if (over(s)) finish(s)
      slides = slides.filter((s) => !over(s))
      return click
    },
    view(mount) {
      if (!mount) {
        const all = whole()
        const at = all.getCenter(new Vector3())
        const half = all.getSize(new Vector3()).multiplyScalar(0.5)
        return {
          yaw: 1.84,
          pitch: 0.16,
          wide: half.z * 2,
          at: [at.x, at.y, at.z],
          half: [half.x, half.y, half.z],
          roams: true,
        }
      }
      const spot = body.getObjectByName(SPOTS[mount])?.position ?? middle
      const at = mount === 'optic' && scope ? scope : spot
      const y = mount === 'optic' ? (highest + box.min.y) / 2 : mount === 'muzzle' ? at.y : middle.y
      const drop = mount === 'magazine' ? 0.03 : 0
      const ahead = mount === 'muzzle' ? 0.05 : mount === 'optic' && !scope ? -SCOPE_AHEAD : 0
      return { ...ANGLES[mount], at: [0, y - drop, at.z + ahead], roams: false }
    },
  }
}
