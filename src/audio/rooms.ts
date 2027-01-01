import { seeded } from './space.ts'
import type { Rand } from './space.ts'

type Wave = Float32Array<ArrayBuffer>

interface Shape {
  seconds: number
  taps: readonly (readonly [at: number, level: number])[]
  dense: number
  bright: number
  dark: number
  low: number
  smear: number
}

const INDOOR: Shape = {
  seconds: 1.1,
  taps: [
    [0.009, 1],
    [0.016, 0.8],
    [0.023, 0.7],
    [0.031, 0.6],
    [0.043, 0.5],
    [0.057, 0.4],
  ],
  dense: 1,
  bright: 7000,
  dark: 1200,
  low: 150,
  smear: 0.003,
}

const OUTDOOR: Shape = {
  seconds: 1.4,
  taps: [
    [0.06, 0.5],
    [0.11, 0.35],
    [0.19, 0.3],
    [0.31, 0.18],
  ],
  dense: 0.8,
  bright: 4500,
  dark: 700,
  low: 200,
  smear: 0.03,
}

const pole = (hz: number, rate: number): number => 1 - Math.exp((-2 * Math.PI * hz) / rate)

function side(s: Shape, rate: number, r: Rand): Wave {
  const n = Math.floor(s.seconds * rate)
  const x: Wave = new Float32Array(n)
  let lp = 0
  let hp = 0
  const kLow = pole(s.low, rate)
  let k = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate
    if ((i & 63) === 0) k = pole(s.bright * Math.pow(s.dark / s.bright, t / s.seconds), rate)
    lp += k * (r() * 2 - 1 - lp)
    hp += kLow * (lp - hp)
    x[i] = (lp - hp) * s.dense * 0.12 * Math.pow(10, (-3 * t) / s.seconds) * Math.min(1, t / 0.015)
  }
  s.taps.forEach(([at, level], j) => {
    const o = Math.floor(at * (0.92 + 0.16 * r()) * rate)
    const len = Math.floor(s.smear * (1 + j * 0.5) * rate)
    const kk = pole(s.bright * Math.pow(0.8, j), rate)
    let y = 0
    for (let i = 0; i < len && o + i < n; i++) {
      y += kk * (r() * 2 - 1 - y)
      x[o + i] += y * level * 0.5 * Math.exp((-4 * i) / len)
    }
  })
  return x
}

export function impulse(kind: 'indoor' | 'outdoor', rate: number): [Wave, Wave] {
  const s = kind === 'indoor' ? INDOOR : OUTDOOR
  const r = seeded(kind === 'indoor' ? 11 : 23)
  const pair: [Wave, Wave] = [side(s, rate, r), side(s, rate, r)]
  let e = 0
  for (const x of pair) for (let i = 0; i < x.length; i++) e += x[i] * x[i]
  const g = 1 / Math.sqrt(e / 2 || 1)
  for (const x of pair) for (let i = 0; i < x.length; i++) x[i] *= g
  return pair
}

export function ceiling(top: number, knee: number, range: number, n = 4097): Wave {
  const c: Wave = new Float32Array(n)
  const room = top - knee
  for (let i = 0; i < n; i++) {
    const v = ((i / (n - 1)) * 2 - 1) * range
    const a = Math.abs(v)
    c[i] = Math.sign(v) * (a <= knee ? a : knee + room * Math.tanh((a - knee) / room))
  }
  return c
}
