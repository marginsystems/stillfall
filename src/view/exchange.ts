import { Box2, Texture, Vector2, Vector3 } from 'three'
import type { WebGLRenderer } from 'three'
import type { Picture } from './decode.ts'
import { fadeIn, makeLevels } from './levels.ts'
import type { Fade } from './levels.ts'

export interface Cut {
  x: number
  y: number
  layer: number
}

interface Tile extends Cut {
  toX: number
  toY: number
  width: number
  height: number
}

export interface Page {
  cuts: Cut[]
  load(): Promise<Picture>
}

export interface Change {
  pages: Page[]
  room(image: Picture): Texture
  put(full: Texture): Texture
}

export interface Exchange {
  renderer: WebGLRenderer
  replace(change: Change): Promise<void>
  step(real: number): void
}

interface Job {
  pixels: number
  run(): void
}

type Copy = (image: Picture, to: Texture, tile: Tile) => void

const TILE = 512
const A_TILE = TILE * TILE
const A_FRAME = 2 * A_TILE
const LATE = 1 / 50
const AT_ONCE = 2

export const WHOLE: Cut = { x: 0, y: 0, layer: 0 }

export function reserve<T extends Texture>(t: T, width: number, height: number): T {
  const count = Math.floor(Math.log2(Math.max(width, height))) + 1
  const side = (full: number, level: number): number => Math.max(1, full >> level)
  t.mipmaps = Array.from({ length: count }, (_, i) => ({
    data: new Uint8Array(),
    width: side(width, i),
    height: side(height, i),
  }))
  t.generateMipmaps = false
  t.source.dataReady = false
  t.needsUpdate = true
  return t
}

export function copier(renderer: WebGLRenderer): Copy {
  const source = new Texture()
  const region = new Box2()
  const size = new Vector2()
  const at = new Vector3()
  return (image, to, tile) => {
    source.image = image
    region.min.set(tile.x, tile.y)
    region.max.copy(region.min).add(size.set(tile.width, tile.height))
    renderer.copyTextureToTexture(source, to, region, at.set(tile.toX, tile.toY, tile.layer))
  }
}

export function tilesOf(cut: Cut, width: number, height: number): Tile[] {
  const tiles: Tile[] = []
  for (let toY = 0; toY < height; toY += TILE)
    for (let toX = 0; toX < width; toX += TILE)
      tiles.push({
        x: cut.x + toX,
        y: cut.y + toY,
        layer: cut.layer,
        toX,
        toY,
        width: Math.min(TILE, width - toX),
        height: Math.min(TILE, height - toY),
      })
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

export function createExchange(renderer: WebGLRenderer): Exchange {
  const jobs: Job[] = []
  const fades = new Map<Fade, () => void>()
  const copy = copier(renderer)
  const turn = inTurn(AT_ONCE)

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

  return {
    renderer,
    async replace(change) {
      const made: Texture[] = []
      let ready: Promise<void> | null = null
      let lost: unknown = null
      const attempt = async (work: () => Promise<void>): Promise<void> => {
        if (lost) return
        try {
          await work()
        } catch (e) {
          lost ??= e
        }
      }
      const fill = async (page: Page): Promise<void> => {
        const image = await page.load()
        if (made.length === 0) made.push(change.room(image))
        const [full] = made
        const { width, height } = full.image as Picture
        await (ready ??= soon(A_FRAME, () => renderer.initTexture(full)))
        const tiles = page.cuts.flatMap((cut) => tilesOf(cut, width, height))
        await Promise.all(
          tiles.map((tile) => attempt(() => soon(tile.width * tile.height, () => copy(image, full, tile)))),
        )
        image.close()
      }
      await Promise.all(change.pages.map((page) => turn(() => attempt(() => fill(page)))))
      await attempt(async () => {
        const [full] = made
        await soon(A_FRAME, () => makeLevels(renderer, full))
        await new Promise<void>((done, fail) => {
          soon(1, () => fades.set(fadeIn(renderer, change.put(full)), done)).catch(fail)
        })
      })
      if (!lost) return
      console.warn('A full-size picture is missing, its small copy stays', lost)
      for (const t of made) t.dispose()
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
