import { readFileSync } from 'node:fs'
import { TAKE_RULES, TAKES } from '../src/game/takes.ts'
import type { Director } from '../src/game/direct.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { parseLevel } from '../src/sim/parse.ts'
import { pilot } from '../src/sim/pilot.ts'
import { idle } from '../src/sim/player.ts'
import { createWorld, deploy, prepare, step, STEP, warm } from '../src/sim/world.ts'

const [file = 'public/world/level.json', which = 'all', seed = '5'] = process.argv.slice(2)
const g = prepare(parseLevel(JSON.parse(readFileSync(file, 'utf8'))))
const at = (p: Vec3): string => p.map((v) => v.toFixed(1)).join(',')

for (const name of which === 'all' ? Object.keys(TAKES) : which.split(',')) {
  const take = TAKES[name]
  const w = createWorld(g, Number(seed), TAKE_RULES)
  warm(w, take.warm ?? 0)
  deploy(w)
  const d: Director = { driver: null, auto: null }
  const run = take.setup(d, w)
  console.log(`${name}: ${w.actors.map((a) => `${a.name}@${at(a.pos)}`).join(' ')}`)
  const log: string[] = []
  let shots = 0
  let hits = 0
  for (let i = 0; i < take.seconds * 60; i++) {
    const t = i * STEP
    run(t)
    let c = d.auto ? { ...pilot(w, d.auto, STEP) } : idle()
    if (d.driver) c = d.driver(w, c)
    for (const e of step(w, c)) {
      const s = t.toFixed(2)
      if ((e.type === 'shot' || e.type === 'throw') && e.id === w.player.id) shots++
      else if (e.type === 'hit' && e.by === w.player.id) hits++
      if (e.type === 'kill' && e.kill.by >= 0) log.push(`${s} kill ${e.kill.victimName}/${e.kill.cause}`)
      else if (e.type === 'cinema' || e.type === 'slow') log.push(`${s} ${e.type} ${e.on ? 'on' : 'off'}`)
      else if (e.type === 'explode' || e.type === 'clash' || e.type === 'shatter' || e.type === 'reload')
        log.push(`${s} ${e.type}`)
    }
  }
  console.log(`  ${hits}/${shots} hits, ends ${at(w.player.pos)}: ${log.join(', ')}`)
}
