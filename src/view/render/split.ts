import {
  CustomBlending,
  DstColorFactor,
  MultiplyBlending,
  NoBlending,
  NormalBlending,
  Sphere,
  Vector3,
  ZeroFactor,
} from 'three'
import type { BufferGeometry, Camera, Material, Mesh, Object3D, Scene } from 'three'
import { UNMIRRORED_LAYER } from '../assets.ts'

interface Item {
  object: Object3D
  geometry: BufferGeometry | null
  material: Material
  groupOrder: number
}

interface RenderList {
  opaque: Item[]
  transparent: Item[]
  transmissive: Item[]
  finish(): void
}

export interface Surface {
  transparent: boolean
  depthWrite: boolean
  depthTest: boolean
  blending: number
  opacity: number
  polygonOffset?: boolean
  blendSrc?: number
}

export interface Placement {
  sprite: boolean
  unmirrored: boolean
  reach: number
  gap: number
}

const SCENERY = { reach: 120, gap: 160 }

const effectBlend = (blending: number): boolean => blending !== NormalBlending && blending !== NoBlending

function isDecal(s: Surface): boolean {
  if (s.polygonOffset === true || s.blending === MultiplyBlending) return true
  return s.blending === CustomBlending && (s.blendSrc === DstColorFactor || s.blendSrc === ZeroFactor)
}

export function drawsLate(s: Surface, at: Placement): boolean {
  if (s.blending === NoBlending || isDecal(s)) return false
  if (effectBlend(s.blending)) return s.transparent || (!s.depthWrite && s.depthTest)
  if (!s.transparent) return false
  if (at.sprite || at.unmirrored) return true
  if (at.reach > SCENERY.reach || at.gap > SCENERY.gap) return false
  return !s.depthWrite || s.opacity < 0.98
}

interface Flags {
  isSprite?: boolean
  isPoints?: boolean
  isLine?: boolean
  isInstancedMesh?: boolean
  boundingSphere?: Sphere | null
}

interface Splitter {
  held: number
  whole(camera: Camera): void
  early(camera: Camera): void
  late(camera: Camera, lead: Mesh | null): void
}

type Mode = 'off' | 'whole' | 'early' | 'late'

const ONLY_UNMIRRORED = 1 << UNMIRRORED_LAYER

interface Lister {
  renderLists: { get(scene: Scene, depth: number): RenderList }
  sortObjects: boolean
  render(scene: Scene, camera: Camera): void
}

export function makeSplitter(renderer: Lister, scene: Scene): Splitter {
  let mode: Mode = 'off'
  let lead: Mesh | null = null
  let hooked: RenderList | null = null
  const eye = new Vector3()
  const ball = new Sphere()
  const at: Placement = { sprite: false, unmirrored: false, reach: 0, gap: 0 }

  const late = (item: Item): boolean => {
    const m: Material = item.material
    if (!m.transparent && (m.depthWrite || !effectBlend(m.blending))) return false
    const o: Object3D & Flags = item.object
    if (o.userData.sky === true) return false
    at.sprite = o.isSprite === true || o.isPoints === true || o.isLine === true
    at.unmirrored = o.layers.mask === ONLY_UNMIRRORED
    at.reach = 0
    at.gap = 0
    const g: BufferGeometry | null = item.geometry
    if (o.frustumCulled && g && !at.sprite && !at.unmirrored && !effectBlend(m.blending)) {
      if (!g.boundingSphere) g.computeBoundingSphere()
      const own = o.boundingSphere ?? g.boundingSphere
      if (own && Number.isFinite(own.radius)) {
        ball.copy(own).applyMatrix4(o.matrixWorld)
        at.reach = ball.radius
        at.gap = Math.max(0, ball.center.distanceTo(eye) - ball.radius)
      }
    }
    return drawsLate(m, at)
  }

  const keep = (items: Item[], want: boolean): void => {
    let n = 0
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (item.object.userData.ghost === true) continue
      if (mode === 'whole') items[n++] = item
      else if (item.object === lead) {
        item.groupOrder = -1e30
        items[n++] = item
      } else if (late(item) === want) items[n++] = item
      else if (!want) splitter.held++
    }
    items.length = n
  }

  const filter = (list: RenderList): void => {
    if (mode === 'whole') {
      keep(list.opaque, false)
      keep(list.transparent, false)
    } else if (mode === 'early') {
      keep(list.opaque, false)
      keep(list.transparent, false)
    } else if (mode === 'late') {
      keep(list.opaque, true)
      keep(list.transparent, true)
      list.transmissive.length = 0
      if (lead && !renderer.sortObjects) list.opaque.sort((a, b) => a.groupOrder - b.groupOrder)
    }
  }

  const arm = (camera: Camera): void => {
    const list = renderer.renderLists.get(scene, 0)
    if (list !== hooked) {
      const finish = list.finish.bind(list)
      list.finish = () => {
        finish()
        filter(list)
      }
      hooked = list
    }
    eye.setFromMatrixPosition(camera.matrixWorld)
  }

  const run = (next: Mode, camera: Camera): void => {
    arm(camera)
    mode = next
    const first = lead
    if (first) scene.children.push(first)
    try {
      renderer.render(scene, camera)
    } finally {
      if (first) {
        const i = scene.children.lastIndexOf(first)
        if (i >= 0) scene.children.splice(i, 1)
      }
      mode = 'off'
      lead = null
    }
  }

  const splitter: Splitter = {
    held: 0,
    whole(camera) {
      splitter.held = 0
      run('whole', camera)
    },
    early(camera) {
      splitter.held = 0
      run('early', camera)
    },
    late(camera, first) {
      lead = first
      run('late', camera)
    },
  }
  return splitter
}
