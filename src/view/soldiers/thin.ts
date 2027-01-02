import { BufferAttribute, BufferGeometry, Vector3 } from 'three'

const UV = 5

export function thin(g: BufferGeometry, cell: number): BufferGeometry {
  const index = g.getIndex()
  const pos = g.getAttribute('position')
  const names = Object.keys(g.attributes)
  const has = (n: string): boolean => names.includes(n)
  const joint = has('skinIndex') ? g.getAttribute('skinIndex') : null
  const weight = has('skinWeight') ? g.getAttribute('skinWeight') : null
  const uv = has('uv') ? g.getAttribute('uv') : null
  const tag = has('aTag') ? g.getAttribute('aTag') : null
  const bone = (i: number): number => {
    if (!joint || !weight) return 0
    let best = 0
    for (let m = 1; m < 4; m++) if (weight.getComponent(i, m) > weight.getComponent(i, best)) best = m
    return joint.getComponent(i, best)
  }
  const near = (x: number): number => Math.round(x / cell)
  const own = new Map<string, number>()
  const lead: number[] = []
  const count: number[] = []
  const at: Vector3[] = []
  const up: Vector3[] = []
  const v = new Vector3()
  const normal = g.getAttribute('normal')
  const home = new Uint32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const key = [
      near(pos.getX(i)),
      near(pos.getY(i)),
      near(pos.getZ(i)),
      bone(i),
      uv ? Math.round(uv.getX(i) * UV) : 0,
      uv ? Math.round(uv.getY(i) * UV) : 0,
      tag ? Math.round(tag.getX(i)) : 0,
    ].join()
    let k = own.get(key)
    if (k === undefined) {
      k = lead.length
      own.set(key, k)
      lead.push(i)
      count.push(0)
      at.push(new Vector3())
      up.push(new Vector3())
    }
    home[i] = k
    count[k]++
    at[k].add(v.fromBufferAttribute(pos, i))
    up[k].add(v.fromBufferAttribute(normal, i))
  }
  const faces: number[] = []
  const done = new Set<string>()
  const total = index ? index.count : pos.count
  for (let t = 0; t < total; t += 3) {
    const f = [0, 1, 2].map((m) => home[index ? index.getX(t + m) : t + m])
    if (f[0] === f[1] || f[1] === f[2] || f[2] === f[0]) continue
    const key = [...f].sort((a, b) => a - b).join()
    if (done.has(key)) continue
    done.add(key)
    faces.push(...f)
  }
  const out = new BufferGeometry()
  at.forEach((p, k) => p.divideScalar(count[k]))
  up.forEach((n, k) => {
    if (n.length() < 0.05) n.fromBufferAttribute(normal, lead[k])
    n.normalize()
  })
  for (const n of names) {
    const from = g.getAttribute(n)
    const size = from.itemSize
    const list: number[] = []
    lead.forEach((i, k) => {
      if (n === 'position') list.push(...at[k].toArray())
      else if (n === 'normal') list.push(...up[k].toArray())
      else for (let m = 0; m < size; m++) list.push(from.getComponent(i, m))
    })
    out.setAttribute(n, new BufferAttribute(n === 'skinIndex' ? new Uint8Array(list) : new Float32Array(list), size))
  }
  out.setIndex(faces)
  return out
}
