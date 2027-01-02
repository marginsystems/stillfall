export interface Spring {
  stiffness: number
  damping: number
}

export interface Motion {
  at: number
  speed: number
}

export const SOFT: Spring = { stiffness: 150, damping: 23 }
export const CRISP: Spring = { stiffness: 420, damping: 37 }
export const LIVELY: Spring = { stiffness: 520, damping: 27 }

const LONGEST = 2.5

export function springAt(s: Spring, from: Motion, to: number, t: number): Motion {
  const w = Math.sqrt(s.stiffness)
  const z = s.damping / (2 * w)
  const a = from.at - to
  const v = from.speed
  if (Math.abs(z - 1) < 1e-3) {
    const b = v + w * a
    const e = Math.exp(-w * t)
    return { at: to + (a + b * t) * e, speed: (b - w * (a + b * t)) * e }
  }
  if (z < 1) {
    const d = w * Math.sqrt(1 - z * z)
    const b = (v + z * w * a) / d
    const e = Math.exp(-z * w * t)
    const c = Math.cos(d * t)
    const n = Math.sin(d * t)
    return { at: to + e * (a * c + b * n), speed: e * ((b * d - z * w * a) * c - (a * d + z * w * b) * n) }
  }
  const r = w * Math.sqrt(z * z - 1)
  const p = -z * w + r
  const q = -z * w - r
  const k = (v - q * a) / (p - q)
  const m = a - k
  const ep = Math.exp(p * t)
  const eq = Math.exp(q * t)
  return { at: to + k * ep + m * eq, speed: k * p * ep + m * q * eq }
}

export function springTime(s: Spring, from: Motion, to: number, near: number): number {
  const step = 1 / 60
  let quiet = 0
  for (let t = step; t < LONGEST; t += step) {
    const m = springAt(s, from, to, t)
    quiet = Math.abs(m.at - to) < near && Math.abs(m.speed) < near * 12 ? quiet + 1 : 0
    if (quiet > 2) return t
  }
  return LONGEST
}
