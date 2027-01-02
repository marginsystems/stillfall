import type { Drawing } from '../src/view/contract.ts'
import { harness } from './harness.ts'

const [size = '2610x1412', rounds = '6', only = ''] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)

const full = (samples: number): Drawing => ({
  samples,
  shadow: 4096,
  mirror: 1,
  air: true,
  focus: true,
  steady: true,
  brightness: 1,
})

const WAYS: [string, Partial<Drawing>][] = [
  ['edges-off', { samples: 0 }],
  ['edges-2', { samples: 2 }],
  ['edges-8', { samples: 8 }],
  ['shadow-2048', { shadow: 2048 }],
  ['shadow-1024', { shadow: 1024 }],
  ['mirror-half', { mirror: 0.5 }],
  ['mirror-off', { mirror: 0 }],
  ['air-off', { air: false }],
  ['steady-off', { steady: false }],
  ['medium', { shadow: 2048, mirror: 0.5 }],
  ['low', { samples: 2, shadow: 1024, mirror: 0, air: false, focus: false, steady: false }],
]

const kit = await harness('work/prices', width, height)
try {
  await kit.run(`h.take('open'); h.advance(1); g.parts.hud.visible = false`)
  const counts = await kit.run<number[]>('return g.parts.stage.counts()')
  console.log('samples', JSON.stringify(counts))
  const FULL = full(counts.includes(4) ? 4 : Math.max(0, ...counts))
  const offered = WAYS.filter(([, { samples = 0 }]) => samples === 0 || counts.includes(samples))
  for (const [name, change] of offered.filter(([way]) => !only || only.split(',').includes(way))) {
    const cost = await kit.run<Record<string, number>>(`
      const stage = g.parts.stage, gl = stage.renderer.getContext(), px = new Uint8Array(4)
      const ways = [${JSON.stringify(FULL)}, ${JSON.stringify({ ...FULL, ...change })}], all = [[], []]
      const once = () => {
        const t = performance.now()
        stage.draw({ ...g.show.frame, dt: 0, real: 1 / 60 })
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        return performance.now() - t
      }
      const measure = async () => {
        let longest = 0
        for (let i = 0; i < ${Number(rounds)} * 2; i++) {
          let changing = true
          const change = h.adjust(ways[i % 2]).finally(() => (changing = false))
          while (changing) {
            longest = Math.max(longest, once())
            await new Promise((next) => setTimeout(next, 4))
          }
          await change
          longest = Math.max(longest, once(), once())
          for (let n = 0; n < 12; n++) all[i % 2].push(once())
        }
        const [full, less] = all.map((list) => list.sort((a, b) => a - b)[list.length >> 1])
        return { full: +full.toFixed(2), less: +less.toFixed(2), saves: +(full - less).toFixed(2), longest: +longest.toFixed(0) }
      }
      return measure()`)
    console.log(name.padEnd(12), JSON.stringify(cost))
    await kit.run(`return h.adjust(${JSON.stringify({ ...FULL, ...change })})`)
    await kit.shot(name)
  }
} finally {
  await kit.close()
}
