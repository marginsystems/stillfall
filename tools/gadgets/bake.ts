import { writeFileSync } from 'node:fs'
import { BAKED, loadGadgetRig } from './rig.ts'

const rig = await loadGadgetRig(true)
writeFileSync(BAKED, JSON.stringify(rig.reach.bake()))
for (const [name, f] of Object.entries(rig.fitted))
  console.log(
    name,
    f.touches.map((t) => (t ? 'x' : '.')).join(''),
    f.gaps.map((g) => (g * 1000).toFixed(1)).join(' '),
    'seat',
    (f.seat * 1000).toFixed(1),
  )
