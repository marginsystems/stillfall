import { BufferAttribute } from 'three'
import type { BufferGeometry } from 'three'
import type { Vec3 } from '../../sim/level.ts'

const CROWN = { above: 250, reach: 200 }

export function trimCrown(g: BufferGeometry, core: Vec3): void {
  const index = g.index
  if (!index) return
  const p = g.getAttribute('position')
  const src = index.array
  const kept: number[] = []
  const floats = (i: number): boolean =>
    p.getY(i) > CROWN.above && Math.hypot(p.getX(i) - core[0], p.getZ(i) - core[2]) < CROWN.reach
  for (let t = 0; t + 2 < src.length; t += 3) {
    if (floats(src[t]) || floats(src[t + 1]) || floats(src[t + 2])) continue
    kept.push(src[t], src[t + 1], src[t + 2])
  }
  if (kept.length === src.length) return
  g.setIndex(new BufferAttribute(src instanceof Uint16Array ? new Uint16Array(kept) : new Uint32Array(kept), 1))
}
