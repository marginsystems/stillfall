import { Group, PerspectiveCamera, PointLight } from 'three'
import type { Material, Object3D, Scene, Texture, WebGLRenderer, WebGLRenderTarget } from 'three'
import { ARMS_LAYER, UNMIRRORED_LAYER } from '../assets.ts'
import { release, texturesIn } from './pictures.ts'
import { readiness } from './ready.ts'

const PINNED = 400
const LOOK_MS = 40
const PATIENCE_MS = 120000
const ASIDE_MS = 14
const PAUSE_MS = 20
const AHEAD_MS = 40
const WORLD = 1 | (1 << UNMIRRORED_LAYER)

interface Warmth {
  prime(lamps: number): void
  reset(): void
  queue(arms: Object3D | null): void
  settled(share: (done: number) => void, later: readonly Texture[]): Promise<void>
  build(o: Object3D, mask: number): void
  send(root: Object3D): Promise<void>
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

  const asked = new WeakSet<Texture>()
  const waiting: Texture[] = []
  let timer = 0
  const ask = (textures: Iterable<Texture>): void => {
    for (const t of textures) {
      if (asked.has(t) || t.version === 0 || t.isRenderTargetTexture) continue
      asked.add(t)
      waiting.push(t)
    }
  }
  const built = (material: Material): unknown => {
    const kept = renderer.properties.get(material)
    return kept instanceof Object && 'uniforms' in kept ? kept.uniforms : null
  }
  const upload = (ms: number): void => {
    const began = performance.now()
    while (performance.now() - began < ms) {
      const t = waiting.pop()
      if (!t) return
      renderer.initTexture(t)
      release(t, waiting)
    }
  }
  const uploadAside = (): void => {
    upload(ASIDE_MS)
    timer = waiting.length > 0 ? window.setTimeout(uploadAside, PAUSE_MS) : 0
  }

  const ready = readiness(renderer)

  return {
    prime(lamps) {
      let lit = 0
      scene.traverse((o) => {
        if (o instanceof PointLight) lit++
      })
      const standIns = new Group()
      for (; lit < lamps; lit++) {
        const lamp = new PointLight(0xffffff, 0)
        lamp.layers.enableAll()
        standIns.add(lamp)
      }
      scene.add(standIns)
      compile(scene, WORLD)
      scene.remove(standIns)
      ask(texturesIn(scene, built))
      if (!timer) timer = window.setTimeout(uploadAside, PAUSE_MS)
    },
    reset() {
      cold = true
    },
    queue(arms) {
      compile(scene, WORLD)
      if (arms) compile(arms, 1 << ARMS_LAYER)
    },
    async settled(share, later) {
      window.clearTimeout(timer)
      ask(texturesIn(scene, built))
      ask(later)
      const most = Math.max(1, waiting.length)
      const began = performance.now()
      while (performance.now() - began < PATIENCE_MS) {
        upload(AHEAD_MS)
        const all = renderer.info.programs ?? []
        const done = all.filter((p) => ready(p.program)).length
        share(Math.min(done / Math.max(1, all.length), 1 - waiting.length / most))
        if (done === all.length && waiting.length === 0) return
        await new Promise((next) => setTimeout(next, waiting.length > 0 ? 0 : LOOK_MS))
      }
    },
    build: compile,
    async send(root) {
      ask(texturesIn(root, built))
      while (waiting.length > 0) {
        upload(ASIDE_MS)
        await new Promise((next) => setTimeout(next, PAUSE_MS))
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
