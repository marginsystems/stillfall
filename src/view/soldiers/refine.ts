import { BufferAttribute, BufferGeometry, Vector3 } from 'three'

type Pick = (a: Vector3, b: Vector3, c: Vector3) => boolean

const SOFT = 0.75
const DONE = ['position', 'normal', 'skinIndex', 'skinWeight']

interface Corner {
  i: number
  at: Vector3
  n: Vector3 | null
}

function pull(a: Corner, b: Corner): Vector3 {
  const out = a.at.clone().multiplyScalar(2).add(b.at).divideScalar(3)
  if (a.n && b.n) out.addScaledVector(a.n, -b.at.clone().sub(a.at).dot(a.n) / 3)
  return out
}

export function refine(g: BufferGeometry, pick: Pick, level: number): BufferGeometry {
  const index = g.getIndex()
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const joint = g.getAttribute('skinIndex')
  const weight = g.getAttribute('skinWeight')
  if (!index) return g
  const key = (i: number): string => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => Math.round(v * 2e4)).join()
  const keys = Array.from({ length: pos.count }, (_, i) => key(i))
  const mean = new Map<string, Vector3>()
  const edge = new Set<string>()
  const split = new Set<string>()
  const pair = (a: number, b: number): string => [keys[a], keys[b]].sort().join('|')
  const v = new Vector3()
  const chosen: boolean[] = []
  for (let t = 0; t < index.count; t += 3) {
    for (const i of [0, 1, 2].map((k) => index.getX(t + k))) {
      const sum = mean.get(keys[i]) ?? new Vector3()
      mean.set(keys[i], sum.add(v.fromBufferAttribute(nor, i)))
    }
  }
  for (const n of mean.values()) n.normalize()
  const soft = (i: number): boolean => (mean.get(keys[i])?.dot(v.fromBufferAttribute(nor, i)) ?? 0) > SOFT
  for (let t = 0; t < index.count; t += 3) {
    const ids = [0, 1, 2].map((k) => index.getX(t + k))
    const at3 = ids.map((i) => new Vector3().fromBufferAttribute(pos, i)) as [Vector3, Vector3, Vector3]
    const yes = ids.every(soft) && pick(...at3)
    chosen.push(yes)
    if (yes) for (const k of [0, 1, 2]) split.add(pair(ids[k], ids[(k + 1) % 3]))
    else for (const i of ids) edge.add(keys[i])
  }
  const extra = Object.keys(g.attributes).filter((n) => !DONE.includes(n))
  const at: number[] = []
  const list = new Map<string, number[]>()
  const wide = (n: string): number => g.getAttribute(n).itemSize
  const read = (n: string, i: number): number[] => {
    const a = g.getAttribute(n)
    return Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k))
  }
  const all = ['normal', ...extra]
  for (let i = 0; i < pos.count; i++) at.push(pos.getX(i), pos.getY(i), pos.getZ(i))
  for (const n of all) {
    const out: number[] = []
    for (let i = 0; i < pos.count; i++) out.push(...read(n, i))
    list.set(n, out)
  }
  const bones: number[] = []
  const pulls: number[] = []
  for (let i = 0; i < pos.count; i++) {
    bones.push(...read('skinIndex', i))
    pulls.push(...read('skinWeight', i))
  }
  const faces: number[] = []
  const known = new Map<string, number>()
  const add = (c: readonly Corner[], w: readonly number[], spot: Vector3): number => {
    const used = c.filter((_, k) => w[k] > 0)
    if (used.length === 1) return used[0].i
    const name = used
      .map((x) => `${x.i}:${w[c.indexOf(x)]}`)
      .sort()
      .join()
    const old = used.length < 3 ? known.get(name) : undefined
    if (old !== undefined) return old
    const id = at.length / 3
    at.push(spot.x, spot.y, spot.z)
    for (const n of all) {
      const size = wide(n)
      const out = Array.from({ length: size }, () => 0)
      c.forEach((x, k) => read(n, x.i).forEach((value, m) => (out[m] += (value * w[k]) / level)))
      if (n === 'normal') {
        const l = Math.hypot(...out) || 1
        out.forEach((value, m) => (out[m] = value / l))
      }
      list.get(n)?.push(...out)
    }
    const held = new Map<number, number>()
    c.forEach((x, k) => {
      for (let m = 0; m < 4; m++) {
        const b = joint.getComponent(x.i, m)
        held.set(b, (held.get(b) ?? 0) + (weight.getComponent(x.i, m) * w[k]) / level)
      }
    })
    const best = [...held].sort((p, q) => q[1] - p[1]).slice(0, 4)
    const total = best.reduce((sum, b) => sum + b[1], 0) || 1
    for (let m = 0; m < 4; m++) {
      const b = best[m] as [number, number] | undefined
      bones.push(b ? b[0] : 0)
      pulls.push(b ? b[1] / total : 0)
    }
    if (used.length < 3) known.set(name, id)
    return id
  }
  chosen.forEach((yes, t) => {
    const ids = [0, 1, 2].map((k) => index.getX(t * 3 + k))
    const c = ids.map((i): Corner => ({
      i,
      at: new Vector3().fromBufferAttribute(pos, i),
      n: edge.has(keys[i]) ? null : (mean.get(keys[i]) ?? null),
    }))
    if (!yes) {
      const cut = [0, 1, 2].map((k) => split.has(pair(ids[k], ids[(k + 1) % 3])))
      if (!cut.some(Boolean)) {
        faces.push(...ids)
        return
      }
      const loop: number[] = []
      cut.forEach((torn, k) => {
        loop.push(ids[k])
        for (let j = 1; torn && j < level; j++) {
          const w = [0, 0, 0]
          w[k] = level - j
          w[(k + 1) % 3] = j
          loop.push(add(c, w, c[k].at.clone().lerp(c[(k + 1) % 3].at, j / level)))
        }
      })
      const third = level / 3
      const hub = add(c, [third, third, third], c[0].at.clone().add(c[1].at).add(c[2].at).divideScalar(3))
      loop.forEach((i, k) => faces.push(hub, i, loop[(k + 1) % loop.length]))
      return
    }
    const [A, B, C] = c
    const six = [pull(A, B), pull(B, A), pull(B, C), pull(C, B), pull(C, A), pull(A, C)]
    const middle = six.reduce((s, p) => s.add(p), new Vector3()).divideScalar(6)
    const flat = A.at.clone().add(B.at).add(C.at).divideScalar(3)
    middle.addScaledVector(middle.clone().sub(flat), 0.5)
    const spot = (u: number, w: number, z: number): Vector3 => {
      const [a, b, d] = [u / level, w / level, z / level]
      const out = A.at.clone().multiplyScalar(a ** 3)
      out.addScaledVector(B.at, b ** 3).addScaledVector(C.at, d ** 3)
      const mix = [a * a * b, b * b * a, b * b * d, d * d * b, d * d * a, a * a * d]
      six.forEach((p, k) => out.addScaledVector(p, 3 * mix[k]))
      return out.addScaledVector(middle, 6 * a * b * d)
    }
    const grid: number[][] = []
    for (let i = 0; i <= level; i++) {
      const row: number[] = []
      for (let j = 0; j <= level - i; j++) {
        const w = [level - i - j, i, j]
        row.push(add(c, w, spot(w[0], w[1], w[2])))
      }
      grid.push(row)
    }
    for (let i = 0; i < level; i++)
      for (let j = 0; j < level - i; j++) {
        faces.push(grid[i][j], grid[i + 1][j], grid[i][j + 1])
        if (j < level - i - 1) faces.push(grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
      }
  })
  const out = new BufferGeometry()
  out.setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
  for (const n of all) out.setAttribute(n, new BufferAttribute(new Float32Array(list.get(n) ?? []), wide(n)))
  out.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(bones), 4))
  out.setAttribute('skinWeight', new BufferAttribute(new Float32Array(pulls), 4))
  out.setIndex(faces)
  return out
}
