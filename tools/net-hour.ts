import { STEP } from '../src/sim/world.ts'
import { playCrowd } from './net-crowd.ts'

const minutes = Number(process.argv[2] ?? 60)
const seed = Number(process.argv[3] ?? 1)
const begun = performance.now()
const { host, watch, visits } = playCrowd(minutes * 60, seed)
const took = (performance.now() - begun) / 1000

console.log(
  `seed ${seed}: ${Math.round(host.arena.tick * STEP)} s of match in ${took.toFixed(0)} s, ${watch.rounds} rounds, ` +
    `${watch.falls} falls, ${visits.joined} joined, ${visits.left} left, ${visits.rested} rested, ${visits.lost} lost their line`,
)
for (const [what, more] of watch.faults) console.log(`FAULT ${what}: ${more}`)
const grown = watch.growing()
for (const line of grown) console.log(`GROWS ${line}`)
if (process.argv[4] === 'lists')
  for (const [path, sizes] of watch.longest)
    console.log(path, Math.max(...sizes.slice(0, 10)), Math.max(...sizes.slice(-10)))
if (watch.faults.size || grown.length) process.exitCode = 1
else console.log('nothing wrong')
