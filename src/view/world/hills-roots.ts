import { BufferAttribute } from 'three'
import type { BufferGeometry, TypedArray } from 'three'
import type { Field } from './hills-field.ts'
import { height } from './land.ts'

const TRUNK = { sides: 7, sunk: 0.2, thin: 0.15, thick: 0.34, slack: 0.15 }
const FLARE = [
  { up: 0.52, wide: 0.96 },
  { up: 0.36, wide: 1.1 },
  { up: 0.22, wide: 1.36 },
  { up: 0.11, wide: 1.8 },
  { up: 0.02, wide: 2.5 },
  { up: -0.12, wide: 3.5 },
]
const AROUND = 20

export interface Root {
  x: number
  z: number
  r: number
}

interface Trunk {
  root: Root
  first: number
  y: number
  lean: [number, number, number]
}

function trunks(g: BufferGeometry): Trunk[] {
  const p = g.getAttribute('position')
  const out: Trunk[] = []
  const { sides } = TRUNK
  const closed = (i: number): boolean =>
    Math.abs(p.getX(i) - p.getX(i + sides)) < 1e-3 &&
    Math.abs(p.getY(i) - p.getY(i + sides)) < 1e-3 &&
    Math.abs(p.getZ(i) - p.getZ(i + sides)) < 1e-3
  const middle = (i: number): [number, number, number] => {
    const c: [number, number, number] = [0, 0, 0]
    for (let k = i; k < i + sides; k++) {
      c[0] += p.getX(k) / sides
      c[1] += p.getY(k) / sides
      c[2] += p.getZ(k) / sides
    }
    return c
  }
  for (let i = 0; i + sides * 2 + 1 < p.count; i++) {
    if (!closed(i) || !closed(i + sides + 1)) continue
    const [x, y, z] = middle(i)
    if (Math.abs(y + TRUNK.sunk - height(x, z)) > TRUNK.slack) continue
    let low = Infinity
    let high = 0
    for (let k = i; k < i + sides; k++) {
      const r = Math.hypot(p.getX(k) - x, p.getY(k) - y, p.getZ(k) - z)
      low = Math.min(low, r)
      high = Math.max(high, r)
    }
    if (low < TRUNK.thin || high > TRUNK.thick || high > low * 1.04) continue
    const next = middle(i + sides + 1)
    const l = Math.hypot(next[0] - x, next[1] - y, next[2] - z)
    if (next[1] - y < l * 0.7) continue
    out.push({
      root: { x, z, r: high },
      first: i,
      y,
      lean: [(next[0] - x) / (next[1] - y), l, (next[2] - z) / (next[1] - y)],
    })
  }
  return out
}

function widen(a: BufferAttribute, extra: number): BufferAttribute {
  const old = a.array
  const Kind = old.constructor as new (n: number) => TypedArray
  const array = new Kind(old.length + extra * a.itemSize)
  array.set(old)
  return new BufferAttribute(array, a.itemSize, a.normalized)
}

export function growRoots(g: BufferGeometry, f: Field): Root[] {
  const index = g.index
  const found = trunks(g)
  if (!index || !found.length) return []
  const start = g.getAttribute('position').count
  const ring = AROUND + 1
  const extra = found.length * FLARE.length * ring
  for (const [name, a] of Object.entries(g.attributes)) g.setAttribute(name, widen(a as BufferAttribute, extra))
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const uv = g.getAttribute('uv')
  const same = Object.keys(g.attributes)
    .filter((name) => !['position', 'normal', 'uv'].includes(name))
    .map((name) => g.getAttribute(name))
  const faces: number[] = []
  let o = start
  for (const { root, first, y, lean } of found) {
    const ground = f.foot(root.x, root.z).y
    const up = first + TRUNK.sides + 1
    const along = (uv.getY(up) - uv.getY(first)) / lean[1]
    const around = uv.getX(first + TRUNK.sides) - uv.getX(first)
    FLARE.forEach(({ up: lift, wide }, k) => {
      const below = FLARE[Math.min(FLARE.length - 1, k + 1)]
      const above = FLARE[Math.max(0, k - 1)]
      const tilt = (below.wide - above.wide) * root.r * (1 / (above.up - below.up))
      for (let i = 0; i < ring; i++) {
        const a = (i / AROUND) * Math.PI * 2
        const toe = 0.5 + 0.5 * Math.cos(a * 5 + root.x + Math.sin(a * 2 + root.z) * 0.9)
        const r = root.r * (1 + (wide - 1) * (k < 2 ? 1 : 0.35 + 0.95 * toe * toe))
        const flat = Math.min(1, k / 3)
        const x0 = root.x + Math.cos(a) * r
        const z0 = root.z + Math.sin(a) * r
        const h = ground + (f.foot(x0, z0).y - ground) * flat + lift
        pos.setXYZ(o, x0 + lean[0] * (h - y), h, z0 + lean[2] * (h - y))
        const l = Math.hypot(1, tilt)
        nor.setXYZ(o, Math.cos(a) / l, tilt / l, Math.sin(a) / l)
        uv.setXY(o, uv.getX(first) + (around * i) / AROUND, uv.getY(first) + along * (h - y))
        for (const s of same) for (let c = 0; c < s.itemSize; c++) s.setComponent(o, c, s.getComponent(first, c))
        if (k + 1 < FLARE.length && i < AROUND) faces.push(o, o + 1, o + ring, o + 1, o + ring + 1, o + ring)
        o++
      }
    })
  }
  const all = o > 65535 ? new Uint32Array(index.count + faces.length) : new Uint16Array(index.count + faces.length)
  all.set(index.array)
  all.set(faces, index.count)
  g.setIndex(new BufferAttribute(all, 1))
  return found.map((t) => t.root)
}
