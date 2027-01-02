import { CanvasTexture, Matrix4, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import type { BufferGeometry, Group, ShaderMaterial } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import { GLINT, SPARK } from './bits.ts'
import { Bodies } from './bodies.ts'
import type { Feel, Hang } from './bodies.ts'
import { crystalMaterial, dialMaterial, partMaterial, springMaterial } from './brass.ts'
import { balance, bezel, bridge, hand, jewel, mainspring, pinion, screw, wheel } from './clockwork.ts'
import { HALO, SHOCK } from './flash.ts'
import { Glass } from './glass.ts'
import { cone, shower, spray } from './kit.ts'
import type { Kit } from './kit.ts'
import type { Air } from './light.ts'
import { Pool } from './pool.ts'
import type { FxMesh } from './pool.ts'
import type { Town } from './town.ts'
import { clamp, smooth } from './util.ts'
import type { Dice, Rgb } from './util.ts'

interface Make {
  name: string
  shape: () => BufferGeometry
  room: number
  count: number
  radius: number
  speed: number
  whirl: number
  lift: number
  flat: Feel['flat']
}

const MAKES: readonly Make[] = [
  {
    name: 'great wheel',
    shape: () => wheel({ teeth: 34, depth: 0.09, spokes: 5, rim: 0.12 }),
    room: 20,
    count: 1,
    radius: 0.054,
    speed: 0.34,
    whirl: 11,
    lift: 0.1,
    flat: 'disc',
  },
  {
    name: 'wheel',
    shape: () => wheel({ teeth: 20, depth: 0.13, spokes: 4, rim: 0.13 }),
    room: 60,
    count: 5,
    radius: 0.032,
    speed: 0.5,
    whirl: 16,
    lift: 0.1,
    flat: 'disc',
  },
  { name: 'pinion', shape: pinion, room: 40, count: 3, radius: 0.0095, speed: 0.75, whirl: 22, lift: 1, flat: 'z' },
  {
    name: 'balance',
    shape: balance,
    room: 20,
    count: 1,
    radius: 0.038,
    speed: 0.5,
    whirl: 13,
    lift: 0.1,
    flat: 'disc',
  },
  { name: 'screw', shape: screw, room: 220, count: 10, radius: 0.0062, speed: 1.2, whirl: 26, lift: 0.8, flat: 'z' },
  { name: 'jewel', shape: jewel, room: 150, count: 7, radius: 0.0078, speed: 1.15, whirl: 22, lift: 0.3, flat: 'disc' },
  { name: 'bezel', shape: bezel, room: 16, count: 1, radius: 0.08, speed: 0.42, whirl: 7, lift: 0.1, flat: 'disc' },
  { name: 'hand', shape: hand, room: 36, count: 2, radius: 0.058, speed: 0.66, whirl: 15, lift: 0.03, flat: 'disc' },
  { name: 'bridge', shape: bridge, room: 30, count: 1, radius: 0.034, speed: 0.52, whirl: 12, lift: 0.1, flat: 'disc' },
]

const SPRING: Make = {
  name: 'mainspring',
  shape: () => mainspring(150),
  room: 16,
  count: 1,
  radius: 0.03,
  speed: 0.5,
  whirl: 6,
  lift: 0.4,
  flat: 'disc',
}

const LIFE = 11
const HANG = 0.19
const COLD: Rgb = [0.5, 0.82, 1]
const STEEL_SPARKS = shower(SPARK, [12, 1.1, 3, 11, 0.22, 0.0018, 2.5, 9.8, 0.012, 1.15])
const CATCH = shower(GLINT, [7, 1.3, 1, 3.4, 0.5, 0.004, 1.5, 6, 0.01, 0.55], [1, 0.86, 0.6])

class Bin {
  readonly make: Make
  readonly body: Bodies
  readonly pool: Pool
  private readonly info: Float32Array

  constructor(make: Make, material: ShaderMaterial, group: Group) {
    this.make = make
    this.body = new Bodies(make.room, { bounce: 0.36, grip: 0.6, drag: 0.5, rest: 0.4, flat: make.flat })
    this.pool = new Pool(make.room, 4, make.shape(), material, { name: make.name, order: 0 })
    this.info = new Float32Array(make.room * 6)
    group.add(this.pool.mesh)
  }

  add(at: Vector3, v: Vector3, size: number, floor: number, light: readonly number[], dice: Dice): number {
    const m = this.make
    const r = m.radius * size * dice.range(0.82, 1.18)
    const life = LIFE * dice.range(0.75, 1.25)
    const b = this.body
    const i = b.add(at.x, at.y, at.z, v.x, v.y, v.z, floor, m.lift * r, life, m.whirl * dice.range(0.5, 1.4), dice)
    b.size[i * 3] = r
    this.info.set([dice.next(), m.lift * r, light[0], light[1], light[2], light[3]], i * 6)
    return i
  }

  update(dt: number, hang: Hang): void {
    const b = this.body
    if (!b.used && !b.dirty) return
    b.step(dt, hang)
    if (!b.dirty) return
    b.dirty = false
    const { pool, info } = this
    let n = 0
    for (let i = 0; i < b.used; i++) {
      if (!b.state[i]) continue
      const o = n++ * 16
      const j = i * 3
      const k = i * 6
      const { age, seen } = b
      pool.put(o, b.pos[j], b.pos[j + 1], b.pos[j + 2], b.size[j] * smooth(0, 0.8, b.life[i] - age[i]))
      pool.put(o + 4, b.rot[i * 4], b.rot[i * 4 + 1], b.rot[i * 4 + 2], b.rot[i * 4 + 3])
      pool.put(o + 8, info[k + 2], info[k], info[k + 1], Math.exp(-seen[i] * 20) * 0.7)
      pool.put(o + 12, info[k + 3], info[k + 4], info[k + 5], 1 - Math.exp(-seen[i] * 5.5))
    }
    pool.show(n)
  }

  clear(): void {
    this.body.clear()
    this.update(0, { real: 0, stop: 0 })
  }
}

const NUMERALS = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']

function paintDial(size: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (g) {
    const half = size / 2
    g.fillStyle = '#e6dabc'
    g.fillRect(0, 0, size, size)
    g.translate(half, half)
    g.strokeStyle = g.fillStyle = '#15120f'
    g.lineWidth = size * 0.006
    for (const r of [0.93, 0.87]) {
      g.beginPath()
      g.arc(0, 0, half * r, 0, Math.PI * 2)
      g.stroke()
    }
    for (let i = 0; i < 60; i++) {
      g.save()
      g.rotate((i / 60) * Math.PI * 2)
      const wide = i % 5 ? 0.008 : 0.022
      g.fillRect((-wide * size) / 2, -half * 0.93, wide * size, half * 0.06)
      g.restore()
    }
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `700 ${Math.round(size * 0.115)}px Georgia, 'Times New Roman', serif`
    NUMERALS.forEach((text, i) => {
      g.save()
      g.rotate((i / 12) * Math.PI * 2)
      g.fillText(text, 0, -half * 0.69)
      g.restore()
    })
  }
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}

type Corner = readonly [x: number, y: number]
type Piece = readonly [Corner, Corner, Corner]

export function crackDisc(dice: Dice, wedges = 0): Piece[] {
  const ring = (n: number, r: number, loose: number): Corner[] =>
    Array.from({ length: n }, (_, i): Corner => {
      const a = ((i + dice.signed() * loose) / n) * Math.PI * 2
      const k = r * (1 + dice.signed() * loose * 0.4)
      return [Math.cos(a) * k, Math.sin(a) * k]
    })
  const mid: Corner = [dice.signed() * 0.18, dice.signed() * 0.18]
  const inner = ring(5, 0.46, 0.34)
  const outer = ring(10, 1.06, 0)
  const out: Piece[] = []
  const split = (a: Corner, b: Corner, c: Corner): void => {
    if (dice.next() < (wedges ? 0.85 : 0.45)) {
      out.push([a, b, c])
      return
    }
    const t = dice.range(0.32, 0.68)
    const m: Corner = [b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t]
    out.push([a, b, m], [a, m, c])
  }
  const first = Math.floor(dice.next() * 5)
  for (let i = 0; i < 5; i++) {
    const a = inner[i]
    const b = inner[(i + 1) % 5]
    const o = [outer[i * 2], outer[i * 2 + 1], outer[(i * 2 + 2) % 10]]
    const place = (i + first) % 5
    if (place % 2 === 0 && place / 2 < wedges) {
      out.push([mid, o[0], o[2]], [o[0], o[1], o[2]])
      continue
    }
    split(mid, a, b)
    split(a, o[0], o[1])
    split(a, o[1], b)
    split(b, o[1], o[2])
  }
  return out
}

export class Regulators {
  private readonly kit: Kit
  private readonly air: Air
  private readonly bins: Bin[]
  private readonly spring: Bin
  private readonly dials: Glass
  private readonly dome: Glass
  readonly pane: FxMesh
  private readonly out = new Vector3()
  private readonly side = new Vector3()
  private readonly up = new Vector3()
  private readonly axis = new Vector3()
  private readonly way = new Vector3()
  private readonly at = new Vector3()
  private readonly v = new Vector3()
  private readonly basis = new Matrix4()
  private readonly lie = new Quaternion()
  private readonly hang: Hang = { real: 0, stop: 0 }

  constructor(kit: Kit, town: Town, group: Group) {
    this.kit = kit
    this.air = kit.air
    const u = town.with(kit.air.u)
    const parts = partMaterial(u)
    this.bins = MAKES.map((m) => new Bin(m, parts, group))
    this.spring = new Bin(SPRING, springMaterial(u), group)
    this.dials = new Glass(kit.air, group, 320, { material: dialMaterial(u, paintDial(512)), name: 'dials', order: 0 })
    this.dome = new Glass(kit.air, group, 480, { material: crystalMaterial(u), name: 'dome', order: 38 })
    this.pane = this.dome.pool.mesh
  }

  burst(at: Vec3, facing: Vec3, dir: Vec3, boss: boolean): void {
    const { air, kit } = this
    const d = kit.dice
    const big = boss ? 1.75 : 1
    const many = boss ? 2.4 : 1
    this.out.set(facing[0], facing[1] * 0.5, facing[2])
    if (this.out.lengthSq() < 1e-4)
      this.out
        .copy(air.eye)
        .sub(this.at.set(at[0], at[1], at[2]))
        .setY(0)
    this.out.normalize()
    this.side.set(this.out.z, 0, -this.out.x).normalize()
    this.up.crossVectors(this.out, this.side)
    this.axis
      .copy(this.out)
      .multiplyScalar(0.95)
      .add(this.v.set(dir[0], dir[1], dir[2]).multiplyScalar(0.45))
    this.axis.y += 0.14
    this.axis.normalize()
    const [x, y, z] = at
    const floor = air.ground.floor(x + this.out.x * 0.4, y, z + this.out.z * 0.4)
    const amb = air.ambient(x, y, z)
    const light = [air.sunlit(x + this.out.x * 0.15, y, z + this.out.z * 0.15), amb.r, amb.g, amb.b]
    for (const bin of this.bins) {
      const n = d.count(bin.make.count * (bin.make.count > 1 || !boss ? many : 2))
      for (let i = 0; i < n; i++) this.launch(bin, at, big, floor, light)
    }
    this.launch(this.spring, at, big, floor, light)
    if (boss) this.launch(this.spring, at, big * 0.7, floor, light)
    this.shards(at, 0.082 * big, floor, light, this.dome, 0.45)
    this.shards(at, 0.072 * big, floor, light, this.dials, 0)
    this.at.set(x + this.out.x * 0.1, y, z + this.out.z * 0.1)
    spray(kit, this.at, this.axis, STEEL_SPARKS, many)
    if (light[0]) spray(kit, this.at, this.axis, CATCH, many)
    this.escape(big)
  }

  private escape(big: number): void {
    const { x, y, z } = this.at
    const { pace } = this.air
    const f = this.kit.flashes
    f.add(HALO, x, y, z, 0, 1, 0, 0.08 * pace, 0.05 * big, 0.17 * big, 1.8, COLD, 0.2)
    f.add(HALO, x, y, z, 0, 1, 0, 0.055 * pace, 0.02 * big, 0.06 * big, 9, [0.85, 0.95, 1], 0.25)
    f.add(SHOCK, x, y, z, 0, 1, 0, 0.34 * pace ** 0.65, 0.12 * big, 2.3 * big, 0.5, [0.7, 0.9, 1], 0.1, 0, 2.6)
    this.air.flash(x, y, z, COLD[0], COLD[1], COLD[2], 1.4 * big, 2.4 * big, 26 / pace)
  }

  private launch(bin: Bin, at: Vec3, big: number, floor: number, light: readonly number[]): void {
    const d = this.kit.dice
    const { speed, radius } = bin.make
    const a = d.next() * Math.PI * 2
    const spread = Math.sqrt(d.next())
    const fan = speed * d.range(1.2, 3) * (0.35 + 0.65 * spread)
    const rise = Math.sin(a) * fan
    this.way.copy(cone(d, this.axis, 0.45)).multiplyScalar(speed * d.range(0.8, 3))
    this.way.addScaledVector(this.side, Math.cos(a) * fan).addScaledVector(this.up, rise > 0 ? rise * 0.7 : rise)
    this.way.y += speed * d.range(0.2, 1.4)
    this.way.multiplyScalar(0.72 + 0.28 * big)
    const r = 0.055 * big * spread
    this.at
      .set(at[0], at[1], at[2])
      .addScaledVector(this.side, Math.cos(a) * r)
      .addScaledVector(this.up, Math.sin(a) * r)
      .addScaledVector(this.out, 0.03 + d.next() * 0.05)
    this.spare(radius * big)
    const i = bin.add(this.at, this.way, big, floor, light, d)
    this.fence(bin.body, i)
  }

  private spare(radius: number): void {
    const aside = this.way.dot(this.side) * HANG
    const room = 0.22 + radius
    if (this.way.y * HANG < 0.1 || Math.abs(aside) >= room) return
    this.way.addScaledVector(this.side, ((aside < 0 ? -1 : 1) * (room - Math.abs(aside))) / HANG)
  }

  private fence(body: Bodies, i: number): void {
    const { x, z } = this.way
    const flat = Math.hypot(x, z)
    if (flat < 0.05) return
    const nx = -x / flat
    const nz = -z / flat
    const free = this.air.ground.cast(this.at.x, this.at.y, this.at.z, -nx, 0, -nz, 4)
    if (free === Infinity) return
    const far = Math.max(0, free - 0.05)
    body.wall[i * 3] = nx
    body.wall[i * 3 + 1] = nz
    body.wall[i * 3 + 2] = nx * (this.at.x - nx * far) + nz * (this.at.z - nz * far)
  }

  private shards(at: Vec3, radius: number, floor: number, light: readonly number[], into: Glass, dome: number): void {
    const d = this.kit.dice
    const body = into.body
    for (const [a, b, c] of crackDisc(d, dome ? 0 : 2)) {
      const cx = (a[0] + b[0] + c[0]) / 3
      const cy = (a[1] + b[1] + c[1]) / 3
      const l = Math.hypot(cx, cy) || 1
      const rise = dome * Math.sqrt(Math.max(0, 1 - cx * cx - cy * cy))
      this.v
        .copy(this.out)
        .multiplyScalar(rise + 0.4)
        .addScaledVector(this.side, cx * dome * 1.4)
        .addScaledVector(this.up, cy * dome * 1.4)
        .normalize()
      this.way.crossVectors(this.up, this.v).normalize()
      this.basis.makeBasis(this.way, this.v, this.at.crossVectors(this.way, this.v))
      this.lie.setFromRotationMatrix(this.basis)
      this.at
        .set(at[0], at[1], at[2])
        .addScaledVector(this.side, cx * radius)
        .addScaledVector(this.up, cy * radius)
        .addScaledVector(this.out, (rise + 0.1) * radius)
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]))
      const mass = Math.min(1, 0.45 + 0.1 / area)
      const fan = d.range(0.8, 2.7) * mass
      this.way
        .copy(this.axis)
        .multiplyScalar(d.range(0.6, 3) * mass)
        .addScaledVector(this.side, (cx / l) * fan)
        .addScaledVector(this.up, (cy / l) * fan)
      this.spare(radius * 0.5)
      const [px, py, pz] = this.at.toArray()
      const i = body.add(px, py, pz, this.way.x, this.way.y + d.range(0, 0.8), this.way.z, floor, 0.004, 9, 12, d)
      this.lie.toArray(body.rot, i * 4)
      const corners = [a, b, c].flatMap(([qx, qy]) => [(qx - cx) * radius, (qy - cy) * radius])
      into.form.set([...corners, d.next(), ...light, cx * radius, cy * radius, radius], i * 14)
      this.fence(body, i)
    }
  }

  update(dt: number, real: number): void {
    const { hang } = this
    const goal = clamp((0.62 - this.air.pace) / 0.36)
    hang.real = real
    hang.stop += (goal - hang.stop) * (1 - Math.exp(-real * 14))
    for (const b of this.bins) b.update(dt, hang)
    this.spring.update(dt, hang)
    this.dials.update(dt, hang)
    this.dome.update(dt, hang)
  }

  clear(): void {
    for (const b of this.bins) b.clear()
    this.spring.clear()
    this.dials.clear()
    this.dome.clear()
  }
}
