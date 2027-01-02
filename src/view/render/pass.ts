import {
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
} from 'three'
import type {
  IUniform,
  MagnificationTextureFilter,
  MinificationTextureFilter,
  PixelFormat,
  Texture,
  TextureDataType,
  WebGLRenderer,
} from 'three'
import { COMMON, SCREEN } from './glsl.ts'

export type Slot<T> = IUniform<T>
export type Slots = Record<string, IUniform>
export type MapSlot = Slot<Texture | null>

export const slot = <T>(value: T): Slot<T> => ({ value })
export const mapSlot = (value: Texture | null = null): MapSlot => ({ value })

interface TargetSpec {
  width?: number
  height?: number
  format?: PixelFormat
  type?: TextureDataType
  crisp?: boolean
  mips?: MinificationTextureFilter
}

export function makeTarget(spec: TargetSpec = {}): WebGLRenderTarget {
  const filter: MagnificationTextureFilter = spec.crisp ? NearestFilter : LinearFilter
  return new WebGLRenderTarget(spec.width ?? 4, spec.height ?? 4, {
    type: spec.type ?? HalfFloatType,
    format: spec.format ?? RGBAFormat,
    minFilter: spec.mips ?? filter,
    magFilter: filter,
    generateMipmaps: spec.mips !== undefined,
    depthBuffer: false,
    stencilBuffer: false,
  })
}

const passes: ShaderMaterial[] = []
export const everyPass = (): readonly ShaderMaterial[] => passes

export function makePass(body: string, uniforms: Slots, defines: Record<string, string | number> = {}): ShaderMaterial {
  const pass = new ShaderMaterial({
    uniforms,
    defines,
    vertexShader: SCREEN,
    fragmentShader: COMMON + body,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    toneMapped: false,
    fog: false,
  })
  passes.push(pass)
  return pass
}

export function screenGeometry(): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  return geometry
}

export interface Screen {
  renderer: WebGLRenderer
  draw(material: ShaderMaterial, to: WebGLRenderTarget | null, face?: number): void
  queue(materials: readonly ShaderMaterial[], to: WebGLRenderTarget | null): void
}

export function makeScreen(renderer: WebGLRenderer): Screen {
  const quad = new Mesh<BufferGeometry, ShaderMaterial>(screenGeometry())
  quad.frustumCulled = false
  quad.matrixAutoUpdate = false
  const scene = new Scene()
  scene.matrixWorldAutoUpdate = false
  scene.add(quad)
  const eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  return {
    renderer,
    draw(material, to, face) {
      quad.material = material
      renderer.setRenderTarget(to, face)
      renderer.render(scene, eye)
    },
    queue(materials, to) {
      const all = new Scene()
      for (const m of materials) all.add(new Mesh(quad.geometry, m))
      renderer.setRenderTarget(to)
      renderer.compile(all, eye)
    },
  }
}

export function withoutDepthResolve(target: WebGLRenderTarget, skip: boolean, draw: () => void): void {
  const had = target.resolveDepthBuffer
  if (skip) target.resolveDepthBuffer = false
  try {
    draw()
  } finally {
    target.resolveDepthBuffer = had
  }
}

export const glf = (v: number): string => {
  const s = Number(v.toPrecision(7)).toString()
  return /[.e]/.test(s) ? s : `${s}.0`
}
