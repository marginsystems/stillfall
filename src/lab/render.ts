import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DataTexture,
  DataUtils,
  DirectionalLight,
  DoubleSide,
  EquirectangularReflectionMapping,
  Float32BufferAttribute,
  Group,
  HalfFloatType,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Points,
  PointsMaterial,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three'
import type { Material, Object3D, Scene, Texture, WebGLRenderer } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Level, Room, Vec3 } from '../sim/level.ts'
import { ARMS_LAYER, loadJson, setLayer, UNMIRRORED_LAYER } from '../view/assets.ts'
import type { Arms, Frame, LoadWorld, Look, WorldView } from '../view/contract.ts'
import { createStage, inspect } from '../view/render/index.ts'
import { cloudNoise, seeded } from '../view/render/noise.ts'
import { neutralLook } from '../view/render/tune.ts'
import { runBench } from './bench.ts'

const TO_SUN = new Vector3(0.42, 0.33, -0.85).normalize()
const SUN = new Color(1, 0.66, 0.38)

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function sampler(size: number, seed: number): (u: number, v: number) => number {
  const n = cloudNoise(size, seed)
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * size
    const y = (((v % 1) + 1) % 1) * size
    const i = Math.floor(x) % size
    const j = Math.floor(y) % size
    const i1 = (i + 1) % size
    const j1 = (j + 1) % size
    const fx = x - Math.floor(x)
    const fy = y - Math.floor(y)
    const a = n[j * size + i] + (n[j * size + i1] - n[j * size + i]) * fx
    const b = n[j1 * size + i] + (n[j1 * size + i1] - n[j1 * size + i]) * fx
    return a + (b - a) * fy
  }
}

function skyTexture(): DataTexture {
  const w = 1024
  const h = 512
  const n1 = sampler(256, 5)
  const n2 = sampler(256, 17)
  const raw = new Float32Array(w * h * 3)
  let energy = 0
  const flat = Math.hypot(TO_SUN.x, TO_SUN.z)
  for (let j = 0; j < h; j++) {
    const el = ((j + 0.5) / h - 0.5) * Math.PI
    const y = Math.sin(el)
    for (let i = 0; i < w; i++) {
      const az = ((i + 0.5) / w - 0.5) * Math.PI * 2
      const x = Math.cos(az) * Math.cos(el)
      const z = Math.sin(az) * Math.cos(el)
      const c = Math.max(0, x * TO_SUN.x + Math.max(y, 0) * TO_SUN.y + z * TO_SUN.z)
      const side = Math.pow(Math.max(0, (x * TO_SUN.x + z * TO_SUN.z) / (flat * Math.max(Math.cos(el), 1e-3))), 3)
      const up = Math.max(y, 0)
      const k = 1 / (up + 0.12)
      const cu = x * k * 0.18
      const cv = z * k * 0.18
      const cl = n1(cu, cv) * 0.65 + n2(cu * 3.1, cv * 3.1) * 0.35
      const cover = smooth(0.38, 0.62, cl) * smooth(0.0, 0.12, up)
      const lit = smooth(0.4, 0.8, n2(cu * 1.7 + 0.3, cv * 1.7))
      const g = Math.pow(c, 5)
      let r = 0.16 + 0.2 * (1 - up)
      let gg = 0.24 + 0.2 * (1 - up)
      let b = 0.4 + 0.15 * (1 - up)
      const shadeC = 0.22 + 0.5 * lit
      r += (shadeC * 0.85 - r) * cover
      gg += (shadeC * 0.92 - gg) * cover
      b += (shadeC * 1.08 - b) * cover
      const glow = g * 0.9 + Math.pow(c, 40) * 2 + Math.pow(c, 1500) * 30
      r = r * (1 + g * 0.5) + glow * 1.4
      gg = gg * (1 + g * 0.3) + glow * 0.95
      b = b * (1 + g * 0.1) + glow * 0.6
      const band = Math.exp(-up / 0.12) * 0.6
      r += (0.75 + side * 1.6 - r) * band
      gg += (0.74 + side * 0.8 - gg) * band
      b += (0.78 + side * 0.1 - b) * band
      if (y < 0) {
        const f = smooth(0, 0.17, -y)
        r += (0.16 - r) * f
        gg += (0.11 - gg) * f
        b += (0.08 - b) * f
      }
      raw.set([r, gg, b], (j * w + i) * 3)
      if (y > 0)
        energy += (0.2126 * r + 0.7152 * gg + 0.0722 * b) * y * Math.cos(el) * ((Math.PI / h) * ((2 * Math.PI) / w))
    }
  }
  const s = 1.25 / energy
  const data = new Uint16Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = DataUtils.toHalfFloat(Math.min(40, raw[i * 3 + c] * s))
    data[i * 4 + 3] = 0x3c00
  }
  const t = new DataTexture(data, w, h, RGBAFormat, HalfFloatType)
  t.mapping = EquirectangularReflectionMapping
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}

type Painter = (u: number, v: number, n: number, m: number) => [number, number, number, number]
const grainA = sampler(256, 21)
const grainB = sampler(256, 33)

interface Skin {
  map: Texture
  normalMap: Texture
  roughnessMap: Texture
}

function skin(paint: Painter, bump: number): Skin {
  const size = 512
  const color = new Uint8Array(size * size * 4)
  const rough = new Uint8Array(size * size * 4)
  const normal = new Uint8Array(size * size * 4)
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size
      const v = y / size
      const [r, g, b, hh] = paint(u, v, grainA(u, v), grainB(u * 4, v * 4))
      const i = y * size + x
      height[i] = hh
      color.set(
        [r * 255, g * 255, b * 255, 255].map((c) => Math.max(0, Math.min(255, c))),
        i * 4,
      )
      const ro = 255 * Math.min(1, 0.65 + 0.35 * grainB(u * 2, v * 2) - (hh < 0.3 ? 0.3 : 0))
      rough.set([ro, ro, ro, 255], i * 4)
    }
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * bump
      const dy = (at(x, y - 1) - at(x, y + 1)) * bump
      const l = Math.hypot(dx, dy, 1)
      normal.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * size + x) * 4)
    }
  const make = (d: Uint8Array): DataTexture => {
    const t = new DataTexture(d, size, size, RGBAFormat)
    t.wrapS = t.wrapT = RepeatWrapping
    t.generateMipmaps = true
    t.minFilter = LinearMipmapLinearFilter
    t.magFilter = LinearFilter
    t.anisotropy = 8
    t.needsUpdate = true
    return t
  }
  const map = make(color)
  map.colorSpace = SRGBColorSpace
  return { map, normalMap: make(normal), roughnessMap: make(rough) }
}

const tone = (r: number, g: number, b: number, k: number, h: number): [number, number, number, number] => [
  r * k,
  g * k,
  b * k,
  h,
]

function skins(): Record<string, Skin> {
  return {
    concrete: skin((u, v, n, m) => {
      const seam = (v * 8) % 1 < 0.03 || (u * 2) % 1 < 0.006 ? 0.7 : 1
      const streak = 0.85 + 0.25 * grainB(u * 6, v * 0.5)
      return tone(0.62, 0.6, 0.57, (0.75 + 0.35 * n + 0.15 * m) * seam * streak, seam * 0.5 + m * 0.3)
    }, 3),
    plaster: skin((_u, v, n, m) => {
      const low = v < 0.3
      const chip = smooth(0.62, 0.66, n * 0.7 + m * 0.4)
      const k = 0.85 + 0.2 * m
      if (low && chip < 0.5) return tone(0.3, 0.45, 0.43, k, 0.6)
      return tone(0.74, 0.7, 0.62, k * (0.85 + 0.2 * n), 0.5 + m * 0.2)
    }, 2),
    ground: skin((u, v, n, m) => {
      const wet = smooth(0.6, 0.68, n)
      const k = (0.75 + 0.35 * m) * (1 - wet * 0.3)
      return tone(0.5, 0.4, 0.32, k * (0.8 + 0.3 * grainB(u * 9, v * 9)), wet > 0.5 ? 0.25 : 0.4 + m * 0.25)
    }, 1.5),
    floor: skin((u, v, n, m) => {
      const seam = (u * 4) % 1 < 0.015 || (v * 4) % 1 < 0.015 ? 0.6 : 1
      return tone(0.55, 0.5, 0.45, (0.8 + 0.3 * n + 0.2 * (m > 0.7 ? 1 : 0)) * seam, seam * 0.5)
    }, 2),
    brick: skin((u, v, n, m) => {
      const row = Math.floor(v * 16)
      const bu = u * 6 + (row % 2) * 0.5
      const mortar = (v * 16) % 1 < 0.1 || bu % 1 < 0.04
      const id = Math.sin(row * 12.9 + Math.floor(bu) * 78.2) * 0.5 + 0.5
      if (mortar) return tone(0.6, 0.57, 0.52, 0.9, 0.35)
      return tone(0.55, 0.32, 0.24, 0.7 + 0.3 * id + 0.3 * n * m, 0.7 + m * 0.2)
    }, 4),
    wood: skin((u, v, n, m) => {
      const plank = (u * 6) % 1 < 0.03 ? 0.5 : 1
      return tone(0.5, 0.36, 0.24, (0.7 + 0.5 * grainB(u * 8, v * 0.7) + 0.1 * n + 0.1 * m) * plank, plank * 0.6)
    }, 3),
    metal: skin((_u, _v, n, m) => {
      const rust = smooth(0.6, 0.7, n + m * 0.2)
      return tone(0.35 + rust * 0.2, 0.42 - rust * 0.12, 0.4 - rust * 0.22, 0.8 + 0.3 * m, 0.5 + rust * 0.2)
    }, 2),
  }
}

class Batch {
  private readonly parts = new Map<Material, BufferGeometry[]>()
  add(m: Material, g: BufferGeometry, metres = 4): void {
    const geo = g.index ? g.toNonIndexed() : g
    const p = geo.getAttribute('position')
    const n = geo.getAttribute('normal')
    const uv = new Float32Array(p.count * 2)
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i))
      const ay = Math.abs(n.getY(i))
      const az = Math.abs(n.getZ(i))
      const [u, v] =
        ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]
      uv[i * 2] = u / metres
      uv[i * 2 + 1] = v / metres
    }
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    const list = this.parts.get(m) ?? []
    list.push(geo)
    this.parts.set(m, list)
  }
  box(m: Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, metres = 4): void {
    this.add(
      m,
      new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
      metres,
    )
  }
  turned(m: Material, c: Vec3, s: Vec3, yaw: number, metres = 2): void {
    this.add(m, new BoxGeometry(...s).rotateY(yaw).translate(...c), metres)
  }
  post(m: Material, x: number, z: number, r: number, h: number, y = 0): void {
    this.add(m, new CylinderGeometry(r, r, h, 20).translate(x, y + h / 2, z), 2)
  }
  build(into: Object3D, cast = true): void {
    for (const [m, list] of this.parts) {
      const mesh = new Mesh(mergeGeometries(list), m)
      mesh.castShadow = cast
      mesh.receiveShadow = true
      into.add(mesh)
    }
  }
}

function puff(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  if (g) {
    const img = g.createImageData(128, 128)
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const r = Math.hypot(x - 64, y - 64) / 64
        const a = Math.pow(Math.max(0, 1 - r), 1.3) * smooth(0.1, 0.9, 1.1 - r + (grainA(x / 90, y / 90) - 0.5) * 1.2)
        img.data.set([255, 255, 255, Math.min(255, a * 255)], (y * 128 + x) * 4)
      }
    g.putImageData(img, 0, 0)
  }
  return new CanvasTexture(c)
}

const HALL: Room = { name: 'hall', min: [-7, 0, -16], max: [7, 4.4, -4] }

function wall(
  b: Batch,
  m: Material,
  alongX: boolean,
  at: number,
  from: number,
  to: number,
  h: number,
  holes: number[][],
): void {
  const t = 0.2
  const put = (a0: number, a1: number, y0: number, y1: number): void => {
    if (a1 - a0 < 1e-3 || y1 - y0 < 1e-3) return
    if (alongX) b.box(m, a0, y0, at - t, a1, y1, at + t, 4.4)
    else b.box(m, at - t, y0, a0, at + t, y1, a1, 4.4)
  }
  let cur = from
  for (const [a0, a1, y0, y1] of holes) {
    put(cur, a0, 0, h)
    put(a0, a1, 0, y0)
    put(a0, a1, y1, h)
    cur = a1
  }
  put(cur, to, 0, h)
}

function labWorld(scene: Scene, renderer: WebGLRenderer): WorldView {
  const rand = seeded(4)
  const sky = skyTexture()
  scene.background = sky
  const pmrem = new PMREMGenerator(renderer)
  const env = pmrem.fromEquirectangular(sky).texture
  scene.environment = env
  scene.environmentIntensity = 1
  const sun = new DirectionalLight(SUN, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 220 })
  sun.layers.enableAll()
  scene.add(sun, sun.target)

  const s = skins()
  const out = (k: string, extra: Partial<MeshStandardMaterial> = {}): MeshStandardMaterial =>
    Object.assign(new MeshStandardMaterial({ ...s[k], roughness: 1 }), extra)
  const inn = (k: string, extra: Partial<MeshStandardMaterial> = {}): MeshStandardMaterial =>
    out(k, { envMap: env, envMapIntensity: 0.16, ...extra })

  const ground = new Mesh(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), out('ground'))
  const guv = ground.geometry.getAttribute('uv')
  for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) * 600, guv.getY(i) * 600)
  ground.receiveShadow = true
  scene.add(ground)

  const b = new Batch()
  const concrete = out('concrete')
  const brick = out('brick')
  const wood = out('wood')
  const metal = out('metal', { metalness: 0.4, roughness: 0.6 })
  const pane = new MeshStandardMaterial({ color: 0x15191c, roughness: 0.15, metalness: 0.5 })
  const plaster = inn('plaster')
  const floor = inn('floor', { roughness: 0.6 })
  const slab = inn('concrete')
  const desk = inn('wood')
  const steel = inn('metal', { metalness: 0.3, roughness: 0.6 })

  const H = 4.4
  const windows = [-5.6, -2.4, 0.8, 4].map((x) => [x, x + 1.7, 1.1, 3.5])
  wall(b, plaster, true, -16.2, -7.4, 7.4, H, windows)
  wall(b, plaster, false, 7.2, -16, -4, H, [
    [-13, -11.2, 1.1, 3.5],
    [-9, -7.2, 1.1, 3.5],
  ])
  wall(b, plaster, false, -7.2, -16, -4, H, [])
  wall(b, plaster, true, -3.8, -7.4, 7.4, H, [[2, 3.8, 0, 2.6]])
  b.box(concrete, -7.6, H, -16.6, 7.6, H + 0.4, -3.4)
  b.box(slab, -7, H - 0.02, -16, 7, H, -4)
  b.box(floor, -7.3, 0, -16.3, 7.3, 0.02, -3.7, 3)
  for (const [x0, x1, y0, y1] of windows) {
    const mx = (x0 + x1) / 2
    b.box(steel, mx - 0.04, y0, -16.25, mx + 0.04, y1, -16.15)
    for (const y of [1.9, 2.7]) b.box(steel, x0, y - 0.04, -16.25, x1, y + 0.04, -16.15)
  }
  for (const z of [-12.1, -8.1]) b.box(steel, 7.15, 1.1, z - 0.04, 7.25, 3.5, z + 0.04)
  for (const x of [-3.2, 0, 3.2]) {
    b.box(slab, x - 0.25, 0, -10.25, x + 0.25, H, -9.75)
    b.box(slab, x - 0.2, H - 0.45, -16.1, x + 0.2, H + 0.2, -3.9)
  }
  b.box(desk, -5.5, 0.75, -13.5, -3.7, 0.8, -12.6, 2)
  for (const [x, z] of [
    [-5.4, -13.4],
    [-3.8, -13.4],
    [-5.4, -12.7],
    [-3.8, -12.7],
  ])
    b.box(steel, x - 0.03, 0, z - 0.03, x + 0.03, 0.75, z + 0.03)
  for (let i = 0; i < 4; i++) b.box(steel, -7, 0, -14 + i * 0.7, -6.4, 1.4 + (i % 2) * 0.5, -13.4 + i * 0.7)
  b.turned(desk, [1.6, 0.45, -12.5], [0.9, 0.9, 0.9], 0.3)
  b.turned(desk, [2.3, 0.3, -11.6], [0.6, 0.6, 0.6], -0.4)
  b.turned(desk, [1.5, 1.15, -12.5], [0.5, 0.5, 0.5], 0.8)
  b.box(desk, -4.5, 0, -7, -1.5, 0.9, -6.2, 2)
  b.box(steel, -6.9, 0, -6.5, -6.5, 2.2, -4.5)

  for (let i = 0; i < 9; i++) {
    const z = 14 - i * 5
    b.post(concrete, -16, z, 0.4, 6)
    b.post(concrete, -24, z, 0.4, 6)
    b.box(concrete, -25, 6, z - 0.35, -15, 6.8, z + 0.35)
  }
  b.box(concrete, -16.4, 6.8, -27, -15.6, 7.4, 15)
  b.box(concrete, -24.4, 6.8, -27, -23.6, 7.4, 15)

  const blocks: [number, number, number, number, number][] = [
    [22, -30, 32, -18, 12],
    [30, -56, 42, -44, 16],
    [2, -62, 12, -52, 12],
    [-14, -52, -4, -42, 13],
    [24, -6, 36, 8, 9],
    [26, 16, 40, 32, 12],
    [-10, 30, 4, 40, 10],
    [-40, 20, -28, 34, 14],
    [-44, -20, -34, -4, 9],
    [44, -20, 56, 0, 18],
  ]
  blocks.forEach(([x0, z0, x1, z1, h], i) => {
    const m = i % 2 ? brick : concrete
    b.box(m, x0, 0, z0, x1, h, z1)
    b.box(concrete, x0 - 0.3, h, z0 - 0.3, x1 + 0.3, h + 0.5, z1 + 0.3)
    for (let y = 3.5; y < h - 1; y += 3.5) b.box(concrete, x0 - 0.15, y, z0 - 0.15, x1 + 0.15, y + 0.25, z1 + 0.15)
    for (let y = 1.2; y < h - 2; y += 3.5) {
      for (let x = x0 + 1.5; x < x1 - 2; x += 3) b.box(pane, x, y, z0 - 0.04, x + 1.4, y + 1.6, z1 + 0.04)
      for (let z = z0 + 1.5; z < z1 - 2; z += 3) b.box(pane, x0 - 0.04, y, z, x1 + 0.04, y + 1.6, z + 1.4)
    }
  })
  b.post(concrete, 52, -80, 3, 45)
  b.post(metal, -30, -60, 4, 8, 10)
  for (const [x, z] of [
    [-33, -63],
    [-27, -63],
    [-33, -57],
    [-27, -57],
  ])
    b.post(metal, x, z, 0.25, 10)

  for (let i = 0; i < 26; i++) {
    const x = -12 + rand() * 34
    const z = -1 + rand() * 26
    if (Math.hypot(x - 12, z - 14) < 5 || Math.hypot(x - 10, z - 4) < 4 || Math.hypot(x - 16, z + 2) < 6) continue
    const k = 0.5 + rand() * 0.7
    if (i % 3 === 0) b.post(metal, x, z, 0.3, 0.95)
    else if (i % 3 === 1) b.turned(wood, [x, k / 2, z], [k, k, k], rand() * 3)
    else b.turned(concrete, [x, 0.45, z], [2.4, 0.9, 0.5], rand() * 3)
  }
  b.turned(wood, [9, 0.6, 1], [1.2, 1.2, 1.2], 0.4)
  b.turned(wood, [9.1, 1.55, 1], [0.7, 0.7, 0.7], 0.9)
  b.post(metal, 10.4, 1.6, 0.3, 0.95)
  for (let i = 0; i < 12; i++) b.post(metal, 12 + i * 0.01, 8 - i * 2.5 + 14, 0.04, 1.2)
  const posts: Vec3[] = []
  for (let i = 0; i < 6; i++) posts.push([21, 4, 22 - i * 11], [-13, 4, 22 - i * 11])
  for (const [x, y, z] of posts) b.post(metal, x, z, 0.07, y)
  for (let i = 0; i < 8; i++) b.box(concrete, 14 + i * 2.2, 0, -40 + i * 1.1, 15 + i * 2.2, 9, -39 + i * 1.1)
  b.turned(concrete, [22.2, 9.6, -35.65], [19, 1.2, 3], -Math.atan2(1.1, 2.2), 4)
  b.build(scene)

  const far = new InstancedMesh(
    new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new MeshStandardMaterial({ color: 0x8a7a6c, roughness: 0.95 }),
    360,
  )
  const mtx = new Matrix4()
  const tint = new Color()
  for (let i = 0; i < 360; i++) {
    const a = rand() * Math.PI * 2
    const ring = i < 260
    const d = ring ? 110 + Math.pow(rand(), 1.2) * 1300 : 1500 + rand() * 300
    const w = ring ? 10 + rand() * 22 + d * 0.02 : 120 + rand() * 200
    const h = ring ? 6 + rand() * 18 + d * 0.05 * rand() : 60 + rand() * 160
    mtx
      .makeRotationY(rand() * 3)
      .scale(new Vector3(w, h, w * (0.6 + rand())))
      .setPosition(Math.cos(a) * d, -1, Math.sin(a) * d)
    far.setMatrixAt(i, mtx)
    far.setColorAt(i, ring ? tint.setHSL(0.07, 0.15, 0.6 + rand() * 0.4) : tint.setHSL(0.03, 0.5, 0.55))
  }
  far.frustumCulled = false
  scene.add(far)

  const glowMat = (r: number, g: number, bl: number): MeshBasicMaterial =>
    new MeshBasicMaterial({ color: new Color(r, g, bl) })
  const warm = glowMat(14, 8, 3.5)
  const cyan = glowMat(1, 7, 9)
  const lamp = (x: number, y: number, z: number, m: Material, r = 0.12): void => {
    const mesh = new Mesh(new SphereGeometry(r, 16, 12), m)
    mesh.position.set(x, y, z)
    scene.add(mesh)
  }
  lamp(-3, 3.2, -6.6, warm)
  lamp(-5.5, 1.2, -4.3, cyan, 0.08)
  const screenGlow = new Mesh(new BoxGeometry(0.6, 0.4, 0.05), glowMat(0.02, 0.16, 0.14))
  screenGlow.position.set(-3, 1.15, -6.6)
  scene.add(screenGlow)
  const bulb = new PointLight(0xffa860, 6, 9, 2)
  bulb.position.set(-3, 3, -6.6)
  scene.add(bulb)
  posts.forEach(([x, y, z], i) => lamp(x, y + 0.1, z, i % 5 === 3 ? cyan : warm, 0.16))

  const soft = puff()
  const fx = new Group()
  for (let i = 0; i < 14; i++) {
    const sp = new Sprite(
      new SpriteMaterial({
        map: soft,
        color: new Color(3.2, 1.1, 0.25),
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    )
    sp.position.set(15 + (rand() - 0.5) * 0.9, 0.3 + i * 0.1 + rand() * 0.3, 2 + (rand() - 0.5) * 0.9)
    sp.scale.setScalar(1.3 - i * 0.05 + rand() * 0.4)
    fx.add(sp)
  }
  for (let i = 0; i < 16; i++) {
    const sp = new Sprite(
      new SpriteMaterial({
        map: soft,
        color: new Color(0.12, 0.115, 0.11),
        opacity: 0.7,
        depthWrite: false,
        transparent: true,
      }),
    )
    sp.position.set(15 + i * 0.2 + rand() * 0.6, 2 + i * 0.5, 2 + i * 0.15)
    sp.scale.setScalar(1.5 + i * 0.3)
    fx.add(sp)
  }
  const tracer = new Mesh(
    new BoxGeometry(6, 0.03, 0.03),
    new MeshBasicMaterial({
      color: new Color(20, 9, 3),
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  tracer.position.set(17, 2.4, -4)
  tracer.rotation.set(0, 0.5, 0.08)
  fx.add(tracer)
  const drops = new Float32Array(3000 * 3)
  for (let i = 0; i < 3000; i++) {
    const x = -30 + rand() * 60
    const z = -40 + rand() * 65
    drops.set([x, Math.abs(x) < 8 && z > -17 && z < -3 ? -50 : rand() * 12, z], i * 3)
  }
  const rainGeo = new BufferGeometry()
  rainGeo.setAttribute('position', new Float32BufferAttribute(drops, 3))
  fx.add(
    new Points(
      rainGeo,
      new PointsMaterial({
        color: new Color(0.9, 1, 1.1),
        size: 0.025,
        map: soft,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    ),
  )
  const beam = new Mesh(
    new CylinderGeometry(18, 30, 900, 24, 1, true),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      vertexShader:
        'varying float h; varying vec3 n; varying vec3 v; void main(){ h = uv.y; vec4 w = modelMatrix * vec4(position,1.); n = normalize(mat3(modelMatrix)*normal); v = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader:
        'varying float h; varying vec3 n; varying vec3 v; void main(){ float f = pow(abs(dot(normalize(n), normalize(v))), 2.); gl_FragColor = vec4(vec3(.5,.9,1.2)*f*(1.-h)*1.5, 1.); }',
    }),
  )
  beam.position.set(-250, 450, -1100)
  fx.add(beam)
  setLayer(fx, UNMIRRORED_LAYER)
  scene.add(fx)

  const level: Level = {
    half: 60,
    sun: [TO_SUN.x, TO_SUN.y, TO_SUN.z],
    solids: [],
    panes: [],
    hazards: [],
    rooms: [HALL],
    spawns: [],
    spots: [],
    puddles: [],
    lamps: [],
    opening: { at: [4, 0, 12], yaw: 0, team: 0 },
    boss: { at: [0, 0, 20], yaw: 0, team: 1 },
  }
  const inside = (p: Vector3): boolean =>
    p.x > HALL.min[0] && p.x < HALL.max[0] && p.z > HALL.min[2] && p.z < HALL.max[2] && p.y < HALL.max[1]
  const centre = new Vector3()
  return {
    level,
    sun,
    toSun: TO_SUN.clone(),
    sunColor: SUN.clone(),
    skyColor: new Color(0.39, 0.38, 0.46),
    groundColor: new Color(0.13, 0.09, 0.07),
    light(o) {
      o.traverse((c) => {
        if (c instanceof Mesh) c.receiveShadow = true
      })
    },
    ambient: (p, c) => (inside(p) ? c.setRGB(0.06, 0.058, 0.06) : c.setRGB(0.36, 0.36, 0.42)),
    shelter: (p) => (inside(p) ? 1 : 0),
    setPane() {},
    setHazard() {},
    refine: () => Promise.resolve(),
    prepare(_r, frame) {
      frame.camera.getWorldDirection(centre)
      centre.y = 0
      centre.normalize().multiplyScalar(15).add(frame.camera.position)
      centre.set(Math.round(centre.x), 0, Math.round(centre.z))
      sun.target.position.copy(centre)
      sun.position.copy(centre).addScaledVector(TO_SUN, 100)
      sun.target.updateMatrixWorld()
    },
    toggle() {},
  }
}

function fakeArms(): Arms {
  const root = new Group()
  const gun = new Group()
  const dark = new MeshStandardMaterial({ color: 0x2a2c2e, metalness: 0.7, roughness: 0.38 })
  const stock = new MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.55 })
  const cloth = new MeshStandardMaterial({ color: 0x6b6448, roughness: 0.95 })
  const part = (g: BufferGeometry, m: Material, x: number, y: number, z: number): void => {
    const mesh = new Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.receiveShadow = true
    gun.add(mesh)
  }
  part(new BoxGeometry(0.05, 0.07, 0.32), dark, 0, 0, 0)
  part(new CylinderGeometry(0.012, 0.014, 0.4, 12).rotateX(Math.PI / 2), dark, 0, 0.015, -0.42)
  part(new BoxGeometry(0.055, 0.055, 0.22), stock, 0, -0.005, -0.26)
  part(new BoxGeometry(0.03, 0.14, 0.06).rotateX(0.2), dark, 0, -0.1, -0.06)
  part(new CylinderGeometry(0.02, 0.02, 0.16, 12).rotateX(Math.PI / 2), dark, 0, 0.065, -0.02)
  part(new BoxGeometry(0.045, 0.09, 0.25), stock, 0, -0.03, 0.27)
  part(new SphereGeometry(0.045, 12, 10), cloth, 0, -0.04, -0.26)
  gun.position.set(0.17, -0.19, -0.5)
  gun.rotation.y = 0.06
  root.add(gun)
  setLayer(root, ARMS_LAYER)
  const camera = new PerspectiveCamera(55, 16 / 9, 0.01, 10)
  return {
    root,
    camera,
    bring: () => Promise.resolve({ roots: [] }),
    update(_s, frame) {
      root.position.copy(frame.camera.position)
      root.quaternion.copy(frame.camera.quaternion)
      camera.position.copy(frame.camera.position)
      camera.quaternion.copy(frame.camera.quaternion)
      camera.aspect = frame.camera.aspect
      camera.updateProjectionMatrix()
    },
    fire() {},
    kick: (o) => o.set(0, 0, 0),
    muzzle: (o) => o,
    eject: (o) => o,
  }
}

interface Shot {
  at: Vec3
  to: Vec3
  look?: Partial<Look>
  fov?: number
  arms?: boolean
  off?: 'occlusion' | 'shafts' | 'fog' | 'bloom' | 'split'
  from?: string
  walk?: Vec3
}

const toward: Shot = { at: [10, 1.7, 16], to: [26, 9, -30] }
const away: Shot = { at: [16, 1.7, -28], to: [2, 4, 10] }
const street: Shot = { at: [-27, 1.7, 12], to: [-14, 5, -14] }
const hall: Shot = { at: [-5.8, 1.6, -5], to: [3, 1.8, -14] }
const side: Shot = { at: [5.5, 1.7, -5.5], to: [-4, 1.6, -13] }
const crates: Shot = { at: [11.5, 1.4, 5.5], to: [9, 1, 1] }

const SHOTS: Record<string, Shot> = {
  toward,
  away,
  colonnade: street,
  vista: { at: [-20, 24, 60], to: [60, 0, -400], arms: false },
  interior: hall,
  'interior-side': side,
  effects: { at: [11, 1.7, 11], to: [17, 4, -4] },
  'effects-unsplit': { at: [11, 1.7, 11], to: [17, 4, -4], off: 'split' },
  'plain-toward': { ...toward, off: 'fog' },
  'plain-interior': { ...hall, off: 'shafts' },
  'plain-colonnade': { ...street, off: 'shafts' },
  slow: { ...toward, look: { slow: 1 } },
  hurt: { ...toward, look: { hurt: 0.9 } },
  flash: { ...toward, look: { flash: 0.6 } },
  scope: { at: [10, 1.7, 16], to: [30, 14, -110], fov: 12, look: { scope: 1 }, arms: false },
  'scope-half': { at: [10, 1.7, 16], to: [30, 14, -110], fov: 30, look: { scope: 0.5 }, arms: false },
  cinema: { ...crates, look: { cinema: 1, focus: 5.2, blur: 0.8 }, arms: false },
  shake: { ...toward, look: { shake: 1 } },
  fade: { ...toward, look: { fade: 0.6 } },
  exposure: { ...toward, look: { exposure: 2 } },
  dof: { ...crates, look: { focus: 5.2, blur: 1 } },
  'dof-far': { ...crates, look: { focus: 40, blur: 1 }, arms: false },
  'dof-aim': { ...toward, fov: 45, look: { focus: 40, blur: 0.25 } },
  adapt: { ...hall, from: 'toward' },
  moving: { ...hall, walk: [1.5, 0, -0.6] },
}

interface WorldShot {
  name: string
  at: Vec3
  look: Vec3
  off?: string
}

const loaders = import.meta.glob<{ loadWorld: LoadWorld }>('../view/world/index.ts')

runBench(async (canvas) => {
  const params = new URLSearchParams(location.search)
  const stage = createStage(canvas)
  const ratio = Number(params.get('ratio') ?? 1)
  stage.resize(innerWidth, innerHeight, ratio)
  const ctl = inspect(stage)
  if (!ctl) throw Error('no controls')
  const loader = params.has('world') ? Object.values(loaders)[0] : undefined
  if (loader) document.head.append(Object.assign(document.createElement('base'), { href: '../' }))
  const world = loader
    ? await (await loader()).loadWorld(stage.renderer, stage.scene, { progress: () => {} })
    : labWorld(stage.scene, stage.renderer)
  const arms = fakeArms()
  stage.scene.add(arms.root)
  if (loader) {
    world.light(arms.root)
    arms.root.traverse((o) => (o.castShadow = false))
  }
  stage.attach(world, arms)
  const shots: Record<string, Shot> = { ...SHOTS }
  if (loader) {
    for (const k of Object.keys(shots)) delete shots[k]
    const s = world.toSun
    const o = world.level.opening.at
    const base: Vec3 = [o[0], o[1] + 1.65, o[2]]
    const yaw = world.level.opening.yaw
    shots.open = { at: base, to: [base[0] - Math.sin(yaw) * 10, base[1] + 0.5, base[2] - Math.cos(yaw) * 10] }
    shots.toward = { at: base, to: [base[0] + s.x * 10, base[1] + 1.5, base[2] + s.z * 10] }
    shots.away = { at: base, to: [base[0] - s.x * 10, base[1] + 0.5, base[2] - s.z * 10] }
    shots.high = { at: [base[0], 30, base[2]], to: [base[0] + s.x * 100, 20, base[2] + s.z * 100], arms: false }
    const info = (await loadJson('world/scene.json').catch(() => ({}))) as { shots?: WorldShot[] }
    for (const v of info.shots ?? []) if (!v.off) shots[`w-${v.name}`] = { at: v.at, to: v.look }
    const first = shots['w-opening'] ?? shots.open
    shots['x-slow'] = { ...first, look: { slow: 1 } }
    shots['x-cinema'] = { ...first, look: { cinema: 1, focus: 8, blur: 0.7 }, arms: false }
    shots['x-scope'] = { ...first, fov: 12, look: { scope: 1 }, arms: false }
    shots['x-hurt'] = { ...first, look: { hurt: 0.8 } }
    shots.scope = shots['x-scope']
    shots.slow = shots['x-slow']
    shots.interior = shots['w-lab'] ?? first
    shots.dof = { ...first, look: { focus: 8, blur: 1 } }
    const extra = params.get('views')
    if (extra) Object.assign(shots, JSON.parse(extra) as Record<string, Shot>)
  }
  const frame: Frame = { dt: 0, real: 0, time: 3, slow: 0, camera: stage.camera }
  const state = {
    weapon: 'carbine',
    aim: 0,
    speed: 0,
    sprint: 0,
    crouch: 0,
    grounded: true,
    turnX: 0,
    turnY: 0,
    reload: -1,
    cycle: -1,
    draw: 1,
    ammo: 30,
    hidden: false,
  } as const
  const step = (dt: number): void => {
    frame.real = frame.dt = dt
    frame.time += dt
    arms.update(state, frame)
    stage.draw(frame)
  }
  const place = (s: Shot): void => {
    stage.camera.position.set(...s.at)
    stage.camera.fov = s.fov ?? 62
    stage.camera.updateProjectionMatrix()
    stage.camera.lookAt(...s.to)
    stage.camera.updateMatrixWorld()
    Object.assign(stage.look, neutralLook(), s.look ?? {})
    arms.root.visible = s.arms ?? true
    for (const k of Object.keys(ctl.on) as (keyof typeof ctl.on)[]) ctl.on[k] = k !== s.off && !params.has(`no-${k}`)
  }
  const settle = Number(params.get('settle') ?? 6)
  const seen: Record<string, number> = {}
  addEventListener('resize', () => stage.resize(innerWidth, innerHeight, Number(params.get('ratio') ?? 1)))

  const costs: Record<string, number> = {}
  if (params.has('cost')) {
    const gl = stage.renderer.getContext() as WebGL2RenderingContext
    const px = new Uint8Array(4)
    const sync = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number } | null
    const idle = (): Promise<void> => new Promise((done) => setTimeout(done, 50))
    for (const name of ['toward', 'interior', 'dof', 'scope', 'slow', 'shake']) {
      const s = shots[name]
      if (!s) continue
      place(s)
      for (let i = 0; i < 20; i++) step(1 / 60)
      sync()
      const t0 = performance.now()
      for (let i = 0; i < 90; i++) step(1 / 60)
      sync()
      costs[`${name}.frame`] = +((performance.now() - t0) / 90).toFixed(2)
      if (!timer) continue
      const open: [string, WebGLQuery][] = []
      let live: WebGLQuery | null = null
      ctl.mark = (m) => {
        if (live) {
          gl.endQuery(timer.TIME_ELAPSED_EXT)
          open.push([m, live])
        }
        live = null
        if (m === 'grade') return
        live = gl.createQuery()
        gl.beginQuery(timer.TIME_ELAPSED_EXT, live)
      }
      for (let i = 0; i < 30; i++) step(1 / 60)
      ctl.mark = null
      sync()
      await idle()
      const acc: Record<string, number> = {}
      for (const [m, q] of open) {
        acc[m] = (acc[m] ?? 0) + Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6 / 30
        gl.deleteQuery(q)
      }
      for (const [m, v] of Object.entries(acc)) costs[`${name}.${m}`] = +v.toFixed(3)
    }
  }

  return {
    shots: Object.keys(shots),
    show(name) {
      const s = shots[name] ?? Object.values(shots)[0]
      frame.time = 3
      if (s.from) {
        place(shots[s.from])
        ctl.snap()
        for (let i = 0; i < 5; i++) step(1 / 30)
        place(s)
        for (let i = 0; i < 8; i++) step(1 / 20)
      } else {
        place(s)
        ctl.snap()
        for (let i = 0; i < settle; i++) step(1 / 30)
        if (s.walk) {
          stage.resize(innerWidth / 2, innerHeight / 2, 1)
          step(1 / 30)
          stage.resize(innerWidth, innerHeight, ratio)
          for (let i = 0; i < 20; i++) {
            stage.camera.position.addScaledVector(new Vector3(...s.walk), 1 / 30)
            stage.camera.rotateY(0.01)
            step(1 / 30)
          }
        }
      }
      if (params.has('meter')) seen[name] = +ctl.exposure().seen.toFixed(2)
    },
    advance: (dt) => step(dt),
    info: () => ({ ...stage.report(), ...ctl.exposure(), seen, costs }),
  }
})
