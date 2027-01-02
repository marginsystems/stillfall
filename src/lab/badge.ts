import { LinearSRGBColorSpace, NoToneMapping, WebGLRenderer } from 'three'
import type { AwardId } from '../sim/awards.ts'
import { createBadge } from '../view/badge/index.ts'
import { EMBLEMS } from '../view/badge/emblems.ts'
import { runBench } from './bench.ts'
import type { Bench } from './bench.ts'

interface Cell {
  id: AwardId
  chain: number
  at: number
  slow?: boolean
  then?: readonly [AwardId, number, number]
}

const SHOTS: Record<string, readonly Cell[]> = {
  emblems: EMBLEMS.map((id, i) => ({ id, chain: 1 + (i % 2), at: 0.8 })),
  chain: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
    id: (['kill', 'double', 'triple', 'quad', 'final', 'midnight', 'beyond'] as const)[n - 1],
    chain: n,
    at: 0.9,
  })),
  enter: [0.017, 0.033, 0.05, 0.067, 0.1, 0.15, 0.2, 0.26, 0.33, 0.42, 0.5, 0.7].map((at) => ({
    id: 'head',
    chain: 4,
    at,
  })),
  leave: [1.9, 1.97, 2.0, 2.05, 2.1, 2.15].map((at) => ({ id: 'triple', chain: 3, at })),
  again: [0.01, 0.04, 0.08, 0.12, 0.2, 0.45].map((t) => ({ id: 'kill', chain: 2, at: 0.9, then: ['triple', 3, t] })),
  cold: [
    { id: 'slowed', chain: 1, at: 0.6, slow: true },
    { id: 'quad', chain: 4, at: 0.8, slow: true },
    { id: 'split', chain: 2, at: 0.8 },
    { id: 'boss', chain: 6, at: 0.8 },
  ],
}

runBench((canvas): Promise<Bench> => {
  const renderer = new WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true })
  renderer.toneMapping = NoToneMapping
  renderer.outputColorSpace = LinearSRGBColorSpace
  renderer.setSize(innerWidth, innerHeight, false)
  const draw = (cells: readonly Cell[]): void => {
    renderer.setRenderTarget(null)
    renderer.setClearColor(0x59636b, 1)
    renderer.clear()
    const columns = Math.ceil(Math.sqrt(cells.length * 1.6))
    const rows = Math.ceil(cells.length / columns)
    const w = innerWidth / columns
    const h = innerHeight / rows
    cells.forEach((c, i) => {
      const badge = createBadge(renderer)
      const run = (seconds: number): void => {
        for (let t = 0; t < seconds - 1e-4; t += 1 / 120) badge.step(Math.min(1 / 120, seconds - t), c.slow ? 1 : 0)
      }
      badge.award(c.id, c.chain, !!c.slow)
      run(c.at)
      if (c.then) {
        badge.award(c.then[0], c.then[1], false)
        run(c.then[2])
      }
      badge.draw(
        { x: ((i % columns) + 0.5) * w, y: (Math.floor(i / columns) + 0.5) * h, r: Math.min(w, h) / 3.6, fade: 1 },
        innerWidth,
        innerHeight,
      )
    })
  }
  return Promise.resolve({
    shots: Object.keys(SHOTS),
    show: (name) => draw(SHOTS[name]),
    advance: () => undefined,
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  })
})
