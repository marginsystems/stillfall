import { readFileSync } from 'node:fs'
import type { Level, Spawn, Spot } from '../../src/sim/level.ts'
import type { PropLibrary, SkyInfo } from '../../src/view/world/format.ts'
import type { Built } from './building.ts'
import { blackbriar } from './blackbriar.ts'
import { facades } from './facade.ts'
import { grounds, LANE, MAST } from './grounds.ts'
import { lookout } from './lookout.ts'
import { lightRooms } from './lighting.ts'
import { round, roundV, yawTo } from './math.ts'
import type { V } from './math.ts'
import { navigate } from './nav.ts'
import type { Nav } from './nav.ts'
import { Site } from './site.ts'
import { town } from './town.ts'

export const OUT = 'public/world'
export const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T

export interface World {
  site: Site
  level: Level
  built: Built[]
  nav: Nav
  dropped: Spot[]
  sky: SkyInfo
  library: PropLibrary
}

const ROAM: [number, number][] = [
  [0, 50],
  [-1, 38],
  [-2, 28],
  [0, 18],
  [-3, 8],
  [-5, -6],
  [2, -12],
  [12, -12],
  [12, 0],
  [-6, -18],
  [-2, -26],
  [-1, -36],
  [0, -44],
  [-1, -54],
  [-38, 46],
  [-38, 22],
  [-36, 4],
  [-40, -12],
  [-38, -28],
  [-34, -42],
  [37, 48],
  [36, 24],
  [38, 8],
  [37, -10],
  [36, -28],
  [38, -46],
  [-20, 5],
  [22, 14],
  [-20, -27],
  [20, -24],
  [28, -2],
  [-28, 20],
  [14, 40],
  [-20, 40],
]

export function compose(wood = false): World {
  const library = readJson<PropLibrary>(`${OUT}/props.json`)
  const sky = readJson<SkyInfo>(`${OUT}/sky.json`)
  const site = new Site(library.props)
  const forest = wood ? blackbriar(site) : null
  const built = forest?.built ?? town(site)
  if (!wood) {
    grounds(site)
    facades(site, built)
    lookout(site)
  }
  lightRooms(site, built, sky.sun)
  site.settle()
  for (const r of site.rooms) {
    const c: V = [(r.min[0] + r.max[0]) / 2, r.min[1], (r.min[2] + r.max[2]) / 2]
    site.spot('roam', c, [c[0] + 1, c[1], c[2] - 1])
  }
  if (!wood) for (const [x, z] of ROAM) site.spot('roam', [x, 0, z], MAST)
  const eye: V = wood ? [2, 0, 46] : [-1.6, 0, 53]
  const opening: Spawn = { at: eye, yaw: round(yawTo(eye, [0.5, 0, -40])), team: 0 }
  const boss: Spawn = { at: wood ? [-3, 0, -44] : [LANE, 0, -30], yaw: round(Math.PI), team: 1 }
  const level: Level = {
    ...(forest ? { blackbriar: true, oaks: forest.oaks } : {}),
    half: 70,
    sun: sky.sun,
    solids: site.solids,
    panes: site.panes,
    hazards: site.hazards,
    rooms: site.rooms.map((r) => ({ name: r.name, min: roundV(r.min), max: roundV(r.max) })),
    spawns: site.spawns,
    spots: [],
    puddles: site.puddles,
    lamps: site.lamps.map((l) => ({ at: l.at, color: l.color, power: l.power, range: l.range })),
    opening,
    boss,
  }
  const nav = navigate(level, opening.at)
  const dropped: Spot[] = []
  for (const s of site.spots) {
    const p = nav.nearest(s.at, s.kind === 'roam' ? 5 : 1.5)
    if (!p) {
      dropped.push(s)
      continue
    }
    if (level.spots.some((o) => o.kind === s.kind && Math.hypot(o.at[0] - p[0], o.at[1] - p[1], o.at[2] - p[2]) < 1))
      continue
    level.spots.push({ at: roundV(p), yaw: s.yaw, kind: s.kind })
  }
  level.spawns = site.spawns.map((s) => ({ ...s, at: roundV(nav.nearest(s.at, 4, 0.6) ?? s.at), yaw: round(s.yaw) }))
  return { site, level, built, nav, dropped, sky, library }
}
