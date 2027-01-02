import { ImageBitmapLoader, LoadingManager, Mesh, Texture, TextureLoader } from 'three'
import type { Material, Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

declare const __LOCAL__: boolean
declare const __LIGHT__: boolean

export const hasLocal = (): boolean => typeof __LOCAL__ !== 'undefined' && __LOCAL__

export const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}`

const loader = new GLTFLoader(new LoadingManager()).setMeshoptDecoder(MeshoptDecoder)
const models = new Map<string, Promise<GLTF>>()

export interface Finer {
  path: string
  textures: Texture[]
}

const finer = new Map<string, Finer>()
let light = false

export function startLight(): void {
  light = typeof __LIGHT__ !== 'undefined' && __LIGHT__
}

const first = (path: string): string => asset(light ? `first/${path}` : path)

function note(texture: Texture, path: unknown): void {
  if (typeof path !== 'string') return
  const known = finer.get(path) ?? { path, textures: [] }
  finer.set(path, known)
  if (!known.textures.includes(texture)) known.textures.push(texture)
}

export function finerPictures(folder: string, others = false): Finer[] {
  return [...finer.values()].filter((f) => f.path.includes(`/${folder}/`) !== others)
}

async function texturesOf({ parser }: GLTF): Promise<Texture[]> {
  const { textures = [] } = parser.json as { textures?: unknown[] }
  return Promise.all(textures.map((_, i) => parser.getDependency('texture', i) as Promise<Texture>))
}

async function read(path: string): Promise<GLTF> {
  const model = await loader.loadAsync(first(path))
  for (const t of await texturesOf(model)) note(t, t.userData.full)
  return model
}

export async function loadTwin(path: string): Promise<GLTF> {
  const [one, twin] = await Promise.all([loadModel(path), loader.loadAsync(first(path))])
  const [kept, spare] = await Promise.all([texturesOf(one), texturesOf(twin)])
  twin.scene.traverse((o) => {
    if (!(o instanceof Mesh)) return
    for (const m of [o.material].flat() as Material[])
      for (const [key, value] of Object.entries(m)) {
        const i = value instanceof Texture ? spare.indexOf(value) : -1
        if (i >= 0) Object.assign(m, { [key]: kept[i] })
      }
  })
  for (const t of spare) if (t.image instanceof ImageBitmap) t.image.close()
  return twin
}

const bitmaps = new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' })

export async function loadPicture(path: string): Promise<Texture> {
  if (!light) return new TextureLoader().loadAsync(asset(path))
  const texture = new Texture(await bitmaps.loadAsync(first(path)))
  texture.needsUpdate = true
  note(texture, path)
  return texture
}

export function loadModel(path: string): Promise<GLTF> {
  const known = models.get(path)
  if (known) return known
  const started = read(path)
  models.set(path, started)
  started.catch(() => {
    if (models.get(path) === started) models.delete(path)
  })
  return started
}

export async function loadBytes(path: string): Promise<ArrayBuffer> {
  const response = await fetch(asset(path))
  if (!response.ok) throw Error(`${path} answered ${response.status}`)
  return response.arrayBuffer()
}

export async function loadJson(path: string): Promise<unknown> {
  const response = await fetch(asset(path))
  if (!response.ok) throw Error(`${path} answered ${response.status}`)
  return (await response.json()) as unknown
}

export const ARMS_LAYER = 1
export const UNMIRRORED_LAYER = 2

export function setLayer(object: Object3D, layer: number): void {
  object.traverse((child) => child.layers.set(layer))
}
