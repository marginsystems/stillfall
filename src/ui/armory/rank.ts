import { FITTINGS, RIFLES } from '../../sim/fittings.ts'
import type { FittingId, Mount } from '../../sim/fittings.ts'
import type { RifleId } from '../../sim/kinds.ts'
import { WEAPONS } from '../../sim/weapons.ts'
import { el } from '../dom.ts'
import { createLabel } from '../label.ts'
import { createMover } from '../mover.ts'
import { SOFT } from '../spring.ts'

export interface Progress {
  level: number
  points: number
  from: number
  to: number | null
}

interface Rank {
  readonly root: HTMLElement
  show(progress: Progress): void
}

function nextToOpen(level: number, offered: readonly Mount[]): { level: number; name: string } | null {
  const ids = Object.keys(FITTINGS) as FittingId[]
  const parts = ids
    .map((id) => FITTINGS[id])
    .filter((f) => offered.includes(f.mount))
    .map((f) => ({
      level: f.level,
      name: `${f.name} for ${f.fits.length > 1 ? 'the rifles' : `the ${WEAPONS[f.fits[0]].name}`}`,
    }))
  const rifles = (Object.keys(RIFLES) as RifleId[]).map((id) => ({ level: RIFLES[id], name: WEAPONS[id].name }))
  const coming = [...rifles, ...parts].filter((c) => c.level > level).sort((a, b) => a.level - b.level)
  return coming.at(0) ?? null
}

export function createRank(offered: readonly Mount[]): Rank {
  const root = el('div', 'standing')
  const level = el('b')
  const points = el('span', 'points')
  const next = el('p')
  const track = el('div', 'track')
  const fill = el('span', 'fill')
  const head = el('p')
  head.append(level, points)
  track.append(fill)
  root.append(head, track, next)
  const write = [createLabel(level), createLabel(points), createLabel(next)]
  const bar = createMover(fill)
  let first = true
  return {
    root,
    show(p) {
      const share = p.to === null ? 1 : Math.min(1, Math.max(0, (p.points - p.from) / Math.max(1, p.to - p.from)))
      const opens = nextToOpen(p.level, offered)
      write[0](`Level ${p.level}`)
      write[1](
        p.to === null
          ? 'Highest level'
          : p.to === p.from
            ? ''
            : `${Math.ceil(Math.max(0, p.to - p.points)).toLocaleString('en-US')} points to level ${p.level + 1}`,
      )
      write[2](opens ? `Level ${opens.level} opens the ${opens.name}` : 'Every part is open')
      const x = (share - 1) * track.clientWidth
      if (first) bar.set({ x })
      else bar.to({ x }, { spring: SOFT })
      first = false
    },
  }
}
