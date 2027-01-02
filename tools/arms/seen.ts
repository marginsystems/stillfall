import type { Object3D, PerspectiveCamera, SkinnedMesh } from 'three'
import type { Reach } from '../../src/view/arms/reach.ts'
import { frame, isMesh, paint } from './raster.ts'
import type { Frame } from './raster.ts'

const NOTHING = 0,
  GUN = 1,
  PALM = 2,
  FINGER = 3,
  OTHER = 4

const WIDE = 960,
  TALL = 540,
  REACH = 34,
  PIXELS = (1920 / WIDE) ** 2

const WAYS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
] as const

export interface Seen {
  between: number
  loose: number
}

const partOf = (bone: string): number =>
  /^(index|middle|ring|little)/.test(bone) ? FINGER : /^(thumb|hand|cup)/.test(bone) ? PALM : OTHER

function partsOf(mesh: SkinnedMesh): Uint8Array {
  const names = mesh.skeleton.bones.map((b) => b.name),
    index = mesh.geometry.getAttribute('skinIndex'),
    weight = mesh.geometry.getAttribute('skinWeight')
  return Uint8Array.from({ length: index.count }, (_, i) => {
    let most = 0
    for (let c = 1; c < 4; c++) if (weight.getComponent(i, c) > weight.getComponent(i, most)) most = c
    return partOf(names[index.getComponent(i, most)])
  })
}

function between({ ids, wide, tall }: Frame): number {
  const first = (x: number, y: number, dx: number, dy: number): number => {
    for (let i = 1; i <= REACH; i++) {
      const col = x + dx * i,
        row = y + dy * i
      if (col < 0 || row < 0 || col >= wide || row >= tall) return NOTHING
      const id = ids[row * wide + col]
      if (id !== NOTHING) return id
    }
    return NOTHING
  }
  let count = 0
  for (let y = 0; y < tall; y++)
    for (let x = 0; x < wide; x++) {
      if (ids[y * wide + x] !== NOTHING) continue
      const open = WAYS.some(([dx, dy]) => {
        const sides = [first(x, y, dx, dy), first(x, y, -dx, -dy)]
        return sides.includes(GUN) && sides.includes(PALM)
      })
      if (open) count++
    }
  return count
}

function loose({ ids, wide }: Frame): number {
  const done = new Uint8Array(ids.length)
  let count = 0
  for (let from = 0; from < ids.length; from++) {
    if (ids[from] !== FINGER || done[from]) continue
    const queue = [from]
    let size = 0,
      held = false
    done[from] = 1
    for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
      size++
      const col = at % wide,
        around = [at - wide, at + wide]
      if (col > 0) around.push(at - 1)
      if (col < wide - 1) around.push(at + 1)
      for (const to of around) {
        if (ids[to] === PALM) held = true
        if (ids[to] !== FINGER || done[to]) continue
        done[to] = 1
        queue.push(to)
      }
    }
    if (!held) count += size
  }
  return count
}

export function seen(gun: Object3D, reach: Reach, camera: PerspectiveCamera): Seen {
  const f = frame(WIDE, TALL)
  gun.updateWorldMatrix(true, true)
  reach.root.updateWorldMatrix(true, true)
  camera.updateMatrixWorld()
  gun.traverse((o) => {
    if (o.visible && isMesh(o)) paint(f, o, camera, () => GUN)
  })
  const parts = partsOf(reach.left.mesh)
  paint(f, reach.left.mesh, camera, (i) => parts[i])
  paint(f, reach.right.mesh, camera, () => OTHER)
  return { between: between(f) * PIXELS, loose: loose(f) * PIXELS }
}
