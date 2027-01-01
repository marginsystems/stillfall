import {
  AddEquation,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  ZeroFactor,
} from 'three'
import type { IUniform, ShaderMaterialParameters } from 'three'
import { UNMIRRORED_LAYER } from '../assets.ts'
import { MATH, OUT, SHARED } from './glsl.ts'

export type Uniforms = Record<string, IUniform>
export type FxMesh = Mesh<InstancedBufferGeometry, ShaderMaterial>

export function vertex(body: string): string {
  return SHARED + MATH + body
}
export function fragment(body: string): string {
  return SHARED + MATH + OUT + body
}

export function overlay(
  uniforms: Uniforms,
  vert: string,
  frag: string,
  more: ShaderMaterialParameters = {},
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    vertexShader: vertex(vert),
    fragmentShader: fragment(frag),
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    ...more,
  })
}

export function shape(points: number[], index: number[], size = 3): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(points, size))
  if (index.length) g.setIndex(index)
  return g
}

export const quad = (): BufferGeometry => shape([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3])

export function strip(parts: number): BufferGeometry {
  const p: number[] = []
  const index: number[] = []
  for (let i = 0; i <= parts; i++) {
    p.push(i / parts, -1, 0, i / parts, 1, 0)
    if (i < parts) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  }
  return shape(p, index)
}

export function grid(nx: number, ny = nx): BufferGeometry {
  const p: number[] = []
  const index: number[] = []
  const w = nx + 1
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      p.push((i / nx) * 2 - 1, (j / ny) * 2 - 1, 0)
      if (i < nx && j < ny) {
        const k = j * w + i
        index.push(k, k + 1, k + w + 1, k, k + w + 1, k + w)
      }
    }
  return shape(p, index)
}

interface Place {
  name: string
  order: number
  mirrored?: boolean
}

export function instanced(base: BufferGeometry, material: ShaderMaterial, place: Place): FxMesh {
  const g = new InstancedBufferGeometry()
  g.setIndex(base.index)
  for (const [n, a] of Object.entries(base.attributes)) g.setAttribute(n, a)
  g.instanceCount = 0
  const mesh = new Mesh(g, material)
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = place.order
  mesh.name = `fx ${place.name}`
  mesh.layers.set(place.mirrored ? 0 : UNMIRRORED_LAYER)
  return mesh
}

export class Pool {
  readonly count: number
  readonly stride: number
  readonly data: Float32Array
  readonly buffer: InstancedInterleavedBuffer
  readonly mesh: FxMesh
  next = 0
  used = 0
  until = -1
  private lo = 0
  private hi = -1

  constructor(count: number, rows: number, base: BufferGeometry, material: ShaderMaterial, place: Place) {
    this.count = count
    this.stride = rows * 4
    this.data = new Float32Array(count * this.stride)
    this.buffer = new InstancedInterleavedBuffer(this.data, this.stride, 1)
    this.buffer.setUsage(DynamicDrawUsage)
    this.mesh = instanced(base, material, place)
    for (let r = 0; r < rows; r++)
      this.mesh.geometry.setAttribute(`i${'ABCDEFGHIJ'[r]}`, new InterleavedBufferAttribute(this.buffer, 4, r * 4))
    this.mesh.visible = false
    this.lo = count
  }

  take(ends: number): number {
    const i = this.next
    this.next = (i + 1) % this.count
    if (i >= this.used) this.used = i + 1
    if (ends > this.until) this.until = ends
    this.mark(i)
    return i * this.stride
  }

  mark(i: number): void {
    if (i < this.lo) this.lo = i
    if (i > this.hi) this.hi = i
  }

  put(o: number, a: number, b: number, c: number, d: number): void {
    const v = this.data
    v[o] = a
    v[o + 1] = b
    v[o + 2] = c
    v[o + 3] = d
  }

  private upload(): void {
    if (this.hi < 0) return
    let a = this.lo * this.stride
    let b = (this.hi + 1) * this.stride
    const open = this.buffer.updateRanges[0]
    if (open) {
      a = Math.min(a, open.start)
      b = Math.max(b, open.start + open.count)
    }
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(a, b - a)
    this.buffer.needsUpdate = true
    this.lo = this.count
    this.hi = -1
  }

  flush(now: number): void {
    const live = now <= this.until && this.used > 0
    if (!live && this.used > 0) {
      this.next = 0
      this.used = 0
    }
    this.mesh.visible = live
    this.mesh.geometry.instanceCount = this.used
    if (live) this.upload()
  }

  show(n: number): void {
    this.mesh.visible = n > 0
    this.mesh.geometry.instanceCount = n
    if (n > 0) {
      this.lo = 0
      this.hi = n - 1
      this.upload()
    }
  }

  clear(): void {
    this.data.fill(0)
    this.next = 0
    this.used = 0
    this.until = -1
    this.lo = 0
    this.hi = this.count - 1
    this.mesh.visible = false
    this.mesh.geometry.instanceCount = 0
  }
}
