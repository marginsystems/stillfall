import { PerspectiveCamera } from 'three'
import type { Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from 'three'
import { ARMS_LAYER, UNMIRRORED_LAYER } from '../assets.ts'

const PINNED = 400
const LINKED = 0x91b1
const LOOK_MS = 40
const PATIENCE_MS = 120000
const WORLD = 1 | (1 << UNMIRRORED_LAYER)

interface Warmth {
  reset(): void
  queue(arms: Object3D | null): void
  settled(share: (done: number) => void): Promise<void>
  before(arms: Object3D | null): boolean
  after(): void
}

export function makeWarmth(renderer: WebGLRenderer, scene: Scene, target: WebGLRenderTarget): Warmth {
  const pinned = new Set<number>()
  const eye = new PerspectiveCamera()
  const known = new WeakSet<Object3D>()
  let cold = false
  let seen = -1

  const compile = (o: Object3D, mask: number): void => {
    eye.layers.mask = mask
    const before = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    try {
      renderer.compile(o, eye, scene)
    } catch (e) {
      console.warn('render: warm up skipped', e)
    } finally {
      renderer.setRenderTarget(before)
    }
  }

  const visit = (fresh: boolean): void => {
    for (const group of scene.children) {
      if (group.name !== 'soldiers') continue
      for (const child of group.children) {
        if (known.has(child)) continue
        known.add(child)
        if (!fresh) compile(child, WORLD)
      }
    }
  }

  const gl = renderer.getContext()
  const parallel = gl.getExtension('KHR_parallel_shader_compile') !== null
  const linked = ({ program }: { program?: unknown }): boolean =>
    !(program instanceof WebGLProgram) || gl.getProgramParameter(program, LINKED) !== false

  return {
    reset() {
      cold = true
    },
    queue(arms) {
      compile(scene, WORLD)
      if (arms) compile(arms, 1 << ARMS_LAYER)
    },
    async settled(share) {
      if (!parallel) return
      const began = performance.now()
      while (performance.now() - began < PATIENCE_MS) {
        const all = renderer.info.programs ?? []
        const done = all.filter(linked).length
        share(done / Math.max(1, all.length))
        if (done === all.length) return
        await new Promise((next) => setTimeout(next, LOOK_MS))
      }
    },
    before(arms) {
      if (!cold) {
        visit(false)
        return false
      }
      cold = false
      compile(scene, WORLD)
      if (arms) compile(arms, 1 << ARMS_LAYER)
      visit(true)
      return true
    },
    after() {
      const list = renderer.info.programs
      if (!list || list.length === seen || pinned.size >= PINNED) return
      seen = list.length
      for (const p of list) {
        if (pinned.has(p.id) || pinned.size >= PINNED) continue
        pinned.add(p.id)
        p.usedTimes++
      }
    },
  }
}
