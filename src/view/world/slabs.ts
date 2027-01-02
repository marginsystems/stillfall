import {
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
} from 'three'
import type { IUniform, Texture, WebGLRenderer } from 'three'
import { copier, reserve, WHOLE } from '../exchange.ts'
import type { Change, Cut, Exchange } from '../exchange.ts'
import { makeLevels } from '../levels.ts'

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

export interface Slabs {
  lay(slab: Slab): Promise<IUniform>
  refine(wanted?: (slab: Slab) => boolean): Promise<void>
}

interface Laid {
  slab: Slab
  slot: IUniform<Texture | null>
}

type Picture = (path: string) => Promise<ImageBitmap>

export const halved = (path: string): string => path.replace(/[^/]+$/, 'half/$&')

export const sheet = (path: string, layer = 0): Sheet => ({ path, cuts: [{ ...WHOLE, layer }] })

export const fileOf = (name: string, kind: string): string => `${name}_${kind}.${kind === 'c' ? 'webp' : 'jpg'}`

export function stack(names: readonly string[], kind: 'c' | 'd', size: number, aniso: number): Slab {
  const sheets = names.map((name, layer) => sheet(`surfaces/${fileOf(name, kind)}`, layer))
  return { size, layers: names.length, srgb: kind === 'c', aniso, sheets }
}

function blank(slab: Slab, size: number): DataArrayTexture | DataTexture {
  const t = slab.layers > 0 ? new DataArrayTexture(null, size, size, slab.layers) : new DataTexture(null, size, size)
  t.format = RGBAFormat
  t.colorSpace = slab.srgb ? SRGBColorSpace : NoColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.anisotropy = slab.aniso
  return reserve(t, size, size)
}

export function createSlabs(renderer: WebGLRenderer, exchange: Exchange | null, first: Picture, later: Picture): Slabs {
  const coarse: Laid[] = []
  const copy = copier(renderer)

  const change = ({ slab, slot }: Laid): Change => ({
    pages: slab.sheets.map(({ path, cuts }) => ({ cuts, load: () => later(path) })),
    room: () => blank(slab, slab.size),
    put(full) {
      slot.value?.dispose()
      return (slot.value = full)
    },
  })

  return {
    async lay(slab) {
      const slot: IUniform<Texture | null> = { value: null }
      if (exchange) coarse.push({ slab, slot })
      const share = exchange ? 0.5 : 1
      const size = slab.size * share
      const images = await Promise.all(slab.sheets.map((s) => first(exchange ? halved(s.path) : s.path)))
      const t = blank(slab, size)
      renderer.initTexture(t)
      slab.sheets.forEach(({ cuts }, i) => {
        for (const { x, y, layer } of cuts)
          copy(images[i], t, { x: x * share, y: y * share, layer, toX: 0, toY: 0, width: size, height: size })
        images[i].close()
      })
      makeLevels(renderer, t)
      slot.value = t
      return slot
    },
    async refine(wanted = () => true) {
      const now = coarse.filter(({ slab }) => wanted(slab))
      for (const laid of now) coarse.splice(coarse.indexOf(laid), 1)
      if (exchange) await Promise.all(now.map((laid) => exchange.replace(change(laid))))
    },
  }
}
