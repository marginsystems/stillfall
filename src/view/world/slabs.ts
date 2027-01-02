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
import { fadeIn, makeLevels } from './levels.ts'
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
  refine(): Promise<void>
  step(real: number): void
}

interface Laid {
  slab: Slab
  slot: IUniform<Texture | null>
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

export function tilesOf(cut: Cut, size: number): Tile[] {
  const step = Math.min(size, TILE)
  const tiles: Tile[] = []
  for (let toY = 0; toY < size; toY += step)
    for (let toX = 0; toX < size; toX += step)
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

function blank(slab: Slab, size: number): DataArrayTexture | DataTexture {
  const t = slab.layers > 0 ? new DataArrayTexture(null, size, size, slab.layers) : new DataTexture(null, size, size)
  const sides = Array.from({ length: Math.log2(size) + 1 }, (_, i) => size >> i)
  t.mipmaps = sides.map((side) => ({ data: new Uint8Array(), width: side, height: side }))
  t.generateMipmaps = false
  t.format = RGBAFormat
  t.colorSpace = slab.srgb ? SRGBColorSpace : NoColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.anisotropy = slab.aniso
  t.source.dataReady = false
  t.needsUpdate = true
  return t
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
  const replace = async ({ slab, slot }: Laid): Promise<void> => {
    const t = blank(slab, slab.size)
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
    const fill = async ({ path, cuts }: Sheet): Promise<void> => {
      const image = await later(path)
      await (room ??= soon(A_FRAME, () => renderer.initTexture(t)))
      const tiles = cuts.flatMap((cut) => tilesOf(cut, slab.size))
      await Promise.all(tiles.map((tile) => attempt(() => soon(tile.size ** 2, () => copy(image, t, tile)))))
      image.close()
    }
    await Promise.all(slab.sheets.map((one) => turn(() => attempt(() => fill(one)))))
    await attempt(async () => {
      await soon(A_FRAME, () => makeLevels(renderer, t))
      await new Promise<void>((done, fail) => {
        soon(1, () => {
          fades.set(fadeIn(renderer, t), done)
          slot.value?.dispose()
          slot.value = t
        }).catch(fail)
      })
    })
    if (!lost) return
    console.warn('world: a full-size picture is missing, its small copy stays', lost)
    t.dispose()
  }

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
    async refine() {
      await Promise.all(coarse.splice(0).map(replace))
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
