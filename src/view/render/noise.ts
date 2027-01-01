export function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function blueNoise(size: number, seed: number): Float32Array {
  const n = size * size
  const rand = seeded(seed)
  const energy = new Float32Array(n)
  const taken = new Uint8Array(n)
  const rank = new Float32Array(n)
  const reach = 5
  const kernel: number[] = []
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) kernel.push(Math.exp(-(x * x + y * y) / (2 * 1.6 * 1.6)))
  const mask = size - 1
  const bits = Math.round(Math.log2(size))
  for (let i = 0; i < n; i++) energy[i] = rand() * 1e-3
  for (let r = 0; r < n; r++) {
    let best = -1
    let low = Infinity
    for (let i = 0; i < n; i++)
      if (!taken[i] && energy[i] < low) {
        low = energy[i]
        best = i
      }
    taken[best] = 1
    rank[best] = (r + 0.5) / n
    const bx = best & mask
    const by = best >> bits
    let k = 0
    for (let y = -reach; y <= reach; y++) {
      const row = ((by + y) & mask) * size
      for (let x = -reach; x <= reach; x++) energy[row + ((bx + x) & mask)] += kernel[k++]
    }
  }
  return rank
}

export function cloudNoise(size: number, seed: number): Float32Array {
  const rand = seeded(seed)
  const out = new Float32Array(size * size)
  let amp = 0.5
  for (let cells = 4; cells <= size / 2; cells *= 2) {
    const grid = Float32Array.from({ length: cells * cells }, rand)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells
        const fy = (y / size) * cells
        const ix = Math.floor(fx)
        const iy = Math.floor(fy)
        let tx = fx - ix
        let ty = fy - iy
        tx = tx * tx * (3 - 2 * tx)
        ty = ty * ty * (3 - 2 * ty)
        const x1 = (ix + 1) % cells
        const y1 = (iy + 1) % cells
        const a = grid[iy * cells + ix] + (grid[iy * cells + x1] - grid[iy * cells + ix]) * tx
        const b = grid[y1 * cells + ix] + (grid[y1 * cells + x1] - grid[y1 * cells + ix]) * tx
        out[y * size + x] += (a + (b - a) * ty) * amp
      }
    amp *= 0.55
  }
  let lo = Infinity
  let hi = -Infinity
  for (const v of out) {
    lo = Math.min(lo, v)
    hi = Math.max(hi, v)
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / Math.max(1e-6, hi - lo)
  return out
}
