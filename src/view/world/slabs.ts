import {
  Box2,
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
} from 'three'
import type { IUniform, WebGLRenderer } from 'three'
import type { Finer } from '../assets.ts'
import { fadeIn, handOver, makeLevels } from './levels.ts'
import type { Fade } from './levels.ts'

interface Cut {
  x: number
  y: number
  layer: number
}

export interface Sheet {
  path: string
  cuts: Cut[]
}

export interface Slab {
  size: number
  layers: number
  srgb: boolean
  aniso: number
  sheets: Sheet[]
}

interface Tile extends Cut {
  toX: number
  toY: number
  size: number
}

export interface Slabs {
  lay(slab: Slab): Promise<IUniform>
  refine(near?: readonly Finer[], far?: readonly Finer[]): Promise<void>
  step(real: number): void
}

interface Laid {
  slab: Slab
  slot: IUniform<Texture | null>
}

interface Exchange {
  sheets: readonly Sheet[]
  full: (image: ImageBitmap) => Texture
  tiles: (sheet: Sheet, image: ImageBitmap) => Tile[]
  put: (full: Texture) => Texture
}

interface Job {
  pixels: number
  run(): void
}

type Picture = (path: string) => Promise<ImageBitmap>

const TILE = 512
const A_TILE = TILE * TILE
const A_FRAME = 2 * A_TILE
const LATE = 1 / 50
const AT_ONCE = 2
const WHOLE: Cut = { x: 0, y: 0, layer: 0 }

export const halved = (path: string): string => path.replace(/[^/]+$/, 'half/$&')

export const sheet = (path: string, layer = 0): Sheet => ({ path, cuts: [{ ...WHOLE, layer }] })

export const fileOf = (name: string, kind: string): string => `${name}_${kind}.${kind === 'c' ? 'webp' : 'jpg'}`

export function stack(names: readonly string[], kind: 'c' | 'd', size: number, aniso: number): Slab {
  const sheets = names.map((name, layer) => sheet(`surfaces/${fileOf(name, kind)}`, layer))
  return { size, layers: names.length, srgb: kind === 'c', aniso, sheets }
}

export function tilesOf(cut: Cut, wide: number, high = wide): Tile[] {
  const step = Math.min(wide, high, TILE)
  const tiles: Tile[] = []
  for (let toY = 0; toY < high; toY += step)
    for (let toX = 0; toX < wide; toX += step)
      tiles.push({ x: cut.x + toX, y: cut.y + toY, layer: cut.layer, toX, toY, size: step })
  return tiles
}

export function inTurn(most: number): <T>(work: () => Promise<T>) => Promise<T> {
  const waiting: (() => void)[] = []
  let running = 0
  return async (work) => {
    if (running >= most) await new Promise<void>((go) => waiting.push(go))
    else running++
    try {
      return await work()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}

function hollow<T extends DataArrayTexture | DataTexture>(t: T, wide: number, high: number): T {
  const levels = Math.floor(Math.log2(Math.max(wide, high))) + 1
  t.mipmaps = Array.from({ length: levels }, (_, i) => ({
    data: new Uint8Array(),
    width: Math.max(1, wide >> i),
    height: Math.max(1, high >> i),
  }))
  t.generateMipmaps = false
  t.format = RGBAFormat
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.source.dataReady = false
  t.needsUpdate = true
  return t
}

function blank(slab: Slab, size: number): DataArrayTexture | DataTexture {
  const t = slab.layers > 0 ? new DataArrayTexture(null, size, size, slab.layers) : new DataTexture(null, size, size)
  t.colorSpace = slab.srgb ? SRGBColorSpace : NoColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = slab.aniso
  return hollow(t, size, size)
}

function largerOf(small: Texture, { width, height }: ImageBitmap): DataTexture {
  const t = new DataTexture(null, width, height)
  t.colorSpace = small.colorSpace
  t.wrapS = small.wrapS
  t.wrapT = small.wrapT
  t.anisotropy = small.anisotropy
  return hollow(t, width, height)
}

export function createSlabs(renderer: WebGLRenderer, quick: boolean, first: Picture, later: Picture): Slabs {
  const coarse: Laid[] = []
  const jobs: Job[] = []
  const fades = new Map<Fade, () => void>()
  const source = new Texture()
  const region = new Box2()
  const corner = new Vector2()
  const at = new Vector3()

  const copy = (image: ImageBitmap, t: Texture, tile: Tile): void => {
    source.image = image
    region.min.set(tile.x, tile.y)
    region.max.copy(region.min).add(corner.setScalar(tile.size))
    renderer.copyTextureToTexture(source, t, region, at.set(tile.toX, tile.toY, tile.layer))
  }

  const soon = (pixels: number, work: () => void): Promise<void> =>
    new Promise((done, fail) => {
      const run = (): void => {
        try {
          work()
          done()
        } catch (e) {
          fail(e instanceof Error ? e : Error(String(e)))
        }
      }
      jobs.push({ pixels, run })
    })

  const turn = inTurn(AT_ONCE)
  const replace = async ({ sheets, full, tiles, put }: Exchange): Promise<void> => {
    let t: Texture | null = null
    let room: Promise<void> | null = null
    let lost: unknown = null
    const attempt = async (work: () => Promise<void>): Promise<void> => {
      if (lost) return
      try {
        await work()
      } catch (e) {
        lost ??= e
      }
    }
    const fill = async (one: Sheet): Promise<void> => {
      const image = await later(one.path)
      const whole = (t ??= full(image))
      await (room ??= soon(A_FRAME, () => renderer.initTexture(whole)))
      await Promise.all(
        tiles(one, image).map((tile) => attempt(() => soon(tile.size ** 2, () => copy(image, whole, tile)))),
      )
      image.close()
    }
    await Promise.all(sheets.map((one) => turn(() => attempt(() => fill(one)))))
    await attempt(async () => {
      const whole = t
      if (!whole) return
      await soon(A_FRAME, () => makeLevels(renderer, whole))
      await new Promise<void>((done, fail) => {
        soon(1, () => fades.set(fadeIn(renderer, put(whole)), done)).catch(fail)
      })
    })
    if (!lost) return
    console.warn('world: a full-size picture is missing, its small copy stays', lost)
    ;(t as Texture | null)?.dispose()
  }

  const ofSlab = ({ slab, slot }: Laid): Exchange => ({
    sheets: slab.sheets,
    full: () => blank(slab, slab.size),
    tiles: ({ cuts }) => cuts.flatMap((cut) => tilesOf(cut, slab.size)),
    put(full) {
      slot.value?.dispose()
      slot.value = full
      return full
    },
  })

  const ofPicture = ({ path, textures }: Finer): Exchange => ({
    sheets: [sheet(`../${path}`)],
    full: (image) => largerOf(textures[0], image),
    tiles: (_, { width, height }) => tilesOf(WHOLE, width, height),
    put(full) {
      handOver(renderer, full, textures)
      return textures[0]
    },
  })

  return {
    async lay(slab) {
      const slot: IUniform<Texture | null> = { value: null }
      if (quick) coarse.push({ slab, slot })
      const share = quick ? 0.5 : 1
      const size = slab.size * share
      const images = await Promise.all(slab.sheets.map((s) => first(quick ? halved(s.path) : s.path)))
      const t = blank(slab, size)
      renderer.initTexture(t)
      slab.sheets.forEach(({ cuts }, i) => {
        for (const { x, y, layer } of cuts)
          copy(images[i], t, { x: x * share, y: y * share, layer, toX: 0, toY: 0, size })
        images[i].close()
      })
      makeLevels(renderer, t)
      slot.value = t
      return slot
    },
    async refine(near = [], far = []) {
      const all = [...near.map(ofPicture), ...coarse.splice(0).map(ofSlab), ...far.map(ofPicture)]
      await Promise.all(all.map(replace))
    },
    step(real) {
      for (const [fade, done] of fades) {
        if (!fade(real)) continue
        fades.delete(fade)
        done()
      }
      const most = real > LATE ? A_TILE : A_FRAME
      let spent = 0
      while (jobs.length > 0 && (spent === 0 || spent + jobs[0].pixels <= most)) {
        const job = jobs.shift()
        job?.run()
        spent += job?.pixels ?? 0
      }
    },
  }
}
