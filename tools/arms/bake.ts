import { writeFileSync } from 'node:fs'
import { BAKED, loadRig } from './rig.ts'

const start = performance.now()
const rig = await loadRig(true)
const grips = rig.reach.bake()
writeFileSync(BAKED, JSON.stringify(grips))
console.log(`fitted ${Object.keys(grips).length} grips in ${Math.round(performance.now() - start)} ms`)
for (const [id, all] of Object.entries(rig.fitted))
  for (const [name, f] of Object.entries(all))
    console.log(id, name, f.gaps.map((g) => (g * 1000).toFixed(1)).join(' '), 'seat', (f.seat * 1000).toFixed(1))
