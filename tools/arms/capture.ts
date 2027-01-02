import type { Fit } from '../../src/sim/fittings.ts'
import { harness } from '../harness.ts'

interface Held {
  slot: number
  at: readonly [number, number, number]
  yaw: number
  aim?: boolean
  fire?: number
  rifle?: 'repeater'
  fit?: Fit
}

const SUN: readonly [number, number, number] = [1, 0, -44]
const DUSK: readonly [number, number, number] = [-1, 0, 36]
const ROOM: readonly [number, number, number] = [-12.6, 0, 23.4]

const LOUD: Fit = { muzzle: 'brake', grip: 'crowngrip', magazine: 'mainspring' }
const QUIET: Fit = { ...LOUD, muzzle: 'hush', optic: 'meridian' }

const HELD: Record<string, Held> = {
  'pistol-sun': { slot: 2, at: SUN, yaw: 3.0 },
  'pistol-aim': { slot: 2, at: SUN, yaw: 3.0, aim: true },
  'pistol-fire': { slot: 2, at: SUN, yaw: 3.0, fire: 0.05 },
  'pistol-dusk': { slot: 2, at: DUSK, yaw: 0.05 },
  'pistol-room': { slot: 2, at: ROOM, yaw: 0.68 },
  'carbine-sun': { slot: 1, at: SUN, yaw: 3.0 },
  'carbine-aim': { slot: 1, at: DUSK, yaw: 0.05, aim: true },
  'carbine-room': { slot: 1, at: ROOM, yaw: 0.68 },
  'repeater-sun': { slot: 1, at: SUN, yaw: 3.0, rifle: 'repeater' },
  'repeater-aim': { slot: 1, at: DUSK, yaw: 0.05, aim: true, rifle: 'repeater' },
  'repeater-fire': { slot: 1, at: DUSK, yaw: 0.05, fire: 0.3, rifle: 'repeater' },
  'repeater-room': { slot: 1, at: ROOM, yaw: 0.68, rifle: 'repeater' },
  'carbine-loud': { slot: 1, at: SUN, yaw: 3.0, fit: LOUD },
  'repeater-quiet': { slot: 1, at: SUN, yaw: 3.0, rifle: 'repeater', fit: QUIET },
  'repeater-quiet-aim': { slot: 1, at: DUSK, yaw: 0.05, aim: true, rifle: 'repeater', fit: QUIET },
  'sniper-sun': { slot: 0, at: SUN, yaw: 3.0 },
  'sniper-cycle': { slot: 0, at: SUN, yaw: 3.0, fire: 0.5 },
}

const [out = 'shots/held', which = Object.keys(HELD).join(','), size = '960x540'] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const kit = await harness(out, w, h)
try {
  await kit.run(`h.start(5, false); g.parts.hud.visible = false; s.banish(g.world, []); g.world.rules.cinema = false`)
  for (const name of which.split(',')) {
    const v = HELD[name]
    if (!v) continue
    if (v.rifle) await kit.run(`return g.parts.arms.bring('${v.rifle}')`)
    await kit.run(`
      const w = g.world, p = w.player
      g.wear(${JSON.stringify({ [v.rifle ?? 'carbine']: v.fit ?? {} })}, 50, '${v.rifle ?? 'carbine'}')
      s.put(w, p, ${JSON.stringify(v.at)}, ${v.yaw})
      s.equip(w, ${v.slot})
      p.aim = 0
      const a = s.aimer(p.yaw, -0.03)
      a.c.aim = ${!!v.aim}
      g.driver = () => { const c = { ...a.c }; a.c.fire = false; return c }
      g.held = a.c
      g.parts.arms.root.getObjectByName('arms').userData.rig.reset()
      g.advance(0.8, false)
    `)
    if (v.fire) await kit.run(`g.held.fire = true; g.advance(${v.fire}, false)`)
    await kit.run(`h.settle(2)`)
    await kit.shot(name)
  }
} finally {
  await kit.close()
}
if (kit.problems.length) process.exitCode = 1
