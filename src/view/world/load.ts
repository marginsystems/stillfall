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
import { asset, inflate, pictureFrom, readsAvif } from '../assets.ts'
import { standIn } from '../models.ts'
import { straighten } from './lanes.ts'
import { halved } from './slabs.ts'

const PLAIN = 0x3f23
const COPY = /(^|\/)half\/[^/]+\.jpg$/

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
  small(path: string, srgb: boolean): Promise<Texture>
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

export function createLoader(progress: (share: number) => void, arrived?: () => void, fetched = bytes): Loader {
  let asked = 0
  let here = 0
  let done = 0
  let all = false
  let light: Promise<boolean> | null = null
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
  const get = (path: string): Promise<ArrayBuffer> => fetched(path).then(landed)
  const picture = async (path: string, flip = false): Promise<ImageBitmap> => {
    let counted = false
    const from = async (file: string): Promise<ImageBitmap> => {
      const data = await fetched(file)
      if (!counted) landed(data)
      counted = true
      return pictureFrom(data, flip)
    }
    if (!COPY.test(path) || !(await (light ??= readsAvif()))) return from(path)
    return from(path.replace(/jpg$/, 'avif')).catch(() => from(path))
  }
  const texture = async (path: string, srgb: boolean, flip?: boolean): Promise<Texture> => {
    const t = new Texture(await picture(path, flip))
    t.flipY = false
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    t.needsUpdate = true
    return t
  }
  return {
    json: <T>(path: string) => track(get(path).then((b) => JSON.parse(new TextDecoder().decode(b)) as T)),
    packed: (path) => track(get(path).then(inflate)),
    bitmap: (path) => track(picture(path)),
    texture: (path, srgb, flip) => track(texture(path, srgb, flip)),
    async small(path, srgb) {
      const t = await track(texture(halved(path), srgb))
      standIn(t, `world/${path}`)
      return t
    },
    hdr: (path) => track(get(path).then(skyFrom)),
    listed() {
      all = true
    },
  }
}
