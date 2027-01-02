import {
  DataTexture,
  LinearFilter,
  LinearSRGBColorSpace,
  NoColorSpace,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
} from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { asset, inflate, pictureFrom } from '../assets.ts'
import { straighten } from './lanes.ts'

const PLAIN = 0x3f23

async function skyFrom(data: ArrayBuffer): Promise<DataTexture> {
  const plain = new DataView(data).getUint16(0, true) === PLAIN
  const sky = new HDRLoader().parse(plain ? data : await straighten(await inflate(data)))
  const texture = new DataTexture(sky.data, sky.width, sky.height, RGBAFormat, sky.type)
  texture.colorSpace = LinearSRGBColorSpace
  texture.minFilter = texture.magFilter = LinearFilter
  texture.flipY = true
  texture.needsUpdate = true
  return texture
}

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

export const pictureLater = (path: string): Promise<ImageBitmap> => bytes(path, 'low').then((data) => pictureFrom(data))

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
    bitmap: (path) => track(get(path).then((data) => pictureFrom(data))),
    texture: (path, srgb, flip = false) =>
      track(
        get(path)
          .then((data) => pictureFrom(data, flip))
          .then((b) => {
            const t = new Texture(b)
            t.flipY = false
            t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
            t.needsUpdate = true
            return t
          }),
      ),
    hdr: (path) => track(get(path).then(skyFrom)),
    listed() {
      all = true
    },
  }
}
