import { Vector3 } from 'three'
import type { BufferGeometry, MeshStandardMaterial } from 'three'
import { FIRST_LOOK } from '../../sim/cast.ts'
import type { LookId } from '../../sim/cast.ts'
import { grow, keepSmall, loadModel } from '../models.ts'
import type { Kept } from '../models.ts'
import { readChains } from './cloth.ts'
import { lensGeometry, lensMaterial } from './lenses.ts'
import type { Seat } from './lenses.ts'
import { readFrame, readPieces } from './looks.ts'
import type { BodyAsset, Piece } from './looks.ts'
import { wear } from './worn.ts'

interface Hanger {
  body: BodyAsset
  small: Kept[]
}

export interface Wardrobe {
  get(look: LookId | undefined): BodyAsset | null
  want(look: LookId): Promise<BodyAsset | null>
  rest(but?: LookId): void
}

function seatOf(raw: unknown): Seat | null {
  if (typeof raw !== 'object' || raw === null || !('shift' in raw) || !('size' in raw)) return null
  const { shift, size } = raw
  return Array.isArray(shift) && typeof size === 'number'
    ? { shift: new Vector3().fromArray(shift as number[]), size }
    : null
}

const corners = (g: BufferGeometry): number => g.getIndex()?.count ?? 0

function finish(piece: Piece, seat: Seat | null, made: BodyAsset['looks']): MeshStandardMaterial {
  if (piece.name === 'lens' && seat) return lensMaterial(true, seat)
  const known = made.get(piece.name)
  if (known) return known
  const m = piece.material.clone()
  for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8
  if (piece.name === 'body') wear(m)
  Object.assign(m.userData, { body: true, shared: true })
  made.set(piece.name, m)
  return m
}

async function load(path: string): Promise<Hanger> {
  const { scene } = await loadModel(path)
  const [found, skel] = readPieces(scene)
  const notes = scene.userData as Record<string, unknown>
  const seat = seatOf(notes.lens)
  const bodies = found.filter((p) => p.name === 'body').sort((a, b) => corners(b.geometry) - corners(a.geometry))
  const [near] = bodies
  near.levels = bodies.map((p) => p.geometry)
  const made: BodyAsset['looks'] = new Map()
  const rest = found.filter((p) => p.name !== 'body')
  for (const p of rest) {
    if (p.name === 'lens' && seat)
      p.geometry = lensGeometry(p.geometry)
        .scale(seat.size, seat.size, seat.size)
        .translate(...seat.shift.toArray())
    p.levels = [p.geometry, p.geometry, p.geometry]
  }
  const body: BodyAsset = {
    kind: 'rifleman',
    ...readFrame(scene, skel),
    pieces: [near, ...rest],
    skins: [near.material.map, near.material.map],
    cape: [],
    looks: made,
    chains: readChains(notes.cloth),
    finish: (piece) => finish(piece, seat, made),
  }
  return { body, small: keepSmall(path) }
}

export function createWardrobe(file: (name: string) => string, bring = load, enlarge = grow): Wardrobe {
  const known = new Map<LookId, BodyAsset>()
  const lost = new Set<LookId>()
  const coming = new Map<LookId, Promise<BodyAsset | null>>()
  const small = new Map<LookId, Kept[]>()
  const grown = new Map<LookId, Promise<() => void>>()
  let wanted: LookId | null = null
  const fetch = (look: LookId): Promise<BodyAsset | null> => {
    const old = coming.get(look)
    if (old) return old
    const started = bring(file(`${look}.glb`)).then(
      (hanger) => {
        small.set(look, hanger.small)
        known.set(look, hanger.body)
        return hanger.body
      },
      (e: unknown) => {
        console.warn(`The body of the ${look} did not arrive`, e)
        lost.add(look)
        coming.delete(look)
        return null
      },
    )
    coming.set(look, started)
    return started
  }
  return {
    get(look) {
      if (!look || look === FIRST_LOOK) return null
      if (!coming.has(look) && !lost.has(look)) void fetch(look)
      return known.get(look) ?? null
    },
    async want(look) {
      wanted = look
      if (look === FIRST_LOOK) return null
      const body = await fetch(look)
      if (!body || wanted !== look) return body
      const growing = grown.get(look) ?? enlarge(small.get(look) ?? [])
      grown.set(look, growing)
      await growing
      return body
    },
    rest(but) {
      if (!but) wanted = null
      for (const [look, growing] of grown) {
        if (look === but) continue
        grown.delete(look)
        void growing.then((back) => {
          if (!grown.has(look)) back()
        })
      }
    },
  }
}
