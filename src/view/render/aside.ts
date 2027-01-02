import { DepthTexture, HalfFloatType, Light, Mesh, PerspectiveCamera, UnsignedIntType, WebGLRenderTarget } from 'three'
import type { Material, Object3D, Scene, WebGLRenderer } from 'three'
import { ARMS_LAYER, ASIDE_LAYER, UNMIRRORED_LAYER } from '../assets.ts'
import { builtSoFar, drawn } from './ready.ts'

const SIDE = 8
const A_DRAW = 6
const ARMS = 1 << ARMS_LAYER
const WORLD = 1 | (1 << UNMIRRORED_LAYER)

interface Builder {
  build(o: Object3D, mask: number): void
  send(root: Object3D): Promise<void>
  after(): void
}

const breath = (): Promise<void> => new Promise((next) => setTimeout(next, 0))

function shownAlone(root: Object3D, meshes: readonly Object3D[], draw: () => void): void {
  const back: (() => void)[] = []
  const show = (o: Object3D): void => {
    const { visible } = o
    o.visible = true
    back.push(() => (o.visible = visible))
  }
  root.traverse(show)
  root.traverseAncestors(show)
  for (const o of meshes) {
    const { mask } = o.layers
    const { frustumCulled } = o
    o.layers.set(ASIDE_LAYER)
    o.frustumCulled = false
    back.push(() => {
      o.layers.mask = mask
      o.frustumCulled = frustumCulled
    })
  }
  try {
    draw()
  } finally {
    for (const undo of back) undo()
  }
}

export function makeIntroduction(
  renderer: WebGLRenderer,
  scene: Scene,
  samplesNow: () => number,
  builder: Builder,
): (root: Object3D) => Promise<void> {
  const camera = new PerspectiveCamera()
  camera.layers.set(ASIDE_LAYER)
  const target = new WebGLRenderTarget(SIDE, SIDE, {
    type: HalfFloatType,
    generateMipmaps: false,
    depthBuffer: true,
    depthTexture: new DepthTexture(SIDE, SIDE, UnsignedIntType),
  })

  const aside = (): void => {
    const { shadowMap, autoClear } = renderer
    const { autoUpdate, needsUpdate } = shadowMap
    const { background, matrixWorldAutoUpdate } = scene
    const before = renderer.getRenderTarget()
    renderer.autoClear = true
    shadowMap.autoUpdate = shadowMap.needsUpdate = false
    scene.background = null
    scene.matrixWorldAutoUpdate = false
    if (target.samples !== samplesNow()) target.dispose()
    target.samples = samplesNow()
    try {
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderTarget(before)
      renderer.autoClear = autoClear
      Object.assign(shadowMap, { autoUpdate, needsUpdate })
      Object.assign(scene, { background, matrixWorldAutoUpdate })
    }
  }

  return async (root) => {
    const meshes: Mesh[] = []
    root.traverse((o) => {
      if (o instanceof Mesh) meshes.push(o as Mesh)
    })
    const known = new Set<Material>()
    for (const mesh of meshes) {
      const fresh = [mesh.material].flat().filter((m) => !known.has(m))
      if (fresh.length === 0) continue
      for (const m of fresh) known.add(m)
      builder.build(mesh, mesh.layers.mask & ARMS ? ARMS : WORLD)
      await breath()
    }
    await builtSoFar(renderer)
    await builder.send(root)
    scene.traverse((o) => {
      if (o instanceof Light) o.layers.enable(ASIDE_LAYER)
    })
    for (let i = 0; i < meshes.length; i += A_DRAW) {
      root.updateWorldMatrix(true, true)
      shownAlone(root, meshes.slice(i, i + A_DRAW), aside)
      await drawn(renderer)
    }
    builder.after()
  }
}
