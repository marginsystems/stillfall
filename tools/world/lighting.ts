import type { Built, Space } from './building.ts'
import { L } from './looks.ts'
import { dot, roundV } from './math.ts'
import type { V } from './math.ts'
import { dirOf } from './mesh.ts'
import { pendant, sconce, tubeLight } from './parts.ts'
import type { Fixture, Site } from './site.ts'
import { isWay, spans } from './walls.ts'

interface Mood {
  tint: V
  level: number
  sconce?: V
}

const WARM: V = [1, 0.62, 0.3]
const SOFT: V = [1, 0.72, 0.45]
const COOL: V = [0.78, 0.9, 1]
const MOODS: Record<string, Mood> = {
  guard: { tint: WARM, level: 1 },
  bunks: { tint: WARM, level: 1, sconce: WARM },
  lounge: { tint: WARM, level: 1.05, sconce: WARM },
  lobby: { tint: SOFT, level: 1.1, sconce: WARM },
  empty: { tint: SOFT, level: 0.95, sconce: WARM },
  archive: { tint: [0.85, 1, 0.9], level: 0.95 },
  office: { tint: SOFT, level: 1.05, sconce: WARM },
  hall: { tint: SOFT, level: 1, sconce: WARM },
  meeting: { tint: SOFT, level: 1.05, sconce: WARM },
  lab: { tint: COOL, level: 1.1 },
  control: { tint: [0.7, 0.85, 1], level: 0.9, sconce: [1, 0.55, 0.25] },
  dining: { tint: WARM, level: 1.1, sconce: WARM },
  kitchen: { tint: [1, 0.9, 0.75], level: 1.1 },
  works: { tint: [1, 0.72, 0.42], level: 1.05, sconce: COOL },
  radio: { tint: WARM, level: 1, sconce: [1, 0.4, 0.25] },
  bunker: { tint: [1, 0.8, 0.55], level: 1.1, sconce: [1, 0.35, 0.2] },
  store: { tint: [1, 0.7, 0.4], level: 1.05, sconce: [1, 0.35, 0.2] },
}

const overhead = (l: Fixture): boolean => l.kind === 'hang' || l.kind === 'tube'

function sconces(site: Site, sp: Space, tint: V): void {
  let left = (sp.rect[2] - sp.rect[0]) * (sp.rect[3] - sp.rect[1]) > 120 ? 2 : 1
  for (const e of sp.edges) {
    if (left <= 0) break
    const gaps = spans(e.length, e.holes, 1.8, 2.6, e.from + 0.8, e.to - 0.8, 0.5).sort(
      (p, q) => q[1] - q[0] - (p[1] - p[0]),
    )
    const best = gaps[0]
    if (!best || best[1] - best[0] < 1) continue
    const x = (best[0] + best[1]) / 2
    e.run(() =>
      site.g.with({ room: sp.zone, mode: 'probe' }, () =>
        site.g.at([x, 0, -e.depth], Math.PI, () => {
          sconce(site, 0, Math.min(2.45, sp.h - 0.6), 0, 0.4)
          site.lamps[site.lamps.length - 1].color = tint
        }),
      ),
    )
    left--
  }
}

function balance(site: Site, sp: Space): void {
  const mood = MOODS[sp.kind] ?? { tint: SOFT, level: 1 }
  const [x0, z0, x1, z1] = sp.rect
  const area = (x1 - x0) * (z1 - z0)
  const mine = (): Fixture[] => site.lamps.filter((l) => l.room === sp.zone && overhead(l))
  const want = Math.max(1, Math.round(area / 45))
  const wide = x1 - x0 >= z1 - z0
  site.g.with({ room: sp.zone, base: sp.y, mode: 'probe' }, () => {
    for (let i = 0; mine().length < want && i < 6; i++) {
      const f = [0.5, 0.3, 0.7, 0.4, 0.6, 0.2][i]
      const x = x0 + (x1 - x0) * (wide ? f : 0.5)
      const z = z0 + (z1 - z0) * (wide ? 0.5 : f)
      const p = site.g.world([x, sp.y, z])
      if (mine().some((l) => Math.hypot(l.at[0] - p[0], l.at[2] - p[2]) < 2.5)) continue
      if (sp.kind === 'lab' || sp.kind === 'control') tubeLight(site, x, sp.y + sp.h, z, 1)
      else pendant(site, x, sp.y + sp.h, z, 1, sp.h > 4 ? 1.3 : 0.65, L.olive)
    }
  })
  const tube = mine()[0]?.kind === 'tube'
  const o = site.g.world([0, 0, 0])
  const zone = site.zones[sp.zone].box
  site.g.with({ room: sp.zone, base: sp.y, mode: 'probe' }, () => {
    let extra = 2
    for (const t of site.things) {
      const [a, y, c, e, top, g] = t.box
      const cx = (a + e) / 2
      const cz = (c + g) / 2
      if (extra <= 0 || !t.blocks || Math.abs(y - sp.y) > 0.05 || top - y > 1.1 || top - y < 0.6) continue
      if (Math.min(cx - zone[0], zone[3] - cx, cz - zone[2], zone[5] - cz) < 1.8) continue
      if (mine().some((l) => Math.hypot(l.at[0] - cx, l.at[2] - cz) < 3.2)) continue
      extra--
      if (tube) tubeLight(site, cx - o[0], sp.y + sp.h, cz - o[2], 1, wide ? 0 : Math.PI / 2)
      else pendant(site, cx - o[0], sp.y + sp.h, cz - o[2], 1, sp.h > 4 ? 1.5 : 0.8, L.teal)
    }
  })
  const lamps = mine()
  const share = Math.min(1.8, Math.max(0.8, area / lamps.length / 30))
  lamps.forEach((l, i) => {
    const key = lamps.length > 2 ? [1.3, 0.9, 1.1][i % 3] : 1.15
    l.power = +(share * key * (sp.h > 4 ? 1.5 : 1)).toFixed(2)
    l.color = mood.tint
  })
  if (mood.sconce) sconces(site, sp, mood.sconce)
}

export function lightRooms(site: Site, built: Built[], sun: V): void {
  for (const b of built)
    b.run(() => {
      for (const sp of b.spaces) {
        balance(site, sp)
        site.moods[sp.zone] = MOODS[sp.kind]?.level ?? 1
        for (const e of sp.edges) {
          if (!e.outer) continue
          e.run(() => {
            const out = dirOf(site.g.s.frame, [0, 0, 1])
            for (const h of e.holes) {
              if (h.at < e.from || h.at > e.to || h.fill === 'board' || h.fill === 'shut') continue
              const y0 = isWay(h) ? 0.2 : h.y0
              site.portals.push({
                at: roundV(site.g.world([h.at, (y0 + h.y1) / 2, -e.depth - 0.05])),
                dir: roundV([-out[0], 0, -out[2]]),
                w: h.w,
                h: h.y1 - y0,
                room: sp.zone,
                sun: +Math.max(0, dot(out, sun)).toFixed(3),
              })
            }
          })
        }
      }
    })
}
