import type { Object3D } from 'three'

declare const __LOCAL__: boolean

export const hasLocal = (): boolean => typeof __LOCAL__ !== 'undefined' && __LOCAL__

export const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}`

let open = 0
const resting: (() => void)[] = []

async function answered<T>(path: string, read: (r: Response) => Promise<T>, priority: RequestPriority): Promise<T> {
  open++
  try {
    const response = await fetch(asset(path), { priority })
    if (!response.ok) throw Error(`${path} answered ${response.status}`)
    return await read(response)
  } finally {
    if (--open === 0) for (const go of resting.splice(0)) go()
  }
}

export const lineRests = (): Promise<void> =>
  open === 0 ? Promise.resolve() : new Promise((go) => void resting.push(go))

export const loadBytes = (path: string, priority: RequestPriority = 'auto'): Promise<ArrayBuffer> =>
  answered(path, (r) => r.arrayBuffer(), priority)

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

const AVIF =
  'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUEAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAJQAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAACAAAAAgAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBIAAAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAALW1kYXQSAAoIOAi/aQENBpAyFxlCYwTDzzzzQAAAkEDJHEpcYhendapY'

export const readsAvif = (): Promise<boolean> =>
  pictureFrom(Uint8Array.from(atob(AVIF), (c) => c.charCodeAt(0)).buffer).then(
    (picture) => {
      picture.close()
      return true
    },
    () => false,
  )

export const loadJson = (path: string): Promise<unknown> =>
  answered(path, async (r) => (await r.json()) as unknown, 'auto')

export const ARMS_LAYER = 1
export const UNMIRRORED_LAYER = 2
export const ASIDE_LAYER = 3

export function setLayer(object: Object3D, layer: number): void {
  object.traverse((child) => child.layers.set(layer))
}
