import type { Object3D } from 'three'

declare const __LOCAL__: boolean

export const hasLocal = (): boolean => typeof __LOCAL__ !== 'undefined' && __LOCAL__

export const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}`

export async function loadBytes(path: string, priority: RequestPriority = 'auto'): Promise<ArrayBuffer> {
  const response = await fetch(asset(path), { priority })
  if (!response.ok) throw Error(`${path} answered ${response.status}`)
  return response.arrayBuffer()
}

export async function inflate(data: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Response(stream).arrayBuffer()
}

export const pictureFrom = (data: ArrayBuffer, flip = false): Promise<ImageBitmap> =>
  createImageBitmap(new Blob([data]), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
    imageOrientation: flip ? 'flipY' : 'from-image',
  })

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
