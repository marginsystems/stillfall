export interface Picture {
  readonly width: number
  readonly height: number
  close(): void
}

export type Trust = 'all' | 'opaque' | 'none'
type Decode = (data: ArrayBuffer, flip?: boolean) => Promise<Picture>
type Read = (source: TexImageSource, width: number, height: number, flip: boolean) => Uint8ClampedArray<ArrayBuffer>

interface Ways {
  trust(): Promise<Trust>
  quick(data: ArrayBuffer, flip: boolean): Promise<Picture>
  exact(data: ArrayBuffer, flip: boolean): Promise<Picture>
}

const KNOWN =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGklEQVR4nGM4kWL0n+tXUwNDlI0c8718XwYAReAGtUDcj70AAAAASUVORK5CYII='
const UPPER = [200, 100, 50, 255, 10, 250, 130, 128]
const LOWER = [90, 60, 30, 3, 222, 111, 77, 0]
const SOLID = 4
const NEAR = 8

export function seeThrough(data: ArrayBuffer): boolean {
  const b = new Uint8Array(data, 0, Math.min(32, data.byteLength))
  const word = (at: number): string => String.fromCharCode(...b.subarray(at, at + 4))
  if (word(0) === 'RIFF' && word(8) === 'WEBP') {
    if (word(12) === 'VP8X') return (b[20] & 16) !== 0
    return word(12) === 'VP8L' && (b[24] & 16) !== 0
  }
  return word(1).startsWith('PNG') && b[25] !== 0 && b[25] !== 2
}

const same = (got: ArrayLike<number>, want: readonly number[], from: number, count: number): boolean =>
  want.slice(0, count).every((v, i) => Math.abs(got[from + i] - v) <= NEAR)

export function trustIn(upright: ArrayLike<number>, flipped: ArrayLike<number>): Trust {
  const all = UPPER.length
  const both = (upper: number, lower: number): boolean =>
    same(upright, UPPER, 0, upper) &&
    same(upright, LOWER, all, lower) &&
    same(flipped, LOWER, 0, lower) &&
    same(flipped, UPPER, all, upper)
  if (both(all, all)) return 'all'
  return both(SOLID, 0) ? 'opaque' : 'none'
}

export function decoder(ways: Ways): Decode {
  let trusted: Promise<Trust> | null = null
  return async (data, flip = false) => {
    const trust = await (trusted ??= ways.trust())
    return trust === 'all' || (trust === 'opaque' && !seeThrough(data))
      ? ways.quick(data, flip)
      : ways.exact(data, flip)
  }
}

const quick = (data: ArrayBuffer, flip: boolean): Promise<ImageBitmap> =>
  createImageBitmap(new Blob([data]), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
    imageOrientation: flip ? 'flipY' : 'from-image',
  })

interface Reader {
  read: Read
  readonly lost: boolean
  close(): void
}

function openReader(): Reader | null {
  const gl = document.createElement('canvas').getContext('webgl2', { antialias: false, depth: false })
  if (!gl) return null
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer())
  return {
    read(source, width, height, flip) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source)
      const texture: unknown = gl.getParameter(gl.TEXTURE_BINDING_2D)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture as WebGLTexture, 0)
      const pixels = new Uint8ClampedArray(width * height * 4)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      return pixels
    },
    get lost() {
      return gl.isContextLost()
    },
    close: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  }
}

let reader: Reader | null = null

async function trust(): Promise<Trust> {
  reader = openReader()
  if (!reader) return 'all'
  const { read } = reader
  const known = Uint8Array.from(atob(KNOWN), (c) => c.charCodeAt(0)).buffer
  try {
    const [upright, flipped] = await Promise.all([quick(known, false), quick(known, true)])
    const found = trustIn(read(upright, 2, 2, false), read(flipped, 2, 2, false))
    if (found === 'all') reader.close()
    return found
  } catch {
    return 'none'
  }
}

async function exact(data: ArrayBuffer, flip: boolean): Promise<Picture> {
  const open = reader?.lost === false ? reader : (reader = openReader())
  if (!open) return quick(data, flip)
  const address = URL.createObjectURL(new Blob([data]))
  try {
    const image = new Image()
    await new Promise((done, fail) => {
      image.onload = done
      image.onerror = () => fail(Error('a picture could not be read'))
      image.src = address
    })
    const { naturalWidth: width, naturalHeight: height } = image
    return Object.assign(new ImageData(open.read(image, width, height, flip), width, height), {
      close: () => undefined,
    })
  } finally {
    URL.revokeObjectURL(address)
  }
}

export const pictureFrom = decoder({ trust, quick, exact })
