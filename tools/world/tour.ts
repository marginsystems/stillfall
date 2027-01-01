import type { Vec3 } from '../../src/sim/level.ts'
import { harness } from '../harness.ts'

interface Stop {
  at: Vec3
  look: Vec3
  who?: Vec3
}

const STOPS: Record<string, Stop> = {
  lab: { at: [19.2, 1.65, -5.2], look: [25, 1.2, -14], who: [21.6, 0, -9.4] },
  canteen: { at: [14.6, 1.65, 33.9], look: [15.5, 1.2, 22], who: [14.2, 0, 29.5] },
  dorm: { at: [-14.6, 1.65, 23.1], look: [-19, 1.2, 12], who: [-16.4, 0, 19] },
  office: { at: [-17, 5.25, 0.4], look: [-28, 4.8, -2.5], who: [-21.5, 3.6, -0.6] },
  workshop: { at: [12, 1.65, -31.5], look: [24, 1.6, -42], who: [16, 0, -35] },
  bunker: { at: [-18.2, 1.65, -36.2], look: [-24, 1.1, -43], who: [-20.6, 0, -39.6] },
  control: { at: [28.4, 1.65, -5], look: [31, 1.2, -14] },
  radio: { at: [42.4, 1.65, 15.8], look: [48, 1.2, 12] },
  lobby: { at: [-16.5, 1.65, -5.5], look: [-28, 1.2, -10], who: [-21, 0, -7.5] },
  guard: { at: [-10.2, 1.65, 42.8], look: [-15, 1.1, 39.5] },
  street: { at: [-3.5, 1.65, 30], look: [8, 3.2, 0] },
  southward: { at: [-3, 1.65, -47], look: [2, 3, 0] },
  admin: { at: [-5, 3.2, -28], look: [-18, 4, -10] },
  labfront: { at: [9, 3.0, -23], look: [21, 2.6, -9] },
  canteenfront: { at: [-1, 1.8, 12], look: [14, 2.4, 26] },
  dormfront: { at: [-34, 1.8, 2], look: [-20, 2.4, 16] },
  perch: { at: [-13.3, 5.25, -6], look: [10, 2.5, 12] },
}

const [out = 'shots/tour', which = 'lab,canteen,dorm,office,street,admin', size = '960x540'] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const kit = await harness(out, w, h)
try {
  for (const name of which.split(',')) {
    const t0 = Date.now()
    const stop = STOPS[name]
    if (stop) {
      await kit.run(`h.take('inside'); g.driver = null; g.auto = null
        const w = g.world, f = s.foes(w)[0], who = ${JSON.stringify(stop.who ?? null)}
        s.banish(w, who ? [f] : [])
        if (who) s.stand(w, f, who, [${stop.at[0] + 2}, who[1], ${stop.at[2]}], 0.2)
        s.put(w, w.player, [0, 0, 60], 0)
        w.events = []; g.show.reset(w)
        g.view.free = { pos: ${JSON.stringify(stop.at)}, at: ${JSON.stringify(stop.look)}, fov: 62 }`)
    } else {
      const [take, time = '0.4'] = name.split('=')
      await kit.run(`h.take(${JSON.stringify(take)}); g.parts.hud.visible = false; h.advance(${Number(time)})`)
    }
    await kit.run('h.advance(0.1); g.show.reveal(); h.advance(0.02); h.settle(2)')
    await kit.shot(name.replace('=', '-'))
    console.log(name, `${Date.now() - t0}ms`, JSON.stringify(await kit.run('return h.report()')))
  }
} finally {
  await kit.close()
}
if (kit.problems.length) process.exitCode = 1
