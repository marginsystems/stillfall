import {
  Bone,
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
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
import { B, BONES, COUNT, FINGERS, PARENT } from './skeleton.ts'

interface Piece {
  name: string
  geometry: BufferGeometry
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
}

export interface Figure {
  root: Group
  bones: Bone[]
  fingers: Bone[]
  meshes: SkinnedMesh[]
  skeleton: Skeleton
  glow: MeshStandardMaterial[]
}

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

const vec = (v: unknown): Vector3 => new Vector3().fromArray(Array.isArray(v) ? (v as number[]) : [0, 0, 0])

function fingerParent(i: number): number {
  if (i % 3) return COUNT + i - 1
  return i < 15 ? B.lHand : B.rHand
}

export function readBody(kind: SoldierKind, scene: Object3D, other: Texture | null): BodyAsset {
  const pieces: Piece[] = []
  const found: Skeleton[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (o instanceof SkinnedMesh && o.material instanceof MeshStandardMaterial) {
      pieces.push({ name: o.material.name, geometry: o.geometry as BufferGeometry, material: o.material })
      found.push(o.skeleton)
    }
  })
  const skel = found[0]
  if (!skel) throw Error(`${kind} has no skinned mesh`)
  const at = (n: string): Vector3 => {
    const b = skel.bones.find((x) => x.name === n)
    if (!b) throw Error(`${kind} lacks bone ${n}`)
    return b.getWorldPosition(new Vector3())
  }
  const all = [...BONES, ...FINGERS].map(at)
  const rest = all.slice(0, COUNT)
  const fingerAt = FINGERS.map((_, i) => all[COUNT + i].clone().sub(all[fingerParent(i)]))
  const palm = (hand: number, knuckle: number, side: number): Vector3 =>
    new Vector3(
      side * Math.abs(all[COUNT + knuckle].x - all[hand].x) * 0.72,
      -0.032 * (kind === 'warden' ? 1.2 : 1),
      0.004,
    )
  const e = scene.userData as Record<string, unknown>
  const warden = kind === 'warden'
  const probes = (Array.isArray(e.probes) ? (e.probes as number[][]) : [])
    .filter((p) => CORE.has(p[0]))
    .map((p) => {
      const o = new Vector3(p[1], p[2], p[3])
      if (p[0] <= B.chest) o.z = Math.max(o.z, warden ? -0.2 : -0.15)
      return { bone: p[0], at: o }
    })
  const body = pieces.find((p) => p.name === 'body')
  const own = body?.material.map ?? null
  if (other) {
    other.flipY = false
    other.colorSpace = SRGBColorSpace
    if (own) other.anisotropy = own.anisotropy
  }
  return {
    kind,
    build: { rest, probes, head: vec(e.head), pack: vec(e.pack), pace: warden ? 0.6 : 1, heft: warden ? 0.35 : 1 },
    pieces,
    inverses: skel.boneInverses,
    fingerAt,
    palm: [palm(B.lHand, 6, 1), palm(B.rHand, 21, -1)],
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
  const m = piece.material.clone()
  for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8
  if (piece.name === 'body') {
    m.map = asset.skins[team]
    if (m.map) m.map.anisotropy = 8
  } else if (piece.name === 'lens') {
    if (team === 1 || asset.kind === 'warden') {
      m.color.setRGB(0.3, 0.12, 0.02)
      m.emissive.setRGB(1, 0.32, 0.03)
      m.emissiveIntensity = asset.kind === 'warden' ? 1.2 : 1.6
    } else {
      m.color.setRGB(0.08, 0.1, 0.11)
      m.metalness = 0.8
      m.roughness = 0.12
    }
  } else if (piece.name === 'band') {
    if (team === 0) {
      m.color.setRGB(0.22, 0.55, 0.58)
      m.emissive.setRGB(0.15, 0.6, 0.65)
      m.emissiveIntensity = 0.12
    } else {
      m.color.setRGB(0.16, 0.02, 0.018)
    }
  } else if (piece.name === 'cape' && asset.cape[team]) {
    m.color.copy(asset.cape[team])
  } else if (piece.name === 'coolant') {
    m.color.setRGB(0.05, 0.3, 0.4)
    m.emissive.setRGB(0.05, 0.6, 1)
    m.emissiveIntensity = 1.4
  }
  asset.looks.set(key, m)
  return m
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
  const skeleton = new Skeleton(all, asset.inverses)
  const glow: MeshStandardMaterial[] = []
  const meshes = asset.pieces.map((piece) => {
    const mat = dress(asset, piece, team).clone()
    mat.userData.body = true
    if (piece.name === 'coolant' || piece.name === 'lens') glow.push(mat)
    const mesh = new SkinnedMesh(piece.geometry, mat)
    mesh.name = piece.name
    mesh.bind(skeleton, mesh.matrixWorld)
    mesh.boundingSphere = new Sphere(new Vector3(0, 1, 0), 2.5)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  })
  return { root, bones, fingers, meshes, skeleton, glow }
}

let blob: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null

export function makeBlob(): Mesh {
  if (!blob) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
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
