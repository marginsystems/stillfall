import { driftLob, foresee } from '../sim/grenades.ts'
import type { LobId } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { addCloud, CLOUD_FADE, CLOUD_LIFE, cloudAt, cloudIn } from '../sim/smoke.ts'
import type { Lob, World } from '../sim/types.ts'
import { add, copy, len, scale, sub } from '../sim/vec.ts'
import { STEP } from '../sim/world.ts'
import type { LobNews } from './news.ts'

const GIVES_UP = 75
const ALIKE = 0.05
const EASES = 0.2
const SNAP = 4
const REMEMBERS = 64
const CLOUD_OFF = 0.4

export interface Flying {
  id: number
  kind: LobId
  owner: number
  still: boolean
  free: boolean
  pos: Vec3
  vel: Vec3
  age: number
}

export interface Drifting {
  id: number
  at: Vec3
  age: number
}

interface Owner {
  id: number
  side: number
}

type Threw = Extract<LobNews, { what: 'throw' }>
type Burst = Extract<LobNews, { what: 'burst' }>

interface Lobs {
  threw(e: Threw, by: Owner, own: boolean, lag: number): void
  burst(e: Burst): void
  correct(list: readonly Flying[], lead: (f: Flying) => number, ownerOf: (f: Flying) => Owner | null): void
  drift(list: readonly Drifting[]): void
  step(): void
  clear(): void
}

export function createLobs(w: World, firstOwn: number): Lobs {
  const known = new Map<number, Lob>()
  const behind = new Map<Lob, number>()
  const owed = new Map<Lob, Vec3>()
  const guesses = new Map<Lob, number>()
  const over = new Set<number>()

  function put(f: Flying, by: Owner): Lob {
    const t: Lob = {
      ...f,
      owner: by.id,
      side: by.side,
      pos: copy(f.pos),
      prev: copy(f.pos),
      vel: copy(f.vel),
      from: copy(f.pos),
      hung: 0,
    }
    w.lobs.push(t)
    known.set(f.id, t)
    return t
  }

  function guessed(kind: LobId): Lob | undefined {
    const named = new Set(known.values())
    return w.lobs.find((t) => t.id >= firstOwn && t.kind === kind && !named.has(t))
  }

  return {
    threw(e, by, own, lag) {
      if (over.has(e.lob) || known.has(e.lob)) return
      const guess = own ? guessed(e.kind) : undefined
      if (guess) return void known.set(e.lob, guess)
      const { kind, free, vel } = e
      behind.set(put({ id: e.lob, kind, owner: by.id, still: false, free, pos: e.at, vel, age: 0 }, by), lag)
      w.events.push({ ...e, id: by.id })
    },
    burst(e) {
      if (over.has(e.lob)) return
      const t = known.get(e.lob)
      over.add(e.lob)
      for (const oldest of over) if (over.size > REMEMBERS) over.delete(oldest)
      w.lobs = w.lobs.filter((x) => x !== t)
      w.events.push({ ...e, lob: t?.id ?? e.lob })
      if (e.kind === 'smoke' && !w.clouds.some((c) => c.id === e.lob)) addCloud(w, cloudAt(w.field, e.lob, e.at))
    },
    correct(list, lead, ownerOf) {
      for (const f of list) {
        if (over.has(f.id)) continue
        const by = ownerOf(f)
        const t = known.get(f.id) ?? (by ? put(f, by) : null)
        if (!t || behind.has(t)) continue
        const ghost: Lob = { ...t, pos: copy(f.pos), vel: copy(f.vel), age: f.age, still: f.still, free: f.free }
        for (let i = lead(f); i > 0; i--) foresee(w, ghost, STEP)
        const off = sub(ghost.pos, t.pos)
        const far = len(off)
        if (far < ALIKE) continue
        Object.assign(t, { vel: ghost.vel, age: ghost.age, still: ghost.still, free: ghost.free })
        owed.set(t, off)
        if (far < SNAP) continue
        owed.delete(t)
        t.pos = ghost.pos
        t.prev = copy(ghost.pos)
      }
    },
    drift(list) {
      for (const { id, at, age } of list) {
        const c = w.clouds.find((x) => x.id === id)
        if (c && Math.abs(c.age - age) > CLOUD_OFF) c.age = age
        if (!c && age < CLOUD_LIFE - CLOUD_FADE) addCloud(w, cloudIn(w.field, id, at, age))
      }
    },
    step() {
      const named = new Set(known.values())
      const lost = new Set<Lob>()
      for (const t of w.lobs) {
        const lag = behind.get(t) ?? 0
        if (lag > 0) {
          const { prev } = t
          driftLob(w, t, STEP)
          t.prev = prev
        }
        if (lag > 1) behind.set(t, lag - 1)
        else behind.delete(t)
        const off = owed.get(t)
        if (off) {
          t.pos = add(t.pos, off, EASES)
          if (len(off) < ALIKE / 10) owed.delete(t)
          else owed.set(t, scale(off, 1 - EASES))
        }
        if (t.id < firstOwn || named.has(t)) continue
        const waited = (guesses.get(t) ?? 0) + 1
        guesses.set(t, waited)
        if (waited > GIVES_UP) lost.add(t)
      }
      if (lost.size) w.lobs = w.lobs.filter((t) => !lost.has(t))
      const here = new Set(w.lobs)
      for (const [id, t] of known) if (!here.has(t)) known.delete(id)
      for (const list of [behind, owed, guesses]) for (const t of list.keys()) if (!here.has(t)) list.delete(t)
    },
    clear() {
      w.lobs = []
      w.clouds = []
      for (const list of [known, behind, owed, guesses, over]) list.clear()
    },
  }
}
