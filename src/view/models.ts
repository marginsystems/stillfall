import { DataTexture, ImageBitmapLoader, LoadingManager, Source, Texture } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { inflate, loadBytes } from './assets.ts'
import { pictureFrom } from './decode.ts'
import type { Picture } from './decode.ts'
import { reserve, WHOLE } from './exchange.ts'
import type { Change, Exchange } from './exchange.ts'

export interface Small {
  texture: Texture
  model: string
  full: string
}

export interface Kept extends Small {
  source: Source
}

const PLAIN = 0x46546c67

class PictureLoader extends ImageBitmapLoader {
  override load(
    url: string,
    done?: (picture: Picture) => void,
    _progress?: unknown,
    failed?: (e: unknown) => void,
  ): void {
    void fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => pictureFrom(data))
      .then(done, failed)
  }
}

const loader = new GLTFLoader(new LoadingManager()).setMeshoptDecoder(MeshoptDecoder).register((parser) => {
  parser.textureLoader = new PictureLoader()
  return { name: 'pictures' }
})
const models = new Map<string, Promise<GLTF>>()
const files = new Map<string, Promise<ArrayBuffer>>()
const waiting: Small[] = []

const pictureLater = (path: string): Promise<Picture> => loadBytes(path, 'low').then((data) => pictureFrom(data))

async function unpacked(path: string): Promise<ArrayBuffer> {
  const data = await loadBytes(path)
  return new DataView(data).getUint32(0, true) === PLAIN ? data : inflate(data)
}

function fileOf(path: string): Promise<ArrayBuffer> {
  const file = files.get(path) ?? unpacked(path).finally(() => files.delete(path))
  files.set(path, file)
  return file
}

export async function loadOwnModel(path: string): Promise<GLTF> {
  const gltf = await loader.parseAsync(await fileOf(path), '')
  const root = path.replace(/[^/]+\/[^/]+$/, '')
  for (const part of gltf.parser.associations.keys()) {
    const { full } = part.userData as { full?: string }
    if (part instanceof Texture && full) waiting.push({ texture: part, model: path, full: root + full })
  }
  return gltf
}

export function loadModel(path: string): Promise<GLTF> {
  const known = models.get(path)
  if (known) return known
  const started = loadOwnModel(path)
  models.set(path, started)
  started.catch(() => {
    if (models.get(path) === started) models.delete(path)
  })
  return started
}

const SAME = [
  'wrapS',
  'wrapT',
  'magFilter',
  'minFilter',
  'anisotropy',
  'internalFormat',
  'format',
  'type',
  'flipY',
  'premultiplyAlpha',
  'unpackAlignment',
  'colorSpace',
] as const

const lookOf = (t: Texture): Record<string, unknown> => Object.fromEntries(SAME.map((key) => [key, t[key]]))

export function changesOf(
  small: readonly Small[],
  load: (path: string) => Promise<Picture>,
  settle: (texture: Texture) => void,
): Change[] {
  const alike = new Map<string, Small[]>()
  for (const one of small) {
    const key = [one.full, ...Object.values(lookOf(one.texture))].join()
    alike.set(key, [...(alike.get(key) ?? []), one])
  }
  return [...alike.values()].map((same) => ({
    pages: [{ cuts: [WHOLE], load: () => load(same[0].full) }],
    room: ({ width, height }) =>
      reserve(Object.assign(new DataTexture(null, width, height), lookOf(same[0].texture)), width, height),
    put(full) {
      for (const { texture } of same) {
        texture.dispose()
        texture.source = full.source
        texture.generateMipmaps = false
        texture.version++
        settle(texture)
      }
      full.dispose()
      return same[0].texture
    },
  }))
}

function taken(folder: string): Small[] {
  const mine = waiting.filter(({ model }) => model.includes(folder))
  for (const one of mine) waiting.splice(waiting.indexOf(one), 1)
  return mine
}

export async function sharpen(exchange: Exchange, folder = ''): Promise<void> {
  const mine = taken(folder)
  const settle = (texture: Texture): void => exchange.renderer.initTexture(texture)
  await Promise.all(changesOf(mine, pictureLater, settle).map((change) => exchange.replace(change)))
}

export async function sharpenAtOnce(folder = ''): Promise<void> {
  const change = async ({ texture, full }: Small): Promise<void> => {
    try {
      const image = await pictureLater(full)
      texture.dispose()
      texture.source = new Source(image)
      texture.needsUpdate = true
    } catch (e) {
      console.warn('A full-size picture is missing, its small copy stays', e)
    }
  }
  await Promise.all(taken(folder).map(change))
}

export function keepSmall(model: string): Kept[] {
  const mine = waiting.filter((one) => one.model === model)
  for (const one of mine) waiting.splice(waiting.indexOf(one), 1)
  return mine.map((one) => ({ ...one, source: one.texture.source }))
}

export async function grow(small: readonly Kept[], load = pictureLater): Promise<() => void> {
  const put = (texture: Texture, source: Source): void => {
    texture.dispose()
    texture.source = source
    texture.needsUpdate = true
  }
  const change = async ({ texture, full }: Kept): Promise<void> => {
    try {
      const image = await load(full)
      texture.onUpdate = () => image.close()
      put(texture, new Source(image))
    } catch (e) {
      console.warn('A full-size picture is missing, its small copy stays', e)
    }
  }
  await Promise.all(small.map(change))
  return () => {
    for (const { texture, source } of small) if (texture.source !== source) put(texture, source)
  }
}
