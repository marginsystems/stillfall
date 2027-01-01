import { PerspectiveCamera } from 'three'
import type { Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from 'three'
import { ARMS_LAYER, UNMIRRORED_LAYER } from '../assets.ts'

const PINNED = 400
const WORLD = 1 | (1 << UNMIRRORED_LAYER)

interface Warmth {
  reset(): void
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

  return {
    reset() {
      cold = true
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
