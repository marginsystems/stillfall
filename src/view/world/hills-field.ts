import { BufferAttribute, BufferGeometry } from 'three'
import { ease, fbm, finish, landform, noise, terraced } from './hills-land.ts'

const SIDES = 512
const TAU = Math.PI * 2

export interface Ground {
  y: number
  n: [number, number, number]
}

export interface Field {
  sides: number
  rings: Float32Array
  pos: Float32Array
  nor: Float32Array
  shade: Float32Array
  at(x: number, z: number): number
  sun(x: number, y: number, z: number): number
  slope(x: number, z: number): number
  foot(x: number, z: number): Ground
}

function ringRadii(inner: number): Float32Array {
  const out: number[] = []
  const start = inner * 0.98
  for (let i = 0; i < 20; i++) out.push(start + ((220 - start) * i) / 20)
  let r = 220
  while (r < 2400) {
    out.push(r)
    r += Math.max(6, r * 0.014)
  }
  if (out.length % 2 === 1) {
    out.push(r)
    r += r * 0.014
  }
  out.push(r)
  return new Float32Array(out)
}

export function buildField(inner: number, toSun: [number, number, number]): Field {
  const rings = ringRadii(inner)
  const count = rings.length
  const total = count * SIDES
  const pos = new Float32Array(total * 3)
  const nor = new Float32Array(total * 3)
  const shade = new Float32Array(total * 4)
  const cos = new Float32Array(SIDES)
  const sin = new Float32Array(SIDES)
  for (let s = 0; s < SIDES; s++) {
    cos[s] = Math.cos((s / SIDES) * TAU)
    sin[s] = Math.sin((s / SIDES) * TAU)
  }
  for (let r = 0; r < count; r++) {
    const d = rings[r]
    const round = Math.min(1, r / 16)
    for (let s = 0; s < SIDES; s++) {
      const sq = 1 / Math.max(Math.abs(cos[s]), Math.abs(sin[s]))
      const k = sq + (1 - sq) * round
      const o = (r * SIDES + s) * 3
      pos[o] = cos[s] * d * k
      pos[o + 2] = sin[s] * d * k
      if (r % 2 === 0 && s % 2 === 0) pos[o + 1] = landform(pos[o], pos[o + 2])
    }
  }
  const Y = (r: number, s: number): number =>
    pos[(Math.min(count - 1, Math.max(0, r)) * SIDES + (s & (SIDES - 1))) * 3 + 1]
  const mid = (a: number, b: number, c: number, d: number): number => (9 * (b + c) - a - d) / 16
  for (let r = 0; r < count; r += 2)
    for (let s = 1; s < SIDES; s += 2)
      pos[(r * SIDES + s) * 3 + 1] = mid(Y(r, s - 3), Y(r, s - 1), Y(r, s + 1), Y(r, s + 3))
  for (let r = 1; r < count; r += 2)
    for (let s = 0; s < SIDES; s++)
      pos[(r * SIDES + s) * 3 + 1] = mid(Y(r - 3, s), Y(r - 1, s), Y(r + 1, s), Y(r + 3, s))
  for (let o = 0; o < pos.length; o += 3) {
    const x = pos[o]
    const z = pos[o + 2]
    const h = pos[o + 1]
    pos[o + 1] = o < SIDES * 3 ? -0.05 : finish(x, z, h + (noise(x / 17, z / 17) - 0.5) * 1.6 * ease(20, 80, h))
  }

  const LUT = 2600
  const lut = new Uint16Array(LUT)
  for (let m = 0, r = 0; m < LUT; m++) {
    while (r < count - 2 && rings[r + 1] <= m) r++
    lut[m] = r
  }
  const H = (r: number, s: number): number => pos[(r * SIDES + (s & (SIDES - 1))) * 3 + 1]

  const at = (x: number, z: number): number => {
    const d = Math.sqrt(x * x + z * z)
    if (d >= rings[count - 1] - 1) return 0
    if (d <= rings[0]) return 0
    let r = lut[d | 0]
    while (rings[r + 1] <= d) r++
    const fr = (d - rings[r]) / (rings[r + 1] - rings[r])
    let a = Math.atan2(z, x) / TAU
    if (a < 0) a += 1
    const fs0 = a * SIDES
    const s = fs0 | 0
    const fs = fs0 - s
    const h00 = H(r, s)
    const h01 = H(r, s + 1)
    const h10 = H(r + 1, s)
    const h11 = H(r + 1, s + 1)
    return fs + fr <= 1
      ? h00 + (h01 - h00) * fs + (h10 - h00) * fr
      : h11 + (h10 - h11) * (1 - fs) + (h01 - h11) * (1 - fr)
  }

  const flat = Math.hypot(toSun[0], toSun[2])
  const sx = toSun[0] / flat
  const sz = toSun[2] / flat
  const rise = toSun[1] / flat

  const G = 224
  const HALF = 2400
  const step = (2 * HALF) / G
  const grid = new Float32Array((G + 1) * (G + 1))
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) grid[j * (G + 1) + i] = at(i * step - HALF, j * step - HALF)
  const coarse = (x: number, z: number): number => {
    const u = (x + HALF) / step
    const v = (z + HALF) / step
    if (u < 0 || v < 0 || u >= G || v >= G) return 0
    const i = u | 0
    const j = v | 0
    const o = j * (G + 1) + i
    const fu = u - i
    const a = grid[o] + (grid[o + 1] - grid[o]) * fu
    const b = grid[o + G + 1] + (grid[o + G + 2] - grid[o + G + 1]) * fu
    return a + (b - a) * (v - j)
  }

  const sun = (x: number, y: number, z: number): number => {
    let clear = 1
    let t = 14
    while (t < 1300) {
      const ray = y + rise * t
      if (ray > 650) break
      const gap = ray - coarse(x + sx * t, z + sz * t)
      const c = 0.5 + gap / (t * 0.08 + 3)
      if (c < clear) {
        clear = c
        if (clear <= 0) return 0
      }
      t = t * 1.3 + 8
    }
    return clear
  }

  const slope = (x: number, z: number): number => {
    const e = 5
    return Math.hypot(at(x + e, z) - at(x - e, z), at(x, z + e) - at(x, z - e)) / (2 * e)
  }

  const foot = (x: number, z: number): Ground => {
    const d = Math.sqrt(x * x + z * z)
    const sq = d / Math.max(Math.abs(x), Math.abs(z))
    const reach = (r: number): number => rings[r] * (sq + (1 - sq) * Math.min(1, r / 16))
    let r = 0
    while (r < 24 && reach(r + 1) <= d) r++
    const turn = ((Math.atan2(z, x) / TAU + 1) % 1) * SIDES
    const s = Math.floor(turn)
    const fs = turn - s
    const fr = Math.min(1, Math.max(0, (d - reach(r)) / (reach(r + 1) - reach(r))))
    const flip = fs + fr > 1 ? 1 : 0
    const u = Math.abs(flip - fs)
    const v = Math.abs(flip - fr)
    const a = ((r + flip) * SIDES + ((s + flip) & (SIDES - 1))) * 3
    const b = ((r + flip) * SIDES + ((s + 1 - flip) & (SIDES - 1))) * 3
    const c = ((r + 1 - flip) * SIDES + ((s + flip) & (SIDES - 1))) * 3
    const w = 1 - u - v
    const blend = (from: Float32Array, k: number): number => from[a + k] * w + from[b + k] * u + from[c + k] * v
    return { y: blend(pos, 1), n: [blend(nor, 0), blend(nor, 1), blend(nor, 2)] }
  }

  const dirs: [number, number][] = []
  for (let k = 0; k < 6; k++) dirs.push([Math.cos((k / 6) * TAU + 0.3), Math.sin((k / 6) * TAU + 0.3)])
  const reaches = [20, 50, 120]

  for (let r = 0; r < count; r++) {
    const d = rings[r]
    const r0 = Math.max(0, r - 1)
    const r1 = Math.min(count - 1, r + 1)
    const arc = (d * TAU) / SIDES
    const span = rings[r1] - rings[r0]
    const far = ease(200, 320, d)
    const grow = 1 + d / 1200
    for (let s = 0; s < SIDES; s++) {
      const i = r * SIDES + s
      const o = i * 3
      const x = pos[o]
      const y = pos[o + 1]
      const z = pos[o + 2]
      const gr = (H(r1, s) - H(r0, s)) / span
      const gt = (H(r, s + 1) - H(r, s - 1)) / (2 * arc)
      const gx = gr * cos[s] - gt * sin[s]
      const gz = gr * sin[s] + gt * cos[s]
      const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1)
      nor[o] = -gx * inv
      nor[o + 1] = inv
      nor[o + 2] = -gz * inv
      const q = i * 4
      if (far === 0) {
        shade[q] = 1
        shade[q + 1] = 1
        continue
      }
      if ((s & 1) === 1 || (r & 1) === 1) continue
      const facing = nor[o] * toSun[0] + nor[o + 1] * toSun[1] + nor[o + 2] * toSun[2]
      const lit = facing < -0.2 ? 0 : sun(x, y + 3, z)
      const base = coarse(x, z)
      let occ = 0
      let avg = 0
      for (let k = 0; k < 6; k++) {
        let top = 0
        for (let m = 0; m < 3; m++) {
          const reach = reaches[m] * grow
          const dh = coarse(x + dirs[k][0] * reach, z + dirs[k][1] * reach) - base
          if (m === 1) avg += dh / grow
          const g = dh / reach
          if (g > top) top = g
        }
        occ += top / Math.sqrt(1 + top * top)
      }
      const patch = fbm(x / 160 + 31, z / 160, 3)
      const green = Math.min(1, Math.max(0, (patch - 0.42) * 3 + avg * 0.0107 + 0.3 - y / 500))
      shade[q] = 1 + (lit - 1) * far
      shade[q + 1] = 1 - (occ / 6) * far
      shade[q + 2] = green * far
      shade[q + 3] = terraced(x, z) * ease(4, 14, y)
    }
  }
  for (let pass = 0; pass < 2; pass++)
    for (let r = pass; r < count; r += 2) {
      if (rings[r] <= 200) continue
      for (let s = 1 - pass; s < SIDES; s += 2 - pass) {
        const q = (r * SIDES + s) * 4
        const a = pass ? q - SIDES * 4 : q - 4
        const b = pass ? q + SIDES * 4 : (r * SIDES + ((s + 1) & (SIDES - 1))) * 4
        for (let c = 0; c < 4; c++) shade[q + c] = (shade[a + c] + shade[b + c]) / 2
      }
    }
  return { sides: SIDES, rings, pos, nor, shade, at, sun, slope, foot }
}

export function fieldGeometry(f: Field): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(f.pos, 3))
  g.setAttribute('normal', new BufferAttribute(f.nor, 3))
  g.setAttribute('aShade', new BufferAttribute(f.shade, 4))
  const rows = f.rings.length - 1
  const idx = new Uint32Array(rows * f.sides * 6)
  let o = 0
  for (let r = 0; r < rows; r++)
    for (let s = 0; s < f.sides; s++) {
      const i = r * f.sides + s
      const j = r * f.sides + ((s + 1) % f.sides)
      idx[o++] = i
      idx[o++] = j
      idx[o++] = i + f.sides
      idx[o++] = j
      idx[o++] = j + f.sides
      idx[o++] = i + f.sides
    }
  g.setIndex(new BufferAttribute(idx, 1))
  return g
}
