import { floorAt, gap, near, STEP_UP } from './collide.ts'
import type { Box, Field } from './collide.ts'
import type { Vec3 } from './level.ts'

const SIZE = 0.5
const LAYERS = 4
const BODY = 0.3
const TALL = 1.7
const CLIMB = 0.8
const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

export interface Nav {
  n: number
  half: number
  height: Float32Array
  count: Uint8Array
  links: Int32Array
  zone: Int32Array
  cost: Float32Array
  from: Int32Array
  mark: Uint32Array
  closed: Uint32Array
  run: number
}

const centre = (nav: Nav, i: number): number => (i + 0.5) * SIZE - nav.half
const index = (nav: Nav, v: number): number => Math.max(0, Math.min(nav.n - 1, Math.floor((v + nav.half) / SIZE)))

function column(f: Field, x: number, z: number, boxes: Box[]): number[] {
  near(f, x, z, BODY, boxes)
  const floors = [0]
  const here = boxes.filter((b) => b.move && gap(b, x, z) < BODY)
  for (const b of here) if (b.top > 0.05 && gap(b, x, z) === 0) floors.push(b.top)
  floors.sort((a, b) => a - b)
  const out: number[] = []
  for (const y of floors) {
    if (out.length && y - out[out.length - 1] < 0.05) continue
    let free = true
    for (const b of here) {
      if (b.bottom >= y + TALL) continue
      const inside = gap(b, x, z) === 0
      if (b.top > y + (inside ? 0.05 : 0.6)) {
        free = false
        break
      }
    }
    if (free) out.push(y)
    if (out.length === LAYERS) break
  }
  return out
}

export function createNav(f: Field): Nav {
  const half = f.level.half
  const n = Math.ceil((half * 2) / SIZE)
  const total = n * n * LAYERS
  const nav: Nav = {
    n,
    half,
    height: new Float32Array(total),
    count: new Uint8Array(n * n),
    links: new Int32Array(total * 8).fill(-1),
    zone: new Int32Array(total).fill(-1),
    cost: new Float32Array(total),
    from: new Int32Array(total),
    mark: new Uint32Array(total),
    closed: new Uint32Array(total),
    run: 0,
  }
  const boxes: Box[] = []
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const ys = column(f, centre(nav, i), centre(nav, j), boxes)
      const c = j * n + i
      nav.count[c] = ys.length
      ys.forEach((y, k) => (nav.height[c * LAYERS + k] = y))
    }
  const link = (node: number, i: number, j: number): number => {
    if (i < 0 || j < 0 || i >= n || j >= n) return -1
    const c = j * n + i
    const y = nav.height[node]
    for (let k = 0; k < nav.count[c]; k++) {
      const m = c * LAYERS + k
      const rise = Math.abs(nav.height[m] - y)
      if (rise <= STEP_UP) return m
      if (rise <= CLIMB) {
        const p = pointOf(nav, node)
        const low = Math.min(y, nav.height[m])
        const mid = floorAt(f, (p[0] + centre(nav, i)) / 2, (p[2] + centre(nav, j)) / 2, low, 0.01)
        if (mid > low + 0.05 && low + rise - mid <= STEP_UP) return m
      }
    }
    return -1
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const c = j * n + i
      for (let k = 0; k < nav.count[c]; k++) {
        const node = c * LAYERS + k
        DIRS.forEach(([di, dj], d) => {
          const m = link(node, i + di, j + dj)
          if (m < 0) return
          if (d >= 4 && (link(node, i + di, j) < 0 || link(node, i, j + dj) < 0)) return
          nav.links[node * 8 + d] = m
        })
      }
    }
  let best = -1
  let bestSize = 0
  let zone = 0
  const stack: number[] = []
  for (let c = 0; c < n * n; c++)
    for (let k = 0; k < nav.count[c]; k++) {
      const start = c * LAYERS + k
      if (nav.zone[start] >= 0) continue
      let size = 0
      nav.zone[start] = zone
      stack.push(start)
      while (stack.length) {
        const node = stack.pop() ?? 0
        size++
        for (let d = 0; d < 8; d++) {
          const m = nav.links[node * 8 + d]
          if (m >= 0 && nav.zone[m] < 0) {
            nav.zone[m] = zone
            stack.push(m)
          }
        }
      }
      if (size > bestSize) {
        bestSize = size
        best = zone
      }
      zone++
    }
  for (let i = 0; i < total; i++) nav.zone[i] = nav.zone[i] === best ? 1 : 0
  return nav
}

export function pointOf(nav: Nav, node: number): Vec3 {
  const c = Math.floor(node / LAYERS)
  return [centre(nav, c % nav.n), nav.height[node], centre(nav, Math.floor(c / nav.n))]
}

export function locate(nav: Nav, p: Vec3, range = 6): number {
  const ci = index(nav, p[0])
  const cj = index(nav, p[2])
  let best = -1
  let score = Infinity
  for (let r = 0; r <= range; r++) {
    for (let j = cj - r; j <= cj + r; j++)
      for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= nav.n || j >= nav.n) continue
        const c = j * nav.n + i
        for (let k = 0; k < nav.count[c]; k++) {
          const node = c * LAYERS + k
          if (!nav.zone[node]) continue
          const dy = Math.abs(nav.height[node] - p[1])
          if (dy > 1.2) continue
          const s = Math.hypot(centre(nav, i) - p[0], centre(nav, j) - p[2]) + dy * 2
          if (s < score) {
            score = s
            best = node
          }
        }
      }
    if (best >= 0 && r >= 1) break
  }
  return best
}

export const reachable = (nav: Nav, p: Vec3): boolean => locate(nav, p, 3) >= 0

class Heap {
  nodes: number[] = []
  keys: number[] = []
  push(node: number, key: number): void {
    let i = this.nodes.length
    this.nodes.push(node)
    this.keys.push(key)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.keys[p] <= key) break
      this.nodes[i] = this.nodes[p]
      this.keys[i] = this.keys[p]
      i = p
    }
    this.nodes[i] = node
    this.keys[i] = key
  }
  pop(): number {
    const top = this.nodes[0]
    const node = this.nodes.pop() ?? 0
    const key = this.keys.pop() ?? 0
    const n = this.nodes.length
    if (n) {
      let i = 0
      for (;;) {
        let c = i * 2 + 1
        if (c >= n) break
        if (c + 1 < n && this.keys[c + 1] < this.keys[c]) c++
        if (this.keys[c] >= key) break
        this.nodes[i] = this.nodes[c]
        this.keys[i] = this.keys[c]
        i = c
      }
      this.nodes[i] = node
      this.keys[i] = key
    }
    return top
  }
}

function walkable(nav: Nav, a: number, b: number): boolean {
  const p = pointOf(nav, a)
  const q = pointOf(nav, b)
  const steps = Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / (SIZE * 0.5))
  let y = p[1]
  for (let s = 1; s <= steps; s++) {
    const t = s / steps
    const x = p[0] + (q[0] - p[0]) * t
    const z = p[2] + (q[2] - p[2]) * t
    let found = false
    for (const [ox, oz] of [
      [0, 0],
      [0.2, 0.2],
      [-0.2, -0.2],
      [0.2, -0.2],
      [-0.2, 0.2],
    ]) {
      const c = index(nav, z + oz) * nav.n + index(nav, x + ox)
      let ok = false
      for (let k = 0; k < nav.count[c]; k++) {
        const h = nav.height[c * LAYERS + k]
        if (Math.abs(h - y) <= STEP_UP && nav.zone[c * LAYERS + k]) {
          if (!found) y = h
          ok = found = true
          break
        }
      }
      if (!ok) return false
    }
  }
  return Math.abs(y - q[1]) <= STEP_UP
}

export function findPath(nav: Nav, from: Vec3, to: Vec3, limit = 60000): Vec3[] {
  const a = locate(nav, from)
  const b = locate(nav, to)
  if (a < 0 || b < 0) return []
  const goal = pointOf(nav, b)
  const run = ++nav.run
  const heap = new Heap()
  const guess = (node: number): number => {
    const c = (node / LAYERS) | 0
    const dx = Math.abs(centre(nav, c % nav.n) - goal[0])
    const dz = Math.abs(centre(nav, (c / nav.n) | 0) - goal[2])
    return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz) + Math.abs(nav.height[node] - goal[1])) * 1.15
  }
  nav.cost[a] = 0
  nav.from[a] = -1
  nav.mark[a] = run
  heap.push(a, guess(a))
  let seen = 0
  while (heap.nodes.length) {
    const node = heap.pop()
    if (node === b) break
    if (nav.closed[node] === run) continue
    nav.closed[node] = run
    if (++seen > limit) return []
    for (let d = 0; d < 8; d++) {
      const m = nav.links[node * 8 + d]
      if (m < 0 || nav.closed[m] === run) continue
      const g = nav.cost[node] + (d < 4 ? SIZE : SIZE * 1.414)
      if (nav.mark[m] === run && g >= nav.cost[m]) continue
      nav.mark[m] = run
      nav.cost[m] = g
      nav.from[m] = node
      heap.push(m, g + guess(m))
    }
  }
  if (nav.mark[b] !== run) return []
  const chain: number[] = []
  for (let node = b; node >= 0; node = nav.from[node]) chain.push(node)
  chain.reverse()
  const out: Vec3[] = []
  let i = 0
  while (i < chain.length - 1) {
    let j = Math.min(chain.length - 1, i + 40)
    while (j > i + 1 && !walkable(nav, chain[i], chain[j])) j = j - i > 8 ? i + ((j - i) >> 1) : j - 1
    out.push(pointOf(nav, chain[j]))
    i = j
  }
  if (!out.length) out.push(goal)
  return out
}
