import { Color, Vector3 } from 'three'
import type { Group, IUniform } from 'three'
import type { Frame, WorldView } from '../contract.ts'
import { Ground } from '../fx/cover.ts'
import { overlay, Pool, quad, strip } from '../fx/pool.ts'
import type { Uniforms } from '../fx/pool.ts'
import { noiseTexture } from '../fx/textures.ts'
import { clamp, Dice } from '../fx/util.ts'
import type { Rgb } from '../fx/util.ts'
import {
  HALO_FRAG,
  HALO_VERT,
  PUFF_FRAG,
  PUFF_VERT,
  SPARK_FRAG,
  SPARK_VERT,
  TRAIL_FRAG,
  TRAIL_VERT,
} from './shaders.ts'

export const FLASH = 0
export const RING = 1
export const WAVE = 2
export const DUST = 3

export interface Shower {
  count: number
  spread: number
  speed: readonly [number, number]
  life: number
  width: number
  drag: number
  fall: number
  tail: number
  power: number
  grit?: Rgb
}

interface Puff {
  kind: number
  life: number
  from: number
  to: number
  power: number
  tint: Rgb
  solid?: number
  near?: number
  wait?: number
}

interface Glow extends Uniforms {
  uNow: IUniform<number>
  uSlow: IUniform<number>
  uShut: IUniform<number>
  uPix: IUniform<number>
  uGain: IUniform<number>
  uSun: IUniform<Vector3>
  uAmb: IUniform<Vector3>
}

const WHITE: Rgb = [1, 1, 1]
const BITE = { heat: 1.5, cool: 9, near: 4 }
const peak = (c: Color): number => Math.max(c.r, c.g, c.b)

export function glowGain(sun: Color, intensity: number, sky: Color): number {
  const k = (peak(sun) > 1.25 ? 1 : intensity > 0.2 ? clamp(intensity, 1, 12) : 3.5) / Math.PI
  return clamp((peak(sun) * k * 0.5 + peak(sky)) / 1.34, 0.5, 4)
}

export class Effects {
  readonly dice = new Dice(909)
  ground: Ground
  private readonly trails: Pool
  private readonly halos: Pool
  now = 1
  floor = 0
  lit = 1
  private readonly world: WorldView
  private readonly u: Glow
  private readonly sparks: Pool
  private readonly puffs: Pool
  private readonly amb = new Color()
  private readonly t1 = new Vector3()
  private readonly t2 = new Vector3()
  private readonly v = new Vector3()
  private readonly bitten = new Vector3()
  private bit = -9
  private trailCount = 0
  private haloCount = 0

  constructor(world: WorldView, group: Group) {
    this.world = world
    this.ground = new Ground(world.level)
    const { sunColor, sun, skyColor } = world
    const glow = glowGain(sunColor, sun.intensity, skyColor)
    const k = (peak(sunColor) > 1.25 ? 1 : clamp(sun.intensity, 1, 12)) / Math.PI
    this.u = {
      uNow: { value: this.now },
      uSlow: { value: 0 },
      uShut: { value: 1 },
      uPix: { value: 0.0018 },
      uGain: { value: glow },
      uSun: { value: new Vector3(sunColor.r * k, sunColor.g * k, sunColor.b * k) },
      uAmb: { value: new Vector3(0.3, 0.3, 0.3) },
      tNoise: { value: noiseTexture() },
    }
    this.sparks = new Pool(2400, 5, strip(2), overlay(this.u, SPARK_VERT, SPARK_FRAG), {
      name: 'gadget sparks',
      order: 31,
    })
    this.puffs = new Pool(160, 5, quad(), overlay(this.u, PUFF_VERT, PUFF_FRAG), { name: 'gadget puffs', order: 29 })
    this.trails = new Pool(400, 4, strip(1), overlay(this.u, TRAIL_VERT, TRAIL_FRAG), {
      name: 'gadget trails',
      order: 28,
      mirrored: true,
    })
    this.halos = new Pool(48, 4, quad(), overlay(this.u, HALO_VERT, HALO_FRAG), {
      name: 'gadget halos',
      order: 30,
      mirrored: true,
    })
    group.add(this.sparks.mesh, this.puffs.mesh, this.trails.mesh, this.halos.mesh)
  }

  site(at: Vector3): void {
    this.floor = this.ground.floor(at.x, at.y + 0.1, at.z)
    const s = this.world.toSun
    this.lit = this.ground.cast(at.x, at.y + 0.1, at.z, s.x, s.y, s.z, 60) < Infinity ? 0 : 1
  }

  spark(at: Vector3, vel: Vector3, life: number, width: number, s: Shower, wait = 0): void {
    const P = this.sparks
    const t = this.now + wait
    const o = P.take(t + life)
    const tint = s.grit ?? WHITE
    P.put(o, at.x, at.y, at.z, t)
    P.put(o + 4, vel.x, vel.y, vel.z, life)
    P.put(o + 8, width, s.drag, s.fall, s.tail)
    P.put(o + 12, s.grit ? 1 : 0, this.dice.next(), this.floor, s.power * this.dice.range(0.75, 1.15))
    P.put(o + 16, tint[0], tint[1], tint[2], this.lit)
  }

  cone(axis: Vector3, spread: number, out: Vector3): Vector3 {
    this.t1
      .set(Math.abs(axis.y) < 0.95 ? 0 : 1, Math.abs(axis.y) < 0.95 ? 1 : 0, 0)
      .cross(axis)
      .normalize()
    this.t2.crossVectors(axis, this.t1)
    const a = this.dice.next() * Math.PI * 2
    const r = Math.tan(Math.min(1.45, spread * Math.sqrt(this.dice.next())))
    return out
      .copy(axis)
      .addScaledVector(this.t1, Math.cos(a) * r)
      .addScaledVector(this.t2, Math.sin(a) * r)
      .normalize()
  }

  shower(at: Vector3, axis: Vector3, s: Shower, scale = 1, carry?: Vector3, over = 0): void {
    const d = this.dice
    const n = d.count(s.count * scale)
    for (let i = 0; i < n; i++) {
      const f = d.next()
      this.cone(axis, s.spread, this.v).multiplyScalar(s.speed[0] + (s.speed[1] - s.speed[0]) * f * f)
      if (carry) this.v.add(carry)
      const w = s.width * (0.55 + d.next() * d.next() * 1.5)
      this.spark(at, this.v, s.life * d.range(0.5, 1.3), w, s, over * d.next())
    }
  }

  puff(at: Vector3, dir: Vector3, p: Puff): void {
    const P = this.puffs
    const t = this.now + (p.wait ?? 0)
    const o = P.take(t + p.life)
    P.put(o, at.x, at.y, at.z, t)
    P.put(o + 4, dir.x, dir.y, dir.z, p.life)
    P.put(o + 8, p.from, p.to, p.power, p.kind)
    P.put(o + 12, p.tint[0], p.tint[1], p.tint[2], this.dice.next())
    P.put(o + 16, this.dice.next() * 6.283, p.near ?? 0.3, p.kind === DUST ? this.lit : (p.solid ?? 0), 0)
  }

  trail(
    head: Vector3,
    tail: Vector3,
    width: number,
    power: number,
    k0: number,
    k1: number,
    kind: number,
    seed: number,
    run: number,
  ): void {
    if (this.trailCount >= this.trails.count) return
    const o = this.trailCount++ * this.trails.stride
    this.trails.put(o, head.x, head.y, head.z, width)
    this.trails.put(o + 4, tail.x, tail.y, tail.z, power)
    this.trails.put(o + 8, k0, k1, kind, seed)
    this.trails.put(o + 12, run, head.distanceTo(tail), 0, 0)
  }

  bite(at: Vector3): void {
    this.bitten.copy(at)
    this.bit = this.now
  }

  halo(
    at: Vector3,
    x: Vector3,
    z: Vector3,
    size: number,
    power: number,
    spin: number,
    blur: number,
    round: boolean,
  ): void {
    if (this.haloCount >= this.halos.count) return
    const o = this.haloCount++ * this.halos.stride
    const near = !round && at.distanceTo(this.bitten) < BITE.near
    const hot = near ? BITE.heat * Math.exp((this.bit - this.now) * BITE.cool) : 0
    this.halos.put(o, at.x, at.y, at.z, power + hot)
    this.halos.put(o + 4, x.x, x.y, x.z, size)
    this.halos.put(o + 8, z.x, z.y, z.z, spin)
    this.halos.put(o + 12, blur, round ? 1 : 0, 0, 0)
  }

  advance(frame: Frame, dt: number): void {
    this.now += dt
    const slow = clamp(frame.slow)
    this.u.uNow.value = this.now
    this.u.uSlow.value = slow
    this.u.uShut.value = 0.05 + 0.95 * (1 - slow) ** 2
    this.u.uPix.value = 2 / (frame.camera.projectionMatrix.elements[5] * 900)
    const a = this.world.ambient(frame.camera.position, this.amb)
    this.u.uAmb.value.set(Math.max(a.r, 0.08), Math.max(a.g, 0.08), Math.max(a.b, 0.08))
    this.trailCount = this.haloCount = 0
  }

  flush(): void {
    this.sparks.flush(this.now)
    this.puffs.flush(this.now)
    this.trails.show(this.trailCount)
    this.halos.show(this.haloCount)
  }

  clear(): void {
    if (this.ground.level !== this.world.level) this.ground = new Ground(this.world.level)
    for (const p of [this.sparks, this.puffs, this.trails, this.halos]) p.clear()
    this.bit = -9
    this.trailCount = this.haloCount = 0
  }
}
