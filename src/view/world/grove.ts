import {
  BufferGeometry,
  DataTexture,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  RepeatWrapping,
  Sphere,
  Vector3,
} from 'three'
import type { IUniform, Material, Object3D, PerspectiveCamera, WebGLRenderer } from 'three'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import type { Level } from '../../sim/level.ts'
import { asset } from '../assets.ts'
import { loadModel } from '../models.ts'
import { grovePlan } from './grove-plan.ts'
import type { Plant, Sprout } from './grove-plan.ts'
import { groveSkin } from './grove-skin.ts'
import type { PlantLook, PlantMaps } from './grove-skin.ts'
import { ease } from './hills-land.ts'
import type { WoodlandFloor } from './woodland-floor.ts'

interface Family extends PlantLook {
  id: Plant
  atlas: string
  bark?: string
  variants: number[]
  bands: [number, number, number]
}

const FAMILIES: Family[] = [
  {
    id: 'oak',
    atlas: 'oak',
    bark: 'bark-oak',
    variants: [1, 2],
    height: 12.6,
    bend: 0.009,
    upright: 0,
    thickness: 1.6,
    bands: [29, 65, Infinity],
  },
  {
    id: 'dogwood',
    atlas: 'dogwood',
    bark: 'bark-twig',
    variants: [3],
    height: 1.5,
    bend: 0.03,
    upright: 0.12,
    thickness: 0.5,
    bands: [15, 36, 95],
  },
  {
    id: 'male-fern',
    atlas: 'fern',
    variants: [1, 2],
    height: 0.64,
    bend: 0.06,
    upright: 0.35,
    thickness: 0.2,
    bands: [11, 24, 62],
  },
  {
    id: 'meadow-grass',
    atlas: 'grass',
    variants: [1, 2, 3],
    height: 0.56,
    bend: 0.24,
    upright: 0.82,
    thickness: 0.16,
    bands: [10, 23, 70],
  },
  {
    id: 'buttercup',
    atlas: 'flowers',
    variants: [1, 2],
    height: 0.6,
    bend: 0.12,
    upright: 0.36,
    thickness: 0.2,
    bands: [12, 25, 72],
  },
]

interface Band {
  add(plant: Sprout, fade: number, size: number): void
  send(): void
}

type Skin = ReturnType<typeof groveSkin>

function instances(
  group: Group,
  node: Object3D,
  capacity: number,
  cast: boolean,
  leaves: Skin,
  bark: Skin | null,
): Band {
  const meshes: InstancedMesh[] = []
  const sprout = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage)
  node.traverse((part) => {
    if (!(part instanceof Mesh)) return
    const { geometry, material } = part as Mesh<BufferGeometry, Material>
    const skin = material.name === 'bark' ? bark : leaves
    if (!skin) throw Error('Tree without bark')
    const g = new BufferGeometry()
    for (const name of ['position', 'uv', 'normal']) g.setAttribute(name, geometry.getAttribute(name))
    g.setAttribute('treeDye', geometry.getAttribute('color'))
    g.setAttribute('sway', geometry.getAttribute('_wind'))
    g.setAttribute('sprout', sprout)
    g.setIndex(geometry.index)
    const mesh = new InstancedMesh(g, skin.material, capacity)
    mesh.name = node.name + '/' + material.name
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.customDepthMaterial = skin.depth
    mesh.castShadow = cast
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.count = 0
    meshes.push(mesh)
    group.add(mesh)
  })
  const transform = new Matrix4()
  const stretch = new Vector3()
  let count = 0
  return {
    add(p, fade, size) {
      const scale = size * p.scale
      transform.makeRotationY(p.yaw).scale(stretch.setScalar(scale)).setPosition(p.x, -0.012, p.z)
      for (const m of meshes) m.setMatrixAt(count, transform)
      sprout.setXYZW(count++, p.phase, p.dry, p.shade, fade)
    },
    send() {
      sprout.clearUpdateRanges()
      sprout.addUpdateRange(0, count * 4)
      sprout.needsUpdate = count > 0
      for (const m of meshes) {
        m.visible = count > 0
        m.count = count
        m.instanceMatrix.clearUpdateRanges()
        m.instanceMatrix.addUpdateRange(0, count * 16)
        m.instanceMatrix.needsUpdate = count > 0
      }
      count = 0
    },
  }
}

interface Stand {
  family: Family
  plants: Sprout[]
  bands: Band[]
}

const ball = new Sphere()

function fill(stand: Stand, eye: Vector3, frustum: Frustum, zoom: number): void {
  const { family, plants, bands } = stand
  const [near, middle, end] = family.bands
  const tall = family.bark !== undefined
  for (const p of plants) {
    const h = family.height * p.scale
    ball.center.set(p.x, h * 0.5, p.z)
    const distance = eye.distanceTo(ball.center)
    const d = distance / zoom
    if (d >= end) continue
    ball.radius = h + 1.5 + distance * 0.07
    if (!frustum.intersectsSphere(ball)) {
      if (tall && distance < 100) bands[2].add(p, 0, 1)
      continue
    }
    const i = d < near ? 0 : d < middle ? 1 : 2
    const edge = family.bands[i]
    const t = i < 2 ? ease(edge * 0.88, edge, d) : 0
    if (tall && t > 0) {
      const f = Math.max(0.001, 1 - t)
      bands[i].add(p, f, 1)
      bands[i + 1].add(p, -f, 1)
    } else {
      const size = Number.isFinite(end) ? 1 - ease(end * 0.7, end, d) : 1
      if (size > 0.02) bands[t > p.phase ? i + 1 : i].add(p, 0, size)
    }
  }
  for (const b of bands) b.send()
}

interface Grove {
  group: Group
  ground: WoodlandFloor
  update(camera: PerspectiveCamera, time: number): void
}

export async function createGrove(
  renderer: WebGLRenderer,
  level: Level,
  shared: Record<string, IUniform>,
  mask?: ArrayBuffer,
): Promise<Grove> {
  const path = location.pathname.includes('/lab/') ? '../world/grove/' : 'world/grove/'
  const ktx = new KTX2Loader().setTranscoderPath(asset(path + 'basis/')).detectSupport(renderer)
  const group = new Group()
  group.name = 'Blackbriar oaks'
  const eye = new Vector3()
  const gustTime = { value: 0 }
  Object.assign(shared, { woodEye: { value: eye }, woodSun: shared.wToSun, gustTime })
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy())
  const textures = async (atlas: string, repeat = false): Promise<PlantMaps> => {
    const [color, normal, orm] = await Promise.all(
      ['color', 'normal', 'orm'].map(async (role) => {
        const t = await ktx.loadAsync(asset(path + atlas + '_' + role + '.ktx2'))
        if (repeat) t.wrapS = t.wrapT = RepeatWrapping
        t.anisotropy = repeat ? aniso : Math.min(8, aniso)
        return t
      }),
    )
    return { color, normal, orm }
  }
  const soil = textures('ground', true)
  const planting = grovePlan(level, mask)
  const jobs = FAMILIES.map(async (family) => {
    const [foliage, wood, models, plan] = await Promise.all([
      textures(family.atlas),
      family.bark ? textures(family.bark, true) : null,
      Promise.all(family.variants.map((n) => loadModel(path + family.id + '-' + n + '.bin'))),
      planting,
    ])
    const leaves = groveSkin(shared, foliage, family, true)
    const bark = wood && groveSkin(shared, wood, family, false)
    return models.map((model, index): Stand => {
      const plants = plan.groups[family.id].filter((_, i) => i % models.length === index)
      const bands = [...model.scene.children]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((node) => instances(group, node, plants.length, !!bark, leaves, bark))
      return { family, plants, bands }
    })
  })
  const [floor, woods, plan] = await Promise.all([soil, Promise.all(jobs), planting]).finally(() => ktx.dispose())
  const cover = new DataTexture(plan.cover, plan.size, plan.size)
  cover.magFilter = LinearFilter
  cover.minFilter = LinearMipmapLinearFilter
  cover.generateMipmaps = true
  cover.needsUpdate = true
  const stands = woods.flat()
  const frustum = new Frustum()
  const matrix = new Matrix4()
  const last = new Vector3(0, 1e4, 0)
  const facing = new Vector3()
  const direction = new Vector3()
  let lastFov = 0
  let aspect = 0
  return {
    group,
    ground: {
      woodCover: { value: cover },
      woodColor: { value: floor.color },
      woodNormal: { value: floor.normal },
      woodOrm: { value: floor.orm },
    },
    update(camera, time) {
      gustTime.value = time
      eye.setFromMatrixPosition(camera.matrixWorld)
      camera.getWorldDirection(direction)
      if (
        eye.distanceToSquared(last) < 0.04 &&
        facing.dot(direction) > 0.999 &&
        camera.fov === lastFov &&
        camera.aspect === aspect
      )
        return
      last.copy(eye)
      facing.copy(direction)
      lastFov = camera.fov
      aspect = camera.aspect
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      for (const stand of stands) fill(stand, eye, frustum, Math.min(2.5, Math.max(1, 55 / camera.fov)))
    },
  }
}
