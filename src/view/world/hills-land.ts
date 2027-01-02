import { mix } from '../../sim/vec.ts'
import { CORE, height } from './land.ts'

export type Spot = [number, number]

const RAD = Math.PI / 180

export const ease = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function polar(bearing: number, r: number): Spot {
  return [Math.sin(bearing * RAD) * r, -Math.cos(bearing * RAD) * r]
}

export function dice(seed: number): () => number {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

const LATTICE = new Float32Array(256 * 256).map(dice(91))

const fade = (t: number): number => t * t * (3 - 2 * t)

export function noise(x: number, y: number): number {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const a = fade(x - i)
  const lo = (i & 255) | ((j & 255) << 8)
  const hi = (i + 1) & 255
  const up = ((j + 1) & 255) << 8
  const row = (lo & 0xff00) | hi
  const top = up | (i & 255)
  const near = LATTICE[lo] + (LATTICE[row] - LATTICE[lo]) * a
  const far = LATTICE[top] + (LATTICE[up | hi] - LATTICE[top]) * a
  return near + (far - near) * fade(y - j)
}

export function fbm(x: number, y: number, octaves: number): number {
  let s = 0
  let a = 0.5
  let t = 0
  for (let o = 0; o < octaves; o++) {
    s += noise(x, y) * a
    t += a
    const nx = (x * 0.8 - y * 0.6) * 2.03 + 17.1
    y = (x * 0.6 + y * 0.8) * 2.03 + 5.3
    x = nx
    a *= 0.5
  }
  return s / t
}

export interface Hill {
  at: Spot
  top: number
  len: number
  front: number
  back: number
  turn: number
  cap: number
  rough: number
  peak: number
  tx: number
  tz: number
  reach: number
  seed: number
}

interface Extra {
  back?: number
  turn?: number
  cap?: number
  rough?: number
  peak?: number
  at?: Spot
}

const ALL: Hill[] = []

function hill(bearing: number, r: number, top: number, len: number, front: number, e: Extra = {}): Hill {
  const at = e.at ?? polar(bearing, r)
  const a = Math.atan2(at[0], -at[1]) + (e.turn ?? 0) * RAD
  const back = e.back ?? front
  const h: Hill = {
    at,
    top,
    len,
    front,
    back,
    turn: e.turn ?? 0,
    cap: e.cap ?? 0.06,
    rough: e.rough ?? 1,
    peak: e.peak ?? 0,
    tx: Math.cos(a),
    tz: Math.sin(a),
    reach: len + Math.max(front, back) * 1.2,
    seed: ALL.length * 7.31 + 0.5,
  }
  ALL.push(h)
  return h
}

export function onHill(h: Hill, along: number, out: number): Spot {
  return [h.at[0] + h.tx * along + h.tz * out, h.at[1] + h.tz * along - h.tx * out]
}

function smax(a: number, b: number, k: number): number {
  const m = Math.max(k - Math.abs(a - b), 0) / k
  return Math.max(a, b) + m * m * k * 0.25
}

function lift(h: Hill, x: number, z: number): number {
  const dx = x - h.at[0]
  const dz = z - h.at[1]
  const t = dx * h.tx + dz * h.tz
  const n = dx * h.tz - dz * h.tx
  const reach = n < 0 ? h.front : h.back
  const over = Math.max(Math.abs(t) - h.len, 0) / (h.front * 0.9)
  const nn = n / reach
  let d = Math.sqrt(over * over + nn * nn)
  if (d > 1.2) return 0
  const body = ease(0.08, 0.55, d) * h.rough
  const scale = 80 + h.front * 0.3
  const across = t / scale + h.seed
  const down = n / h.front
  const spur = noise(across, down * 0.9 + h.seed) - 0.5
  const rill = 0.25 - Math.abs(noise(across * 2.3 + 40, down * 1.6 + 9) * 2 - 1) * 0.5
  d += (spur * 0.26 + rill * 0.14) * body * Math.min(1, (1.2 - d) * 4)
  const s = Math.min(1, Math.max(0, (1 - d) / (1 - h.cap)))
  if (s === 0) return 0
  const crown = s * s * (3 - 2 * s)
  let shape = crown * 0.55 + s * s * (2 - s) * 0.45
  if (h.peak > 0) {
    const ridge = 1 - Math.abs(noise(across * 1.7 + 70, down * 1.4 + 3) * 2 - 1)
    const crag = 1 - Math.abs(noise(x / 90 + 11, z / 90) * 2 - 1)
    shape = mix(shape, s * (0.4 + 0.6 * s) * 1.1 * (0.62 + 0.4 * ridge * ridge + 0.14 * crag), h.peak)
  }
  const sag = 1 - 0.22 * h.rough * noise(t / (90 + reach * 0.4) + h.seed, 3.3 + h.seed)
  return h.top * shape * sag * 1.08
}

export const CHIMNEYS: Spot[] = [
  [180, -200],
  [-200, 160],
  [230, 20],
]
export const COOLERS: [number, number, number, number][] = [
  [-330, -260, 80, 32],
  [-380, -170, 70, 28],
]

export const HILLS = {
  observatory: hill(23, 640, 118, 25, 300, { turn: -6, cap: 0.13, rough: 0.4 }),
  bench: hill(34, 590, 88, 35, 240, { turn: -8, cap: 0.2, rough: 0.4 }),
  abutmentW: hill(171.5, 760, 64, 15, 140, { cap: 0.25, rough: 0.4 }),
  abutmentE: hill(-173.5, 760, 84, 15, 140, { cap: 0.25, rough: 0.4 }),
  dishes: hill(70, 660, 108, 120, 270, { cap: 0.1, rough: 0.35 }),
  foot: hill(86, 420, 40, 15, 110, { cap: 0.3, rough: 0.3 }),
  summit: hill(108, 680, 165, 25, 300, { cap: 0.1, rough: 0.7, peak: 0.35 }),
  southeast: hill(130, 600, 96, 60, 260, { turn: 10, cap: 0.1, rough: 0.7 }),
  hamlet: hill(152, 500, 56, 55, 200, { cap: 0.22, rough: 0.4 }),
  passE: hill(166, 720, 140, 60, 300, { turn: -15, peak: 0.25 }),
  passW: hill(-164, 680, 118, 50, 300, { turn: 12, cap: 0.12, rough: 0.6 }),
  southwest: hill(-138, 600, 105, 90, 270, { turn: -8, peak: 0.2 }),
  west: hill(-112, 660, 124, 45, 300, { cap: 0.12, rough: 0.45 }),
  westFoot: hill(-99, 450, 50, 30, 170, { cap: 0.22, rough: 0.4 }),
  northwest: hill(-76, 640, 100, 70, 250, { turn: -10, peak: 0.2 }),
  knollA: hill(0, 0, 68, 20, 210, { at: [-340, -265], cap: 0.25, rough: 0.5 }),
  knollB: hill(0, 0, 36, 10, 160, { at: [-385, -172], cap: 0.25, rough: 0.5 }),
  relay: hill(-30, 690, 128, 50, 290, { turn: 10, cap: 0.13, rough: 0.5 }),
}

const FILL: [number, number, number, number, number, number][] = [
  [13, 560, 40, 60, 130, -70],
  [12.5, 400, 16, 15, 80, -20],
  [40, 400, 18, 30, 90, 10],
  [64, 420, 26, 50, 120, -10],
  [116, 420, 30, 50, 130, -15],
  [141, 380, 18, 30, 90, 10],
  [-150, 430, 30, 50, 130, 20],
  [-124, 420, 28, 45, 120, -10],
  [-84, 440, 30, 40, 130, 15],
  [-42, 560, 70, 40, 200, 20],
  [-52, 600, 80, 60, 220, 0],
  [-62, 560, 60, 40, 200, 0],
  [-21, 600, 44, 40, 150, 40],
  [40, 1000, 175, 150, 360, 8],
  [17, 1250, 190, 120, 380, -20],
  [-25, 1250, 200, 120, 380, 20],
  [-48, 1050, 185, 150, 360, -6],
  [84, 1080, 200, 160, 380, 5],
  [118, 1050, 185, 150, 360, -10],
  [146, 1080, 200, 150, 380, 6],
  [180, 1350, 190, 140, 400, 15],
  [-150, 1080, 190, 160, 360, 0],
  [-120, 1100, 210, 140, 380, 10],
  [-90, 1050, 180, 160, 360, -12],
  [-66, 1150, 200, 120, 360, 0],
]
for (const [b, r, top, len, front, turn] of FILL)
  hill(b, r, r > 900 ? top * 1.15 : top, len, front, { turn, rough: 1.2, peak: r > 900 ? 0.4 : 0.15 })

const far = dice(404)
for (let b = -180; b < 180; b += 16) {
  const bearing = b + far() * 8
  const gap = ease(10, 40, Math.abs(bearing + 5))
  const top = mix(130, 300 + far() * 150, gap)
  hill(bearing, 1850 + far() * 250, top, 100 + far() * 160, 600, {
    turn: far() * 60 - 30,
    rough: 1.3,
    back: 600,
    peak: 0.55,
    cap: 0.03,
  })
}

const CELL = 200
const SPAN = 13
const CELLS: Hill[][] = []
for (let j = -SPAN; j < SPAN; j++)
  for (let i = -SPAN; i < SPAN; i++) {
    const cx = (i + 0.5) * CELL
    const cz = (j + 0.5) * CELL
    CELLS.push(ALL.filter((h) => Math.hypot(h.at[0] - cx, h.at[1] - cz) < h.reach + CELL * 0.71))
  }

const CORE_BEARING = Math.atan2(CORE[0], -CORE[2])

export function offCore(x: number, z: number): number {
  const off = Math.atan2(x, -z) - CORE_BEARING
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))
}

export function segment(x: number, z: number, a: Spot, b: Spot): number {
  const ex = b[0] - a[0]
  const ez = b[1] - a[1]
  const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)))
  const dx = x - a[0] - ex * t
  const dz = z - a[1] - ez * t
  return Math.sqrt(dx * dx + dz * dz)
}

const LINE_A: Spot = [-110, -110]
const LINE_B: Spot = [-142, -870]

function freedom(x: number, z: number): number {
  const r = Math.sqrt(x * x + z * z)
  let k = ease(222, 300, r)
  if (k === 0 || r > 1000) return k
  if (z < 0 && x < 0 && x > -260) k = Math.min(k, ease(12, 100, segment(x, z, LINE_A, LINE_B)))
  if (r < 340) for (const [cx, cz] of CHIMNEYS) k = Math.min(k, ease(12, 70, Math.hypot(x - cx, z - cz)))
  if (x < -190 && z < -30 && r < 560)
    for (const [cx, cz] of COOLERS) k = Math.min(k, ease(24, 130, Math.hypot(x - cx, z - cz)))
  return k
}

const PASSES: [Spot, Spot, number][] = [
  [polar(50, 450), polar(51, 850), 45],
  [polar(180, 320), polar(179, 1150), 55],
  [polar(-86, 520), polar(-87, 900), 45],
  [polar(140, 600), polar(139, 950), 40],
]

function wild(x: number, z: number, r: number): number {
  let h = 0
  const i = Math.min(SPAN * 2 - 1, Math.max(0, Math.floor(x / CELL) + SPAN))
  const j = Math.min(SPAN * 2 - 1, Math.max(0, Math.floor(z / CELL) + SPAN))
  const list = CELLS[j * SPAN * 2 + i]
  for (let n = 0; n < list.length; n++) {
    const v = lift(list[n], x, z)
    if (v > 0) h = smax(h, v, 12 + v * 0.1)
  }
  h += (fbm(x / 240 + 5, z / 240, 2) - 0.3) * 14 * ease(240, 420, r)
  if (r > 1300) h += ease(1300, 2000, r) * (z < 0 ? mix(30, 90, ease(0.15, 0.6, offCore(x, z))) : 90)
  for (const [a, b, w] of PASSES) {
    const d = segment(x, z, a, b)
    if (d < w * 2.6) h *= mix(0.15, 1, ease(w * 0.3, w * 2.6, d))
  }
  if (z < 0 && Math.abs(x) < -z * 0.6 + 100) {
    const off = offCore(x, z)
    const toCore = Math.hypot(x - CORE[0], z - CORE[2])
    const behind = ease(1250, 1700, r)
    const room = Math.max(0, (off - 0.14) * r) * 0.75 + behind * 600
    const basin = Math.max(0, toCore - 340) * 0.9
    const lim = Math.min(room, basin)
    h = Math.max(0, -smax(-h, -lim, 1 + Math.min(30, lim)))
  }
  const grain = (fbm(x / 70, z / 70, 3) - 0.5) * (6 + h * 0.06)
  return Math.max(0, h) + grain * ease(5, 60, h)
}

interface Terrace {
  at: Spot
  r: number
  step: number
}

const TERRACES: Terrace[] = [
  { at: onHill(HILLS.bench, 0, -90), r: 130, step: 8 },
  { at: onHill(HILLS.hamlet, 0, -80), r: 130, step: 8 },
  { at: onHill(HILLS.westFoot, 0, -70), r: 120, step: 8 },
]

export function terraced(x: number, z: number): number {
  let k = 0
  for (const t of TERRACES) {
    if (Math.abs(x - t.at[0]) > t.r || Math.abs(z - t.at[1]) > t.r) continue
    const d = Math.hypot(x - t.at[0], z - t.at[1])
    if (d < t.r) k = Math.max(k, ease(t.r, t.r * 0.6, d))
  }
  return k
}

const SEATS = COOLERS.map(([x, z]) => [x, z, height(x, z)])

function seated(x: number, z: number): number {
  let old = height(x, z)
  if (x > -190 || z > -30) return old
  for (const [cx, cz, y] of SEATS) {
    const d = Math.hypot(x - cx, z - cz)
    if (d < 90) old = mix(old, y + (old - y) * 0.15, ease(8, 28, d) * ease(90, 50, d))
  }
  return old
}

export function landform(x: number, z: number): number {
  const k = freedom(x, z)
  const r = Math.sqrt(x * x + z * z)
  if (k === 0) return r <= 222 ? height(x, z) : seated(x, z)
  const h = wild(x, z, r) + 1.5 + (noise(x / 70, z / 70) - 0.4) * 4
  return k === 1 ? h : mix(seated(x, z), h, k)
}

function terrace(x: number, z: number, h: number): number {
  for (let n = 0; n < TERRACES.length; n++) {
    const t = TERRACES[n]
    const dx = x - t.at[0]
    const dz = z - t.at[1]
    if (dx > t.r || dx < -t.r || dz > t.r || dz < -t.r) continue
    const d = Math.sqrt(dx * dx + dz * dz)
    if (d >= t.r) continue
    const q = h / t.step
    const i = Math.floor(q)
    const stepped = (i + ease(0.4, 1, q - i)) * t.step + t.step * 0.3
    h = mix(h, mix(h, stepped, 0.22), ease(t.r, t.r * 0.6, d) * ease(4, 14, h))
  }
  return h
}

export interface Pad {
  at: Spot
  r: number
  y: number
  hill: Hill
}

const pad = (h: Hill, r: number): Pad => ({
  at: h.at,
  r,
  y: terrace(h.at[0], h.at[1], landform(h.at[0], h.at[1])),
  hill: h,
})

export const PADS = {
  observatory: pad(HILLS.observatory, 46),
  outpost: pad(HILLS.bench, 50),
  foot: pad(HILLS.foot, 20),
  summit: pad(HILLS.summit, 30),
  southeast: pad(HILLS.southeast, 24),
  hamlet: pad(HILLS.hamlet, 44),
  radar: pad(HILLS.passW, 32),
  west: pad(HILLS.west, 32),
  westFoot: pad(HILLS.westFoot, 36),
  relay: pad(HILLS.relay, 50),
}

const PAD_LIST = Object.values(PADS)

export const relief = (x: number, z: number): number => finish(x, z, landform(x, z))

export function finish(x: number, z: number, ground: number): number {
  if (ground < 4) return ground
  let h = terrace(x, z, ground)
  for (let i = 0; i < PAD_LIST.length; i++) {
    const p = PAD_LIST[i]
    const dx = x - p.at[0]
    const dz = z - p.at[1]
    const lim = p.r * 1.7
    if (dx > lim || dx < -lim || dz > lim || dz < -lim) continue
    const d = Math.sqrt(dx * dx + dz * dz)
    if (d < lim) h = mix(p.y, h, ease(p.r, lim, d))
  }
  return h
}
