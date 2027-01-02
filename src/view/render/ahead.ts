import {
  BufferGeometry,
  DepthTexture,
  HalfFloatType,
  InstancedMesh,
  Line,
  Mesh,
  PerspectiveCamera,
  Points,
  Sprite,
  UnsignedIntType,
  WebGLRenderTarget,
} from 'three'
import type { Object3D, Scene, WebGLRenderer } from 'three'
import { ARMS_LAYER, UNMIRRORED_LAYER } from '../assets.ts'

const A_GROUP = 2
const SIZE = 16
const LOOK_MS = 4
const WITHIN_MS = 6000
const ARMS = 1 << ARMS_LAYER
const WORLD = 1 | (1 << UNMIRRORED_LAYER)

type Drawn = Object3D & { material: unknown }

const drawable = (o: Object3D): o is Drawn =>
  o instanceof Mesh || o instanceof Sprite || o instanceof Points || o instanceof Line

const idsOf = (material: unknown): string =>
  (Array.isArray(material) ? material : [material])
    .map((m: unknown) => (typeof m === 'object' && m !== null && 'uuid' in m ? String(m.uuid) : ''))
    .join()

const isShape = (shape: unknown): shape is BufferGeometry => shape instanceof BufferGeometry

const shapeOf = (o: Drawn): string => {
  const shape: unknown = 'geometry' in o ? o.geometry : null
  if (!isShape(shape)) return ''
  const { attributes, morphAttributes, morphTargetsRelative } = shape
  const morphs = Object.entries(morphAttributes).map(([name, list]) => `${name}${list?.length ?? 0}`)
  const parts = Object.entries(attributes).map(([name, { itemSize }]) => `${name}${itemSize}`)
  return [...parts.sort(), ...morphs.sort(), morphTargetsRelative].join()
}

const keyOf = (o: Drawn): string => {
  const many = o instanceof InstancedMesh
  const tinted = many && o.instanceColor !== null
  const bent = many && o.morphTexture !== null
  return `${o.type} ${many} ${tinted} ${bent} ${shapeOf(o)} ${idsOf(o.material)}`
}

interface Firsts {
  all: Drawn[]
  world: Drawn[]
  arms: Drawn[]
  unlit: Object3D[]
}

const isLight = (o: Object3D): boolean => 'isLight' in o

export function firstOfEach(scene: Object3D): Firsts {
  const all: Drawn[] = []
  const seen = new Set<Object3D>()
  const unlit: Object3D[] = []
  const world = new Map<string, Drawn>()
  const arms = new Map<string, Drawn>()
  const take = (o: Object3D): void => {
    if (seen.has(o)) return
    seen.add(o)
    if (!drawable(o)) return
    all.push(o)
    const key = keyOf(o)
    if ((o.layers.mask & WORLD) !== 0 && !world.has(key)) world.set(key, o)
    if ((o.layers.mask & ARMS) !== 0 && !arms.has(key)) arms.set(key, o)
  }
  scene.traverseVisible(take)
  scene.traverse((o) => {
    if (isLight(o) && !seen.has(o)) unlit.push(o)
    take(o)
  })
  return { all, world: [...world.values()], arms: [...arms.values()], unlit }
}

export function showing(group: readonly Object3D[], unlit: readonly Object3D[]): () => void {
  const was = new Map<Object3D, boolean>()
  const turn = (o: Object3D, on: boolean): void => {
    if (!was.has(o)) was.set(o, o.visible)
    o.visible = on
  }
  for (const first of group) for (let o: Object3D | null = first; o; o = o.parent) turn(o, true)
  for (const o of unlit) turn(o, false)
  const empty = group.filter((o): o is InstancedMesh => o instanceof InstancedMesh && o.count === 0)
  for (const o of empty) o.count = 1
  return () => {
    was.forEach((visible, o) => (o.visible = visible))
    for (const o of empty) o.count = 0
  }
}

export function makeRecord(): {
  left(list: readonly Drawn[], layers: number): Drawn[]
  add(group: readonly Drawn[], layers: number): void
} {
  const made = new Set<string>()
  const nameOf = (o: Drawn, layers: number): string => `${layers} ${keyOf(o)}`
  return {
    left: (list, layers) => list.filter((o) => !made.has(nameOf(o, layers))),
    add: (group, layers) => group.forEach((o) => made.add(nameOf(o, layers))),
  }
}

const inPairs = (list: readonly Drawn[]): Drawn[][] =>
  Array.from({ length: Math.ceil(list.length / A_GROUP) }, (_, i) => list.slice(i * A_GROUP, (i + 1) * A_GROUP))

interface Ahead {
  ready(samples: number, still: () => boolean): Promise<void>
}

export function makeAhead(renderer: WebGLRenderer, scene: Scene, screens: (target: WebGLRenderTarget) => void): Ahead {
  const gl = renderer.getContext() as WebGL2RenderingContext
  const records = new Map<number, ReturnType<typeof makeRecord>>()
  const screened = new Set<number>()
  const eye = new PerspectiveCamera(140, 1, 0.05, 3000)
  eye.position.set(0, 300, 0)
  eye.lookAt(0, 0, 0)
  eye.updateMatrixWorld()

  const drawOnly = (
    { all, unlit }: Firsts,
    group: readonly Drawn[],
    layers: number,
    target: WebGLRenderTarget,
  ): void => {
    eye.layers.mask = layers
    const masks = all.map((o) => o.layers.mask)
    const culled = group.map((o) => o.frustumCulled)
    const before = renderer.getRenderTarget()
    const { autoUpdate, needsUpdate } = renderer.shadowMap
    const { background, matrixWorldAutoUpdate } = scene
    const hide = showing(group, unlit)
    for (const o of all) o.layers.mask = 0
    group.forEach((o) => {
      o.layers.mask = layers
      o.frustumCulled = false
    })
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false
    scene.background = null
    scene.matrixWorldAutoUpdate = false
    try {
      renderer.setRenderTarget(target)
      renderer.render(scene, eye)
    } finally {
      hide()
      all.forEach((o, i) => (o.layers.mask = masks[i]))
      group.forEach((o, i) => (o.frustumCulled = culled[i]))
      renderer.shadowMap.autoUpdate = autoUpdate
      renderer.shadowMap.needsUpdate = needsUpdate
      scene.background = background
      scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate
      renderer.setRenderTarget(before)
    }
  }

  const caughtUp = async (end: number): Promise<boolean> => {
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    const busy = (): boolean => mark !== null && gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.UNSIGNALED
    do await new Promise((next) => setTimeout(next, LOOK_MS))
    while (busy() && performance.now() < end)
    const caught = !busy()
    gl.deleteSync(mark)
    return caught
  }

  return {
    async ready(samples, still) {
      const record = records.get(samples) ?? makeRecord()
      records.set(samples, record)
      const firsts = firstOfEach(scene)
      const groups: [Drawn[], number][] = [
        ...inPairs(record.left(firsts.world, WORLD)).map((group): [Drawn[], number] => [group, WORLD]),
        ...inPairs(record.left(firsts.arms, ARMS)).map((group): [Drawn[], number] => [group, ARMS]),
      ]
      if (groups.length === 0 && screened.has(samples)) return
      const target = new WebGLRenderTarget(SIZE, SIZE, {
        type: HalfFloatType,
        samples,
        depthTexture: new DepthTexture(SIZE, SIZE, UnsignedIntType),
      })
      const end = performance.now() + WITHIN_MS
      try {
        for (const [group, layers] of groups) {
          if (!still()) return
          drawOnly(firsts, group, layers, target)
          if (!(await caughtUp(end))) return
          record.add(group, layers)
        }
        screens(target)
        if (await caughtUp(end)) screened.add(samples)
      } finally {
        target.dispose()
      }
    },
  }
}
