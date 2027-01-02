import type { BufferGeometry } from 'three'
import type { Grip, Solid } from './solids.ts'

const SOFT = 0.02
const ROOM = 0.14

export function hug(s: Solid, body: BufferGeometry, bones: readonly number[]): Grip {
  const pos = body.getAttribute('position')
  const joint = body.getAttribute('skinIndex')
  const weight = body.getAttribute('skinWeight')
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  s.at.forEach((v, i) => {
    low[i % 3] = Math.min(low[i % 3], v - ROOM)
    high[i % 3] = Math.max(high[i % 3], v + ROOM)
  })
  const near: number[] = []
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    if (!(x > low[0] && x < high[0])) continue
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (!(y > low[1] && y < high[1] && z > low[2] && z < high[2])) continue
    let own = 0
    for (let m = 0; m < 4; m++) if (bones.includes(joint.getComponent(i, m))) own += weight.getComponent(i, m)
    if (own > 0.7) near.push(i)
  }
  const count = near.length
  const spots = Float32Array.from({ length: count * 3 }, (_, i) => pos.getComponent(near[Math.floor(i / 3)], i % 3))
  const far = new Float64Array(count)
  const out: Grip = { joints: [], pulls: [] }
  for (let k = 0; k < s.at.length; k += 3) {
    const [px, py, pz] = [s.at[k], s.at[k + 1], s.at[k + 2]]
    let least = Infinity
    for (let n = 0; n < count; n++) {
      const x = spots[n * 3] - px
      const y = spots[n * 3 + 1] - py
      const z = spots[n * 3 + 2] - pz
      far[n] = Math.sqrt(x * x + y * y + z * z)
      if (far[n] < least) least = far[n]
    }
    const sum = new Map<number, number>()
    for (let n = 0; n < count; n++) {
      const d = far[n]
      if (d > least + SOFT * 2) continue
      const pull = Math.exp(-(((d - least) / SOFT) ** 2))
      for (let m = 0; m < 4; m++) {
        const b = joint.getComponent(near[n], m)
        if (bones.includes(b)) sum.set(b, (sum.get(b) ?? 0) + pull * weight.getComponent(near[n], m))
      }
    }
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4)
    const total = best.reduce((a, b) => a + b[1], 0) || 1
    for (let m = 0; m < 4; m++) {
      const b = best.at(m)
      out.joints.push(m < best.length && b ? b[0] : 0)
      out.pulls.push(m < best.length && b ? b[1] / total : 0)
    }
  }
  return out
}
