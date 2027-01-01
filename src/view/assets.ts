import { LoadingManager } from 'three'
import type { Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

declare const __LOCAL__: boolean

export const hasLocal = (): boolean => typeof __LOCAL__ !== 'undefined' && __LOCAL__

export const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}`

const loader = new GLTFLoader(new LoadingManager()).setMeshoptDecoder(MeshoptDecoder)
const models = new Map<string, Promise<GLTF>>()

export function loadModel(path: string): Promise<GLTF> {
  const known = models.get(path)
  if (known) return known
  const started = loader.loadAsync(asset(path))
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
