import {
  Box2,
  DataArrayTexture,
  Vector3,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
} from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { DataTexture, WebGLRenderer } from 'three'
import { asset } from '../assets.ts'

export interface Loader {
  json<T>(path: string): Promise<T>
  packed(path: string): Promise<ArrayBuffer>
  bitmap(path: string): Promise<ImageBitmap>
  texture(path: string, srgb: boolean, flip?: boolean): Promise<Texture>
  hdr(path: string): Promise<DataTexture>
  expect(n: number): void
}

const here = new URL('.', location.href)
const root = here.pathname.endsWith('/lab/') ? new URL('../', here) : here
const url = (path: string): string => new URL(asset(`world/${path}`), root).href

async function bytes(path: string): Promise<ArrayBuffer> {
  const r = await fetch(url(path))
  if (!r.ok) throw Error(`world/${path} answered ${r.status}`)
  return r.arrayBuffer()
}

async function inflate(data: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Response(stream).arrayBuffer()
}

export function createLoader(progress: (share: number) => void): Loader {
  let total = 8
  let done = 0
  let shown = 0
  const track = <T>(p: Promise<T>): Promise<T> =>
    p.then((v) => {
      done++
      shown = Math.max(shown, Math.min(0.95, done / total))
      progress(shown)
      return v
    })
  const bitmap = async (path: string, flip = false): Promise<ImageBitmap> =>
    createImageBitmap(new Blob([await bytes(path)]), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
      imageOrientation: flip ? 'flipY' : 'from-image',
    })
  return {
    json: <T>(path: string) => track(bytes(path).then((b) => JSON.parse(new TextDecoder().decode(b)) as T)),
    packed: (path) => track(bytes(path).then(inflate)),
    bitmap: (path) => track(bitmap(path)),
    texture: (path, srgb, flip = false) =>
      track(
        bitmap(path, flip).then((b) => {
          const t = new Texture(b)
          t.flipY = false
          t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
          t.needsUpdate = true
          return t
        }),
      ),
    hdr: (path) => track(new HDRLoader().loadAsync(url(path))),
    expect(n) {
      total = done + n
    },
  }
}

export interface Slice {
  image: ImageBitmap
  x: number
  y: number
}

export async function stack(
  load: Loader,
  renderer: WebGLRenderer,
  names: readonly string[],
  kind: 'c' | 'd',
  size: number,
  anisotropy: number,
): Promise<DataArrayTexture> {
  const images = await Promise.all(
    names.map((n) => load.bitmap(`surfaces/${n}_${kind}.${kind === 'c' ? 'webp' : 'jpg'}`)),
  )
  const t = layers(
    renderer,
    size,
    images.map((image) => ({ image, x: 0, y: 0 })),
    kind === 'c',
    anisotropy,
  )
  images.forEach((i) => i.close())
  return t
}

export function layers(
  renderer: WebGLRenderer,
  size: number,
  slices: Slice[],
  srgb: boolean,
  anisotropy: number,
): DataArrayTexture {
  const t = new DataArrayTexture(null, size, size, Math.max(1, slices.length))
  t.format = RGBAFormat
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = anisotropy
  t.source.dataReady = false
  t.needsUpdate = true
  renderer.initTexture(t)
  const src = new Texture()
  const region = new Box2()
  const at = new Vector3()
  slices.forEach((s, i) => {
    src.image = s.image
    region.min.set(s.x, s.y)
    region.max.set(s.x + size, s.y + size)
    at.set(0, 0, i)
    t.generateMipmaps = i === slices.length - 1
    renderer.copyTextureToTexture(src, t, region, at)
  })
  t.generateMipmaps = true
  return t
}
