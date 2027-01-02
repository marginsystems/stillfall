import { BufferAttribute, Mesh, MeshStandardMaterial, SkinnedMesh, SRGBColorSpace, Texture } from 'three'
import type { BufferGeometry, Object3D } from 'three'
import { FIRST_LOOK } from '../../sim/cast.ts'
import type { LookId } from '../../sim/cast.ts'
import { loadBytes } from '../assets.ts'
import { pictureFrom } from '../decode.ts'
import { loadOwnModel } from '../models.ts'
import type { Side } from './hand/arm.ts'

const SIDES: readonly Side[] = ['left', 'right']
const ARM_SHARE = 2048 / 2560
const BAND = [0.5, 0.782] as const
const SHINE: Partial<Record<LookId, number>> = { watchman: 1.9 }

type Cuffs = Readonly<Record<Side, BufferGeometry>>
type Slots = Pick<MeshStandardMaterial, 'map' | 'normalMap' | 'roughnessMap' | 'metalnessMap' | 'aoMap' | 'metalness'>

export interface Kit {
  color: Texture
  normal: Texture
  surface: Texture
  cuffs: Cuffs
}

export interface Hands extends Readonly<Record<Side, SkinnedMesh>> {
  watch: Object3D | undefined
}

interface Worn {
  look: LookId
  kit: Kit
}

type Dress = (worn: Worn | null) => void

interface Outfit {
  add(hands: Hands): void
  wear(look: LookId): Promise<void>
}

export const rooted = (path: string): string =>
  import.meta.env.BASE_URL.startsWith('./') && /\/lab\/[^/]*$/.test(location.pathname) ? `../${path}` : path

const slotsOf = (m: MeshStandardMaterial): Slots => ({
  map: m.map,
  normalMap: m.normalMap,
  roughnessMap: m.roughnessMap,
  metalnessMap: m.metalnessMap,
  aoMap: m.aoMap,
  metalness: m.metalness,
})

const slotsFor = ({ color, normal, surface }: Kit): Slots => ({
  map: color,
  normalMap: normal,
  roughnessMap: surface,
  metalnessMap: surface,
  aoMap: surface,
  metalness: 1,
})

function withoutBand(g: BufferGeometry): BufferAttribute | null {
  const uv = g.getAttribute('uv')
  if (!g.index) return null
  const all = Array.from(g.index.array)
  const kept = all.filter((_, i) => {
    const v = uv.getY(all[i - (i % 3)])
    return v < BAND[0] || v > BAND[1]
  })
  return new BufferAttribute(new Uint16Array(kept), 1)
}

function bandOf(watch: Object3D | undefined): (shown: boolean) => void {
  if (!(watch instanceof Mesh)) return () => undefined
  const geometry = watch.geometry as BufferGeometry
  const whole = geometry.index
  let rest: BufferAttribute | null = null
  return (shown) => geometry.setIndex(shown ? whole : (rest ??= withoutBand(geometry)))
}

function cuffOn(arm: SkinnedMesh, geometry: BufferGeometry): SkinnedMesh {
  const mesh = new SkinnedMesh(geometry, arm.material)
  mesh.name = `cuff of ${arm.name}`
  mesh.bind(arm.skeleton, arm.bindMatrix)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.layers.mask = arm.layers.mask
  arm.parent?.add(mesh)
  return mesh
}

function dresser(hands: Hands): Dress {
  const suits = new Map<MeshStandardMaterial, Slots>()
  for (const side of SIDES) {
    const m = hands[side].material
    if (m instanceof MeshStandardMaterial) suits.set(m, slotsOf(m))
  }
  const showBand = bandOf(hands.watch)
  let cuffs: SkinnedMesh[] = []
  return (worn) => {
    for (const cuff of cuffs) cuff.removeFromParent()
    cuffs = worn ? SIDES.map((side) => cuffOn(hands[side], worn.kit.cuffs[side])) : []
    showBand(!worn)
    for (const [suit, own] of suits) {
      Object.assign(suit, worn ? slotsFor(worn.kit) : own)
      suit.userData.shine = (worn && SHINE[worn.look]) ?? 1
    }
  }
}

function free({ color, normal, surface, cuffs }: Kit): void {
  for (const part of [color, normal, surface, cuffs.left, cuffs.right]) part.dispose()
}

export function createOutfit(load: (look: LookId) => Promise<Kit>): Outfit {
  const dressers: Dress[] = []
  let worn: Worn | null = null
  let asked: LookId = FIRST_LOOK
  let turn = 0
  let coming = Promise.resolve()

  function put(next: Worn | null): void {
    const old = worn
    worn = next
    for (const dress of dressers) dress(next)
    if (old) free(old.kit)
  }

  async function bring(look: LookId, mine: number): Promise<void> {
    try {
      const kit = await load(look)
      if (mine === turn) put({ look, kit })
      else free(kit)
    } catch (e) {
      console.warn(`The arms of the ${look} did not arrive`, e)
      if (mine === turn) asked = worn?.look ?? FIRST_LOOK
    }
  }

  return {
    add(hands) {
      const dress = dresser(hands)
      dressers.push(dress)
      if (worn) dress(worn)
    },
    wear(look) {
      if (look === asked) return coming
      asked = look
      turn++
      coming = Promise.resolve()
      if (look === FIRST_LOOK) put(null)
      else if (look !== worn?.look) coming = bring(look, turn)
      return coming
    },
  }
}

async function picture(path: string, color = false): Promise<Texture> {
  const image = await pictureFrom(await loadBytes(path))
  const t = new Texture(image)
  t.flipY = false
  t.anisotropy = 16
  t.repeat.set(1, ARM_SHARE)
  if (color) t.colorSpace = SRGBColorSpace
  const close = (): void => image.close()
  t.onUpdate = close
  t.addEventListener('dispose', close)
  t.needsUpdate = true
  return t
}

function stiff(g: BufferGeometry): BufferGeometry {
  const size = g.getAttribute('position').count * 4
  const weights = Uint8Array.from({ length: size }, (_, i) => (i % 4 ? 0 : 255))
  g.setAttribute('skinWeight', new BufferAttribute(weights, 4, true))
  g.setAttribute('color', new BufferAttribute(new Uint8Array(size).fill(255), 4, true))
  return g
}

function cuffsIn(scene: Object3D, path: string): Cuffs {
  const cuff = (side: Side): BufferGeometry => {
    const mesh = scene.getObjectByName(side)
    if (!(mesh instanceof Mesh)) throw Error(`${path} has no ${side} cuff`)
    return stiff(mesh.geometry as BufferGeometry)
  }
  return { left: cuff('left'), right: cuff('right') }
}

async function loadKit(look: LookId): Promise<Kit> {
  const path = rooted(`arms/cast/${look}`)
  const pictures = [picture(`${path}.webp`, true), picture(`${path}-normal.webp`), picture(`${path}-orm.webp`)] as const
  try {
    const [color, normal, surface, { scene }] = await Promise.all([...pictures, loadOwnModel(`${path}.glb`)])
    return { color, normal, surface, cuffs: cuffsIn(scene, `${path}.glb`) }
  } catch (e) {
    for (const arrived of await Promise.allSettled(pictures))
      if (arrived.status === 'fulfilled') arrived.value.dispose()
    throw e
  }
}

export const OUTFIT = createOutfit(loadKit)
