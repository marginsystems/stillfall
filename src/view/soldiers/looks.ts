import {
  Bone,
  CanvasTexture,
  Color,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RGBADepthPacking,
  Skeleton,
  SkinnedMesh,
  Sphere,
  SRGBColorSpace,
  Vector3,
} from 'three'
import type { BufferGeometry, Object3D, Texture } from 'three'
import type { SoldierKind } from '../../sim/kinds.ts'
import type { Team } from '../../sim/level.ts'
import type { Build } from './animator.ts'
import { plateMaterial, tankMaterial, visorMaterial } from './armour-shade.ts'
import { hang } from './cloth.ts'
import type { Chain, Cloth } from './cloth.ts'
import { lensGeometry, lensMaterial } from './lenses.ts'
import { refine } from './refine.ts'
import { B, BONES, COUNT, FINGERS, PARENT } from './skeleton.ts'
import { without } from './solids.ts'
import { thin } from './thin.ts'
import type { Box } from './solids.ts'
import { dressBody } from './surface.ts'
import { armourGeometry, tankGeometry, visorGeometry } from './warden.ts'

export interface Piece {
  name: string
  geometry: BufferGeometry
  levels: BufferGeometry[]
  material: MeshStandardMaterial
}

export interface BodyAsset {
  kind: SoldierKind
  build: Build
  pieces: Piece[]
  inverses: Skeleton['boneInverses']
  fingerAt: Vector3[]
  palm: [Vector3, Vector3]
  skins: [Texture | null, Texture | null]
  cape: Color[]
  looks: Map<string, MeshStandardMaterial>
  chains?: readonly Chain[]
  finish?: (piece: Piece) => MeshStandardMaterial
}

interface Swap {
  mesh: Mesh
  levels: readonly BufferGeometry[]
}

export interface Figure {
  root: Group
  bones: Bone[]
  fingers: Bone[]
  meshes: SkinnedMesh[]
  skeleton: Skeleton
  glow: MeshStandardMaterial[]
  swaps: Swap[]
  cloth: Cloth | null
}

type Frame = Pick<BodyAsset, 'build' | 'inverses' | 'fingerAt' | 'palm'>

const CORE = new Set<number>([
  B.hips,
  B.spine,
  B.spine1,
  B.chest,
  B.head,
  B.lThigh,
  B.rThigh,
  B.lShin,
  B.rShin,
  B.lFoot,
  B.rFoot,
])

const SPARE: Record<SoldierKind, readonly Box[]> = {
  rifleman: [
    [-0.14, 1.34, 0.11, -0.05, 1.43, 0.17],
    [-0.135, 1.4, 0.08, -0.07, 1.465, 0.14],
  ],
  marksman: [],
  warden: [
    [-0.19, 1.8, -0.13, 0.2, 2.23, 0.31],
    [-0.21, 1.72, -0.15, 0.22, 1.915, 0.25],
    [-0.215, 1.37, 0.19, 0.2, 1.71, 0.34],
    [-0.07, 1.19, 0.19, 0.26, 1.4, 0.33],
    [-0.3, 1.19, 0.12, -0.19, 1.42, 0.25],
    [0.18, 1.32, 0, 0.41, 1.54, 0.28],
    [0.21, 1.67, -0.15, 0.48, 1.87, 0.13],
    [-0.46, 1.67, -0.15, -0.19, 1.87, 0.14],
    [0.24, 1.19, -0.22, 0.38, 1.43, 0.02],
    [-0.31, 1.19, -0.3, -0.19, 1.42, -0.18],
    [-0.28, 1.18, -0.38, 0, 1.47, -0.18],
    [0.09, 0.77, -0.18, 0.3, 1.09, 0.18],
    [-0.29, 0.77, -0.18, -0.08, 1.09, 0.18],
  ],
}

const FAR_CELL = 0.03

function coarse(a: Vector3, b: Vector3, c: Vector3): boolean {
  const top = [a, b, c].every((v) => v.y > 1.47 && Math.abs(v.x) < 0.27)
  return Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) > (top ? 0.014 : 0.03)
}

const vec = (v: unknown): Vector3 => new Vector3().fromArray(Array.isArray(v) ? (v as number[]) : [0, 0, 0])

function fingerParent(i: number): number {
  if (i % 3) return COUNT + i - 1
  return i < 15 ? B.lHand : B.rHand
}

export function readPieces(scene: Object3D): [Piece[], Skeleton] {
  const pieces: Piece[] = []
  const found: Skeleton[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (o instanceof SkinnedMesh && o.material instanceof MeshStandardMaterial) {
      pieces.push({ name: o.material.name, geometry: o.geometry as BufferGeometry, levels: [], material: o.material })
      found.push(o.skeleton)
    }
  })
  if (!found.length) throw Error('The body has no skinned mesh')
  return [pieces, found[0]]
}

export function readFrame(scene: Object3D, skel: Skeleton, warden = false): Frame {
  const at = (n: string): Vector3 => {
    const b = skel.bones.find((x) => x.name === n)
    if (!b) throw Error(`The body lacks bone ${n}`)
    return b.getWorldPosition(new Vector3())
  }
  const all = [...BONES, ...FINGERS].map(at)
  const rest = all.slice(0, COUNT)
  const fingerAt = FINGERS.map((_, i) => all[COUNT + i].clone().sub(all[fingerParent(i)]))
  const palm = (hand: number, knuckle: number, side: number): Vector3 =>
    new Vector3(side * Math.abs(all[COUNT + knuckle].x - all[hand].x) * 0.72, -0.032 * (warden ? 1.2 : 1), 0.004)
  const e = scene.userData as Record<string, unknown>
  const probes = (Array.isArray(e.probes) ? (e.probes as number[][]) : [])
    .filter((p) => CORE.has(p[0]))
    .map((p) => {
      const o = new Vector3(p[1], p[2], p[3])
      if (p[0] <= B.chest) o.z = Math.max(o.z, warden ? -0.2 : -0.15)
      return { bone: p[0], at: o }
    })
  return {
    build: { rest, probes, head: vec(e.head), pack: vec(e.pack), pace: warden ? 0.6 : 1, heft: warden ? 0.35 : 1 },
    inverses: skel.boneInverses,
    fingerAt,
    palm: [palm(B.lHand, 6, 1), palm(B.rHand, 21, -1)],
  }
}

export function readBody(kind: SoldierKind, scene: Object3D, other: Texture | null): BodyAsset {
  const [pieces, skel] = readPieces(scene)
  for (const p of pieces) {
    if (p.name === 'body') p.geometry = without(p.geometry, SPARE[kind])
    if (p.name === 'lens') p.geometry = kind === 'warden' ? visorGeometry() : lensGeometry(p.geometry)
  }
  const trunk = pieces.find((p) => p.name === 'body')
  for (const p of pieces) {
    const plates = p.name === 'tanks' && trunk ? armourGeometry(trunk.geometry) : null
    if (plates) p.geometry = plates[1]
    if (p.name === 'coolant') p.geometry = tankGeometry()
    const full = p.name === 'body' && kind !== 'warden' ? refine(p.geometry, coarse, 2) : (plates?.[0] ?? p.geometry)
    const small = p.name === 'coolant' || p.name === 'lens' ? p.geometry : thin(p.geometry, FAR_CELL)
    p.levels = [full, p.geometry, small]
  }
  const e = scene.userData as Record<string, unknown>
  const own = trunk?.material.map ?? null
  if (other) {
    other.flipY = false
    other.colorSpace = SRGBColorSpace
    if (own) other.anisotropy = own.anisotropy
  }
  return {
    kind,
    ...readFrame(scene, skel, kind === 'warden'),
    pieces,
    skins: [own, other ?? own],
    cape: Array.isArray(e.cape)
      ? (e.cape as number[][]).map((c) => new Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, SRGBColorSpace))
      : [],
    looks: new Map(),
  }
}

function dress(asset: BodyAsset, piece: Piece, team: Team): MeshStandardMaterial {
  const key = `${piece.name}${team}`
  const known = asset.looks.get(key)
  if (known) return known
  const warden = asset.kind === 'warden'
  const m = piece.name === 'tanks' ? plateMaterial() : piece.material.clone()
  for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8
  if (piece.name === 'body') {
    m.map = asset.skins[team]
    if (m.map) m.map.anisotropy = 8
    dressBody(m, team === 1, team === 1 && !warden)
  } else if (piece.name === 'band') {
    if (team === 0) {
      m.color.setRGB(0.22, 0.55, 0.58)
      m.emissive.setRGB(0.15, 0.6, 0.65)
      m.emissiveIntensity = 0.12
    } else {
      m.color.setRGB(0.05, 0.013, 0.011)
    }
  } else if (piece.name === 'cape' && asset.cape[team]) {
    m.color.copy(asset.cape[team])
  }
  m.userData.body = true
  m.userData.shared = true
  asset.looks.set(key, m)
  return m
}

function own(asset: BodyAsset, piece: Piece, team: Team): MeshStandardMaterial {
  if (asset.finish) return asset.finish(piece)
  const warden = asset.kind === 'warden'
  if (piece.name === 'lens') return warden ? visorMaterial() : lensMaterial(team === 1)
  if (piece.name === 'coolant') return tankMaterial()
  return dress(asset, piece, team)
}

export const SHADE = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })

export function disposeHolder(holder: Object3D, skeleton: Skeleton): void {
  skeleton.dispose()
  const depths = new Set<Material>()
  holder.traverse((o) => {
    if (!(o instanceof Mesh)) return
    if (o.material instanceof MeshStandardMaterial && o.material.userData.shared !== true) o.material.dispose()
    if (o.customDepthMaterial instanceof Material && o.customDepthMaterial !== SHADE) depths.add(o.customDepthMaterial)
  })
  for (const d of depths) d.dispose()
}

export function onceMoved(skeleton: Skeleton, root: Bone): void {
  const move = root.updateMatrixWorld.bind(root)
  const send = skeleton.update.bind(skeleton)
  let moved = true
  root.updateMatrixWorld = (force) => {
    moved = true
    move(force)
  }
  skeleton.update = () => {
    if (moved) send()
    moved = false
  }
}

export function makeFigure(asset: BodyAsset, team: Team): Figure {
  const root = new Group()
  const bones: Bone[] = []
  const all: Bone[] = []
  for (let i = 0; i < COUNT; i++) {
    const b = new Bone()
    b.name = BONES[i]
    const p = PARENT[i]
    b.position.copy(asset.build.rest[i])
    if (p >= 0) {
      b.position.sub(asset.build.rest[p])
      bones[p].add(b)
    } else root.add(b)
    bones.push(b)
    all.push(b)
  }
  const fingers = FINGERS.map((n, i) => {
    const b = new Bone()
    b.name = n
    b.position.copy(asset.fingerAt[i])
    all[fingerParent(i)].add(b)
    all.push(b)
    return b
  })
  const hung = asset.chains?.length ? hang(asset.chains, bones, asset.build.rest) : null
  if (hung) all.push(...hung[1])
  const skeleton = new Skeleton(all, asset.inverses)
  onceMoved(skeleton, bones[0])
  bones[0].visible = false
  const glow: MeshStandardMaterial[] = []
  const swaps: Swap[] = []
  const meshes = asset.pieces.map((piece) => {
    const mat = own(asset, piece, team)
    mat.userData.body = true
    if (piece.name === 'coolant' || piece.name === 'lens') glow.push(mat)
    const mesh = new SkinnedMesh(piece.levels[1], mat)
    swaps.push({ mesh, levels: piece.levels })
    mesh.name = piece.name
    mesh.bind(skeleton, mesh.matrixWorld)
    mesh.boundingSphere = new Sphere(new Vector3(0, 1, 0), 2.5)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.customDepthMaterial = SHADE
    root.add(mesh)
    return mesh
  })
  return { root, bones, fingers, meshes, skeleton, glow, swaps, cloth: hung ? hung[0] : null }
}

let blob: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null

export function makeBlob(): Mesh {
  if (!blob) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d', { willReadFrequently: true })
    if (g) {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      r.addColorStop(0, 'rgba(0,0,0,0.75)')
      r.addColorStop(0.45, 'rgba(0,0,0,0.45)')
      r.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = r
      g.fillRect(0, 0, 64, 64)
    }
    const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const material = new MeshBasicMaterial({
      map: new CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    blob = new Mesh(geometry, material)
  }
  const mesh = new Mesh(blob.geometry, blob.material)
  mesh.renderOrder = 1
  return mesh
}
