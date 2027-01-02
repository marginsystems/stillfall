import { toBox } from '../../sim/collide.ts'
import type { Level } from '../../sim/level.ts'
import { between, rand } from '../../sim/random.ts'
import { trail } from '../../sim/trails.ts'
import { GROUND_HALF } from './format.ts'
import { ease, noise } from './hills-land.ts'

export type Plant = 'oak' | 'dogwood' | 'male-fern' | 'meadow-grass' | 'buttercup'

export interface Sprout {
  x: number
  z: number
  scale: number
  yaw: number
  phase: number
  dry: number
  shade: number
}

interface Wood {
  cover: Uint8Array
  size: number
  groups: Record<Plant, Sprout[]>
}

const N = 320
const STEP = (GROUND_HALF * 2) / N
const pixel = (v: number): number => Math.floor((v + GROUND_HALF) / STEP)
const metre = (i: number): number => (i + 0.5) * STEP - GROUND_HALF

type Stamp = (i: number, dx: number, dz: number) => void

function stamp(x: number, z: number, r: number, apply: Stamp): void {
  const endX = Math.min(N - 1, pixel(x + r))
  const endZ = Math.min(N - 1, pixel(z + r))
  for (let j = Math.max(0, pixel(z - r)); j <= endZ; j++)
    for (let i = Math.max(0, pixel(x - r)); i <= endX; i++) apply(j * N + i, metre(i) - x, metre(j) - z)
}

function clearance(level: Level): Float32Array {
  const gap = new Float32Array(N * N).fill(4)
  for (const solid of level.solids) {
    const b = toBox(solid)
    if (b.bottom > 1.8 || b.top <= 0.015) continue
    stamp(b.x, b.z, b.reach + 2, (i, x, z) => {
      const u = Math.abs(x * b.cos - z * b.sin) - b.hx
      const v = Math.abs(x * b.sin + z * b.cos) - b.hz
      gap[i] = Math.min(gap[i], Math.max(u, v))
    })
  }
  for (const { min, max } of level.rooms) {
    if (min[1] > 1.8) continue
    const w = (max[0] - min[0]) / 2
    const h = (max[2] - min[2]) / 2
    stamp(min[0] + w, min[2] + h, Math.max(w, h) + 2, (i, x, z) => {
      gap[i] = Math.min(gap[i], Math.max(Math.abs(x) - w, Math.abs(z) - h))
    })
  }
  for (const p of level.puddles)
    stamp(p.x, p.z, Math.max(p.rx, p.rz) * 1.6 + 2, (i, x, z) => {
      gap[i] = Math.min(gap[i], (Math.hypot(x / p.rx, z / p.rz) - 1.35) * Math.min(p.rx, p.rz))
    })
  for (const { at } of [...level.spawns, level.opening, level.boss])
    stamp(at[0], at[2], 3, (i, x, z) => {
      gap[i] = Math.min(gap[i], Math.hypot(x, z) - 1.5)
    })
  return gap
}

export async function grovePlan(level: Level, mask?: ArrayBuffer): Promise<Wood> {
  const state = { seed: 1822 }
  const cover = new Uint8Array(N * N * 4)
  const canopy = new Float32Array(N * N)
  const contact = new Float32Array(N * N)
  const gap = clearance(level)
  const ink = mask && new Uint8Array(mask)
  const side = ink ? Math.sqrt(ink.length / 4) : 0
  const groups: Wood['groups'] = { oak: [], dogwood: [], 'male-fern': [], 'meadow-grass': [], buttercup: [] }
  const add = (name: Plant, x: number, z: number, scale: number, dry: number, shade: number): void => {
    groups[name].push({ x, z, scale, dry, shade, yaw: rand(state) * Math.PI * 2, phase: rand(state) })
  }

  for (const [x, , z] of level.oaks ?? []) {
    const scale = between(state, 0.92, 1.08)
    add('oak', x, z, scale, noise(x / 12, z / 12), 0)
    stamp(x, z, 8, (i, dx, dz) => {
      const r = Math.hypot(dx, dz) / scale
      canopy[i] = Math.min(1, canopy[i] + 1 - ease(1, 7.3, r))
      contact[i] = Math.max(contact[i], 1 - ease(0.4, 1.8, r))
      gap[i] = Math.min(gap[i], r - 0.5)
    })
  }

  let started = performance.now()
  for (let j = 0; j < N; j++) {
    if (performance.now() - started > 5) {
      await new Promise((next) => setTimeout(next, 0))
      started = performance.now()
    }
    for (let i = 0; i < N; i++) {
      const k = j * N + i
      const x = metre(i)
      const z = metre(j)
      const path = trail(x, z)
      const shade = canopy[k]
      const dry = noise(x / 15 + 61, z / 15 + 14) * (1 - shade * 0.7)
      cover[k * 4] = 255 * (1 - ease(-0.9, 0.8, path))
      cover[k * 4 + 1] = 255 * shade
      cover[k * 4 + 2] = 255 * contact[k]
      cover[k * 4 + 3] = 255 * dry
      if (ink) {
        const at = (Math.floor(((j + 0.5) * side) / N) * side + Math.floor(((i + 0.5) * side) / N)) * 4
        if (ink[at] > 42 || ink[at + 1] > 42) continue
      }
      const free = Math.min(gap[k], path)
      if (free < 0.48) continue
      const patch = noise(x / 4.1, z / 4.1)
      const size = ease(0.38, 1.65, free)
      const xx = x + between(state, -0.24, 0.24)
      const zz = z + between(state, -0.24, 0.24)
      if (free > 1.35 && shade > 0.1 && patch > 0.57 && i % 4 === 0 && j % 4 === 0 && rand(state) < 0.32) {
        add('dogwood', xx, zz, between(state, 0.56, 0.84), dry, shade)
      } else if (free > 0.82 && shade > 0.34 && patch > 0.4 && rand(state) < 0.19 * shade) {
        add('male-fern', xx, zz, between(state, 0.63, 1.09), dry, shade)
      } else if (free > 0.84 && shade < 0.27 && noise(x / 4.9 + 51, z / 5.2 - 32) > 0.78 && rand(state) < 0.33) {
        add('buttercup', xx, zz, between(state, 0.54, 0.9), dry, shade)
      } else if (rand(state) < (0.08 + patch * 0.88) * (1 - 0.93 * shade)) {
        const height = (0.33 + size * 0.63) * (0.54 + patch * 0.58)
        add('meadow-grass', xx, zz, height * between(state, 0.75, 1.16), dry, shade)
      }
    }
  }
  return { cover, size: N, groups }
}
