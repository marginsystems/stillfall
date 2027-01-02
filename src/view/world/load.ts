import { NoColorSpace, SRGBColorSpace, Texture } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { DataTexture } from 'three'
import { asset } from '../assets.ts'

export interface Loader {
  json<T>(path: string): Promise<T>
  packed(path: string): Promise<ArrayBuffer>
  bitmap(path: string): Promise<ImageBitmap>
  texture(path: string, srgb: boolean, flip?: boolean): Promise<Texture>
  hdr(path: string): Promise<DataTexture>
  listed(): void
}

const here = new URL('.', location.href)
const root = here.pathname.endsWith('/lab/') ? new URL('../', here) : here
const url = (path: string): string => new URL(asset(`world/${path}`), root).href

async function bytes(path: string, priority: RequestPriority = 'auto'): Promise<ArrayBuffer> {
  const r = await fetch(url(path), { priority })
  if (!r.ok) throw Error(`world/${path} answered ${r.status}`)
  return r.arrayBuffer()
}

async function inflate(data: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Response(stream).arrayBuffer()
}

const decode = (data: ArrayBuffer, flip = false): Promise<ImageBitmap> =>
  createImageBitmap(new Blob([data]), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
    imageOrientation: flip ? 'flipY' : 'from-image',
  })

export const pictureLater = (path: string): Promise<ImageBitmap> => bytes(path, 'low').then((data) => decode(data))

export function createLoader(progress: (share: number) => void, arrived?: () => void): Loader {
  let asked = 0
  let here = 0
  let done = 0
  let all = false
  const landed = <T>(data: T): T => {
    here++
    if (all && here === asked) arrived?.()
    return data
  }
  const track = <T>(work: Promise<T>): Promise<T> => {
    asked++
    return work.then((v) => {
      done++
      if (all) progress(done / asked)
      return v
    })
  }
  const get = (path: string): Promise<ArrayBuffer> => bytes(path).then(landed)
  return {
    json: <T>(path: string) => track(get(path).then((b) => JSON.parse(new TextDecoder().decode(b)) as T)),
    packed: (path) => track(get(path).then(inflate)),
    bitmap: (path) => track(get(path).then((data) => decode(data))),
    texture: (path, srgb, flip = false) =>
      track(
        get(path)
          .then((data) => decode(data, flip))
          .then((b) => {
            const t = new Texture(b)
            t.flipY = false
            t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
            t.needsUpdate = true
            return t
          }),
      ),
    hdr: (path) => track(new HDRLoader().loadAsync(url(path)).then(landed)),
    listed() {
      all = true
    },
  }
}
