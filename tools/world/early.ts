import { writeFileSync } from 'node:fs'
import { sightline, worldProblems } from './checks.ts'
import { LANE } from './grounds.ts'
import { compose, OUT } from './level.ts'

const w = compose()
const l = w.level
writeFileSync(`${OUT}/level.json`, JSON.stringify(l))
const count = (k: string): number => l.spots.filter((s) => s.kind === k).length
console.log({
  solids: l.solids.length,
  panes: l.panes.length,
  hazards: l.hazards.length,
  rooms: l.rooms.length,
  spawns: l.spawns.length,
  cover: count('cover'),
  perch: count('perch'),
  roam: count('roam'),
  lamps: l.lamps.length,
  props: w.site.props.length,
  propTris: w.site.props.reduce((n, p) => n + w.library.props[p.prop].tris, 0),
  charts: w.site.g.charts.length,
  area: Math.round(w.site.g.charts.reduce((n, c) => n + c.w * c.h * c.density * c.density, 0)),
  tris: Object.fromEntries(Object.entries(w.site.g.batches).map(([k, b]) => [k, b.index.length / 3])),
  leaves: w.site.leaves.length,
  decals: w.site.decals.length,
  nav: w.nav.count,
  sightline: sightline(l, LANE),
})
for (const d of w.dropped) console.log('dropped', d.kind, d.at.join(','))
const problems = worldProblems(w)
console.log(problems.length, 'problems')
for (const p of problems.slice(0, 80)) console.log(p)
