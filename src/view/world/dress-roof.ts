import type { Vec3 } from '../../sim/level.ts'
import type { Finish, Forge } from './clock-forge.ts'

interface Loose {
  z: number
  from: number
  wide: number
  long: number
  turn: number
  lift: number
  hinge: number
  side: number
}

const EAVES = { x: -10.16, y: 3.236 }
const FALL: Vec3 = [0.91756, -0.39761, 0]
const OUT: Vec3 = [0.39761, 0.91756, 0]
const PITCH = 0.0768
const DEEP = 0.0095

const LOOSE: readonly Loose[] = [
  { z: 17.1, from: 1.72, wide: 0.92, long: 2.05, turn: 0.05, lift: 0.34, hinge: 0.45, side: 1 },
  { z: 22.9, from: 1.35, wide: 0.92, long: 1.9, turn: -0.13, lift: 0.1, hinge: 0.3, side: -1 },
  { z: 28.3, from: 1.9, wide: 0.92, long: 1.8, turn: 0.02, lift: 0.22, hinge: 0.55, side: -1 },
]

function looseSheet(g: Forge, f: Finish, s: Loose): void {
  const at = (u: number, v: number, under: number): Vec3 => {
    const a = (u - 0.5) * s.wide
    const d = v * s.long
    const along = a * Math.cos(s.turn) + d * Math.sin(s.turn)
    const t = Math.max(0, v - s.hinge) / (1 - s.hinge)
    const corner = 0.5 + 0.5 * s.side * (u - 0.5) * 2
    const curl = s.lift * t ** 1.8 * (0.12 + 0.88 * corner ** 1.5)
    const down = d * Math.cos(s.turn) - a * Math.sin(s.turn) - s.from - curl * 0.32
    const up = 0.024 + DEEP * Math.sin((a / PITCH) * Math.PI * 2) + curl - under
    return [EAVES.x + FALL[0] * down + OUT[0] * up, EAVES.y + FALL[1] * down + OUT[1] * up, s.z + along]
  }
  const steps: [number, number] = [96, 12]
  g.grid(
    f,
    steps,
    (u, v) => at(1 - u, v, 0),
    (_, u, v) => [u * s.wide + s.z, v * s.long],
  )
  g.grid(
    f,
    steps,
    (u, v) => at(u, v, 0.002),
    (_, u, v) => [u * s.wide + s.z, v * s.long],
  )
}

export function looseRoof(g: Forge, finishes: readonly Finish[]): void {
  LOOSE.forEach((s, i) => looseSheet(g, finishes[i % finishes.length], s))
}
