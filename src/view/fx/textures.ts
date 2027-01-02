import {
  DataTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  RGFormat,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Texture,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import type { PixelFormat, WebGLRenderer } from 'three'
import { loadBytes } from '../assets.ts'
import { pictureFrom } from '../decode.ts'
import type { Picture } from '../decode.ts'
import { builtSoFar } from '../render/ready.ts'
import type { Cover } from './cover.ts'
import { clamp, Dice } from './util.ts'

function layered(n: number, dice: Dice, from: number, to: number, gain = 0.55): Float32Array {
  const f = new Float32Array(n * n)
  let k = 1
  for (let cells = from; cells <= to; cells *= 2, k *= gain) {
    const g = Float32Array.from({ length: cells * cells }, () => dice.next())
    for (let y = 0; y < n; y++) {
      const v = (y / n) * cells
      const j = Math.floor(v)
      let q = v - j
      q = q * q * (3 - 2 * q)
      const r0 = j * cells
      const r1 = ((j + 1) % cells) * cells
      for (let x = 0; x < n; x++) {
        const u = (x / n) * cells
        const i = Math.floor(u)
        let p = u - i
        p = p * p * (3 - 2 * p)
        const a = (i + 1) % cells
        f[y * n + x] +=
          k * ((g[r0 + i] * (1 - p) + g[r0 + a] * p) * (1 - q) + (g[r1 + i] * (1 - p) + g[r1 + a] * p) * q)
      }
    }
  }
  return f
}

function billows(n: number, dice: Dice, cells: number): Float32Array {
  const f = new Float32Array(n * n)
  const pts = Float32Array.from({ length: cells * cells * 2 }, () => dice.next())
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n) * cells
      const v = (y / n) * cells
      const ci = Math.floor(u)
      const cj = Math.floor(v)
      let best = 9
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const i = ci + di
          const j = cj + dj
          const k = (((j + cells) % cells) * cells + ((i + cells) % cells)) * 2
          const dx = i + pts[k] - u
          const dy = j + pts[k + 1] - v
          const d = dx * dx + dy * dy
          if (d < best) best = d
        }
      f[y * n + x] = 1 - Math.min(1, Math.sqrt(best))
    }
  return f
}

function blend(parts: [Float32Array, number][]): Float32Array {
  const out = new Float32Array(parts[0][0].length)
  for (const [f, w] of parts) for (let i = 0; i < out.length; i++) out[i] += f[i] * w
  let lo = Infinity
  let hi = -Infinity
  for (const v of out) {
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo)
  return out
}

export function smoothTexture(data: Uint8Array, w: number, h: number, repeat: boolean): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat)
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

const noiseCache = new Map<number, DataTexture>()

export function noiseTexture(n = 256): DataTexture {
  const cached = noiseCache.get(n)
  if (cached) return cached
  const dice = new Dice(1977)
  const channels = [
    blend([[layered(n, dice, 4, 64), 1]]),
    blend([[layered(n, dice, 4, 64), 1]]),
    blend([[layered(n, dice, 8, 128, 0.65), 1]]),
    blend([
      [billows(n, dice, 6), 0.5],
      [billows(n, dice, 12), 0.3],
      [billows(n, dice, 24), 0.15],
      [layered(n, dice, 16, 64), 0.25],
    ]),
  ]
  const data = new Uint8Array(n * n * 4)
  channels.forEach((f, c) => {
    for (let i = 0; i < n * n; i++) data[i * 4 + c] = Math.round(f[i] * 255)
  })
  const texture = smoothTexture(data, n, n, true)
  texture.dispose = (): void => undefined
  noiseCache.set(n, texture)
  return texture
}

export function grainTexture(n = 128): DataTexture {
  const dice = new Dice(404)
  const lumps = blend([[layered(n, dice, 6, 64, 0.7), 1]])
  const pores = blend([[layered(n, dice, 32, 64, 0.5), 1]])
  const data = new Uint8Array(n * n * 4).fill(255)
  for (let i = 0; i < n * n; i++) {
    const hole = clamp((pores[i] - 0.7) * 6)
    data.fill(Math.round(255 * clamp(0.5 + 0.55 * lumps[i] - 0.4 * hole)), i * 4, i * 4 + 3)
  }
  return smoothTexture(data, n, n, true)
}

export function coverTexture(c: Cover, toHalf: (v: number) => number): DataTexture {
  const n = c.size * c.size
  const data = new Uint16Array(n * 4)
  for (let i = 0; i < n; i++) {
    data[i * 4] = toHalf(c.top[i])
    data[i * 4 + 1] = toHalf(c.shade[i])
    data[i * 4 + 2] = toHalf(c.under[i])
    data[i * 4 + 3] = toHalf(c.wet[i])
  }
  const t = new DataTexture(data, c.size, c.size, RGBAFormat, HalfFloatType)
  t.magFilter = t.minFilter = NearestFilter
  t.needsUpdate = true
  return t
}

export interface Books {
  solid: Texture
  litA: Texture
  litB: Texture
  liquid: Texture
}

export interface BookIO {
  bytes: (path: string) => Promise<ArrayBuffer>
  decode: (data: ArrayBuffer) => Promise<Picture>
}

const defaultBase = (): string => (import.meta.env as { BASE_URL?: string } | undefined)?.BASE_URL ?? './'
const defaultPath = (): string => (typeof location === 'undefined' ? '' : location.pathname)

export function fxPath(path: string, base = defaultBase(), pathname = defaultPath()): string {
  return base.startsWith('./') && /\/lab\/[^/]*$/.test(pathname) ? `../${path}` : path
}

const defaultIO: BookIO = {
  bytes: (path) => loadBytes(fxPath(path)),
  decode: (data) => pictureFrom(data, true),
}

interface DecodedGrey {
  texture: Texture
  bitmap: Picture
}

async function greyFrom(bytes: ArrayBuffer, decode: (data: ArrayBuffer) => Promise<Picture>): Promise<DecodedGrey> {
  const bitmap = await decode(bytes)
  const texture = new Texture(bitmap)
  texture.flipY = false
  texture.format = RedFormat
  texture.colorSpace = NoColorSpace
  texture.generateMipmaps = false
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return { texture, bitmap }
}

const PACK = `
uniform sampler2D tSrc; uniform vec3 uIn; varying vec2 vUv;
float at(float i) {
  float x = uIn.x > 1.5 ? i : 0., y = uIn.x > 1.5 ? uIn.z : i;
  return texture2D(tSrc, (vec2(x, uIn.y - 1. - y) + vUv) / uIn.xy).r;
}
void main() { gl_FragColor = vec4(at(0.), at(1.), uIn.x > 1.5 ? at(2.) : 0., 1.); }`

export async function loadBooks(renderer: WebGLRenderer, io: BookIO = defaultIO): Promise<Books> {
  const [solidBytes, litBytes, liquidBytes] = await Promise.all([
    io.bytes('fx/smoke.webp'),
    io.bytes('fx/smoke-light.webp'),
    io.bytes('fx/liquid.webp'),
  ])
  const liquidPic = await greyFrom(liquidBytes, io.decode)
  const liquid = liquidPic.texture
  liquid.generateMipmaps = true
  liquid.minFilter = LinearMipmapLinearFilter
  liquid.anisotropy = 4
  try {
    renderer.initTexture(liquid)
  } finally {
    liquidPic.bitmap.close()
  }
  const target = (w: number, format: PixelFormat): WebGLRenderTarget =>
    new WebGLRenderTarget(w, w / 2, {
      format,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
    })
  const books = [target(4096, RGFormat), target(2048, RGBAFormat), target(2048, RGBAFormat)]
  const src: { value: Texture | null } = { value: null }
  const layout = { value: new Vector3(1, 2, 0) }
  const material = new ShaderMaterial({
    uniforms: { tSrc: src, uIn: layout },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: PACK,
    depthTest: false,
    depthWrite: false,
  })
  const card = new Mesh(new PlaneGeometry(2, 2), material)
  card.frustumCulled = false
  const scene = new Scene()
  scene.add(card)
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const ask = (): void => {
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(books[0])
    renderer.compile(scene, camera)
    renderer.setRenderTarget(was)
  }
  const pack = (source: Texture, indices: readonly number[]): void => {
    const was = renderer.getRenderTarget()
    const auto = renderer.autoClear
    renderer.autoClear = true
    try {
      src.value = source
      for (const i of indices) {
        layout.value.set(i ? 3 : 1, 2, Math.max(0, i - 1))
        renderer.setRenderTarget(books[i])
        renderer.render(scene, camera)
      }
    } finally {
      renderer.setRenderTarget(was)
      renderer.autoClear = auto
    }
  }
  let ok = false
  try {
    ask()
    const solid = await greyFrom(solidBytes, io.decode)
    try {
      await builtSoFar(renderer)
      pack(solid.texture, [0])
    } finally {
      solid.texture.dispose()
      solid.bitmap.close()
    }
    const lit = await greyFrom(litBytes, io.decode)
    try {
      pack(lit.texture, [1, 2])
    } finally {
      lit.texture.dispose()
      lit.bitmap.close()
    }
    ok = true
    return { solid: books[0].texture, litA: books[1].texture, litB: books[2].texture, liquid }
  } finally {
    card.geometry.dispose()
    material.dispose()
    if (!ok) {
      liquid.dispose()
      for (const b of books) b.dispose()
    }
  }
}
