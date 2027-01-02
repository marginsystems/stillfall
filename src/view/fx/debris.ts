import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Vector3,
} from 'three'
import type { Group, Texture } from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import type { WeaponId } from '../../sim/kinds.ts'
import { UNMIRRORED_LAYER } from '../assets.ts'
import { Bodies } from './bodies.ts'
import type { Feel } from './bodies.ts'
import type { Air } from './light.ts'
import { CASING, lathe, metal } from './metal.ts'
import { Pool } from './pool.ts'
import { grainTexture } from './textures.ts'
import type { Town } from './town.ts'
import { Dice, hash2 } from './util.ts'
import type { Rgb } from './util.ts'

function chunk(): BufferGeometry {
  const g = new IcosahedronGeometry(1, 2)
  const dice = new Dice(77)
  const breaks = Array.from({ length: 11 }, () => ({
    side: new Vector3(dice.signed(), dice.signed(), dice.signed()).normalize(),
    depth: dice.range(0.52, 0.86),
  }))
  const p = g.getAttribute('position')
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize()
    let reach = 1.05
    for (const { side, depth } of breaks) reach = Math.min(reach, depth / Math.max(v.dot(side), 0.05))
    reach *= 0.95 + 0.1 * hash2(Math.round(v.x * 100), Math.round(v.y * 100 + v.z * 37), 5)
    p.setXYZ(i, v.x * reach, v.y * reach * 0.66, v.z * reach * 0.88)
  }
  g.computeVertexNormals()
  const n = g.getAttribute('normal')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
    const top = y >= x && y >= z
    const flank = !top && x >= z
    uv.setXY(i, (flank ? p.getZ(i) : p.getX(i)) * 0.4, (top ? p.getZ(i) : p.getY(i)) * 0.4)
  }
  return toCreasedNormals(g, 0.55)
}

function splinter(): BufferGeometry {
  const ring = [
    [0.1, 0.05],
    [-0.08, 0.07],
    [-0.11, -0.04],
    [0.07, -0.06],
  ]
  const out: number[] = []
  const tipA = [0.03, 0.01, 1]
  const tipB = [-0.04, -0.02, -0.8]
  for (let i = 0; i < 4; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % 4]
    const A0 = [a[0], a[1], -0.3]
    const B0 = [b[0], b[1], -0.25]
    const A1 = [a[0] * 0.8, a[1] * 0.8, 0.35]
    const B1 = [b[0] * 0.8, b[1] * 0.8, 0.3]
    out.push(...A0, ...B0, ...A1, ...B0, ...B1, ...A1, ...A1, ...B1, ...tipA, ...B0, ...A0, ...tipB)
  }
  const fibres: number[] = []
  for (let i = 0; i < out.length; i += 3) fibres.push((out[i] + out[i + 1]) * 3, out[i + 2] * 0.12)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(out, 3))
  g.setAttribute('uv', new Float32BufferAttribute(fibres, 2))
  g.computeVertexNormals()
  return g
}

class Heap {
  readonly body: Bodies
  readonly mesh: InstancedMesh
  private readonly m = new Matrix4()
  private readonly c = new Color()

  constructor(air: Air, group: Group, g: BufferGeometry, count: number, feel: Feel, name: string, grain: Texture) {
    this.body = new Bodies(count, feel)
    const mat = new MeshStandardMaterial({
      roughness: 0.9,
      metalness: 0,
      map: grain,
      bumpMap: grain,
      bumpScale: 2.5,
    })
    this.mesh = new InstancedMesh(g, mat, count)
    this.mesh.name = `fx ${name}`
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.setColorAt(0, this.c.setRGB(1, 1, 1))
    this.mesh.layers.set(UNMIRRORED_LAYER)
    group.add(this.mesh)
    air.world.light(this.mesh)
    this.mesh.castShadow = false
    this.mesh.receiveShadow = true
    this.mesh.count = 0
    this.mesh.visible = false
  }

  tint(i: number, t: Rgb, k: number): void {
    this.mesh.setColorAt(i, this.c.setRGB(t[0] * k, t[1] * k, t[2] * k))
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  update(dt: number): void {
    const b = this.body
    if (!b.used && !b.dirty) return
    b.step(dt)
    if (!b.dirty) return
    b.dirty = false
    let any = false
    for (let i = 0; i < b.used; i++) {
      if (b.state[i]) any = true
      this.mesh.setMatrixAt(i, b.matrix(i, this.m))
    }
    this.mesh.count = b.used
    this.mesh.visible = any
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

const CASE: Record<WeaponId, [number, number]> = {
  pistol: [0.022, 1.25],
  carbine: [0.032, 1],
  repeater: [0.034, 0.9],
  sniper: [0.052, 1.05],
  heavy: [0.1, 1.1],
}

export class Debris {
  private readonly air: Air
  private readonly chips: Heap
  private readonly slivers: Heap
  readonly cases: Bodies
  private readonly brass: Pool
  private readonly light: Float32Array

  constructor(air: Air, town: Town, group: Group) {
    this.air = air
    const grain = grainTexture()
    this.chips = new Heap(
      air,
      group,
      chunk(),
      700,
      { bounce: 0.32, grip: 0.6, drag: 0.4, rest: 0.5, flat: 'y' },
      'chips',
      grain,
    )
    this.slivers = new Heap(
      air,
      group,
      splinter(),
      300,
      { bounce: 0.25, grip: 0.5, drag: 1.2, rest: 0.5, flat: 'z' },
      'splinters',
      grain,
    )
    this.cases = new Bodies(96, { bounce: 0.38, grip: 0.65, drag: 0.3, rest: 0.35, flat: 'z' })
    this.brass = new Pool(96, 4, lathe(CASING, 14), metal(town.with(air.u), [0.91, 0.68, 0.36], 1), {
      name: 'casings',
      order: 0,
    })
    this.light = new Float32Array(96 * 4)
    group.add(this.brass.mesh)
  }

  throw(
    wood: boolean,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    tint: Rgb,
    floor: number,
    life = 6,
  ): void {
    const h = wood ? this.slivers : this.chips
    const d = this.air.dice
    const i = h.body.add(
      x,
      y,
      z,
      vx,
      vy,
      vz,
      floor,
      size * (wood ? 0.06 : 0.4),
      life * d.range(0.7, 1.3),
      d.range(8, 30),
      d,
    )
    h.body.size[i * 3] = size * d.range(0.7, 1.3)
    h.body.size[i * 3 + 1] = size * d.range(0.6, 1.2)
    h.body.size[i * 3 + 2] = size * d.range(0.7, 1.4)
    h.tint(i, tint, d.range(0.7, 1.2))
  }

  casing(weapon: WeaponId, x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number): void {
    const [len, wide] = CASE[weapon]
    const d = this.air.dice
    const i = this.cases.add(x, y, z, vx, vy, vz, floor, len * wide * 0.115, 20, d.range(18, 35), d)
    this.cases.size[i * 3] = len * wide
    this.cases.size[i * 3 + 2] = len
    const a = this.air.ambient(x, y, z)
    this.light.set([this.air.sunlit(x, y, z), a.r, a.g, a.b], i * 4)
  }

  update(dt: number, own = dt): void {
    this.chips.update(dt)
    this.slivers.update(dt)
    const b = this.cases
    if (!b.used && !b.dirty) return
    b.step(own)
    if (!b.dirty) return
    b.dirty = false
    let n = 0
    const P = this.brass
    for (let i = 0; i < b.used; i++) {
      if (!b.state[i]) continue
      const k = Math.min(1, b.life[i] - b.age[i])
      const o = n++ * 16
      const j = i * 3
      P.put(o, b.pos[j], b.pos[j + 1], b.pos[j + 2], b.size[j + 2] * k)
      P.put(o + 4, b.rot[i * 4], b.rot[i * 4 + 1], b.rot[i * 4 + 2], b.rot[i * 4 + 3])
      P.put(o + 8, b.size[j] * k, this.light[i * 4], 0, 0.3)
      P.put(o + 12, (i * 0.618) % 1, this.light[i * 4 + 1], this.light[i * 4 + 2], this.light[i * 4 + 3])
    }
    P.show(n)
  }

  clear(): void {
    this.chips.body.clear()
    this.slivers.body.clear()
    this.cases.clear()
    this.update(0)
  }
}
