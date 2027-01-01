import { readFileSync } from 'node:fs'
import { reachable } from '../src/sim/nav.ts'
import { parseLevel } from '../src/sim/parse.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import { createWorld, deploy, prepare, step, STEP, warm } from '../src/sim/world.ts'

const level = parseLevel(JSON.parse(readFileSync(process.argv[2] ?? 'public/world/level.json', 'utf8')))
const seconds = Number(process.argv[3] ?? 180)
let t = performance.now()
const g = prepare(level)
console.log(`nav built in ${(performance.now() - t).toFixed(0)} ms`)
console.log(
  `solids ${level.solids.length} panes ${level.panes.length} hazards ${level.hazards.length} rooms ${level.rooms.length} spots ${g.level.spots.length}/${level.spots.length}`,
)
for (const s of [...level.spots, ...level.spawns, level.opening, level.boss])
  if (!reachable(g.nav, s.at)) console.log('unreachable', JSON.stringify(s))

const w = createWorld(g, 9, { god: true, goal: 999, length: 9999 })
t = performance.now()
warm(w, 14)
console.log(`warm 14 s in ${(performance.now() - t).toFixed(0)} ms`)
deploy(w)
const k = createPilot(3)
const count: Record<string, number> = {}
let worst = 0
t = performance.now()
const modes: Record<string, number> = {}
for (let i = 0; i < seconds * 60; i++) {
  const a = performance.now()
  for (const e of step(w, pilot(w, k, STEP))) count[e.type] = (count[e.type] ?? 0) + 1
  worst = Math.max(worst, performance.now() - a)
  if (i % 60 === 0)
    for (const b of w.actors) if (!b.human && b.alive) modes[b.brain.mode] = (modes[b.brain.mode] ?? 0) + 1
}
console.log(`avg ${((performance.now() - t) / (seconds * 60)).toFixed(2)} ms, worst ${worst.toFixed(1)} ms`)
console.log(JSON.stringify({ score: w.score, kills: w.player.kills, points: w.points, stats: w.stats, boss: w.boss }))
console.log(JSON.stringify(count))
console.log(JSON.stringify(modes))
