import { Vector3 } from 'three'
import type { Matrix4, Object3D, Scene } from 'three'

interface Lean {
  ahead: number
  shear: number
  side: number
}

export function leanFor(down: number): Lean {
  const u = Math.min(1, Math.max(0, (1.45 - down) / 0.8))
  const k = u * u * (3 - 2 * u)
  return { ahead: 0.15 + 0.3 * k, shear: 0.5 + 1.7 * k, side: 0.12 * k }
}

export function leanMatrix(out: Matrix4, fx: number, fz: number, down: number, floor: number): Matrix4 {
  const { ahead, shear, side } = leanFor(down)
  const sx = fx * shear
  const sz = fz * shear
  const tx = fx * ahead + fz * side - sx * floor
  const tz = fz * ahead - fx * side - sz * floor
  return out.set(1, sx, 0, tx, 0, 1, 0, 0, 0, sz, 1, tz, 0, 0, 0, 1)
}

interface Ghost {
  holder: Object3D | null
  floor: number
}

export function watchMirror(scene: Scene): Ghost {
  const ghost: Ghost = { holder: null, floor: 0 }
  const before = scene.onBeforeRender.bind(scene)
  const after = scene.onAfterRender.bind(scene)
  const eye = new Vector3()
  const dir = new Vector3()
  let moved: Object3D | null = null
  const restore = (): void => {
    if (!moved) return
    moved.matrix.identity()
    moved.updateMatrixWorld(true)
    moved = null
  }
  scene.onBeforeRender = (...args) => {
    before(...args)
    restore()
    const cam = args[2]
    const h = ghost.holder
    if (!h) return
    eye.setFromMatrixPosition(cam.matrixWorld)
    if (eye.y >= 0) return
    cam.getWorldDirection(dir)
    const flat = Math.hypot(dir.x, dir.z)
    if (flat < 1e-3) return
    h.matrixAutoUpdate = false
    leanMatrix(h.matrix, dir.x / flat, dir.z / flat, Math.atan2(dir.y, flat), ghost.floor)
    h.updateMatrixWorld(true)
    moved = h
  }
  scene.onAfterRender = (...args) => {
    after(...args)
    restore()
  }
  return ghost
}
