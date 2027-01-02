import type { WebGLRenderer } from 'three'
import { createExchange } from '../view/exchange.ts'
import { sharpen, sharpenAtOnce } from '../view/models.ts'

export interface Bench {
  renderer?: WebGLRenderer
  shots: string[]
  show(name: string): void | Promise<void>
  advance(seconds: number): void
  sharpen?(): Promise<void>
  info(): Record<string, unknown>
}

declare global {
  interface Window {
    bench?: Bench
    benchError?: string
  }
}

function sharpening(bench: Bench, renderer: WebGLRenderer): Bench {
  const exchange = createExchange(renderer)
  return {
    ...bench,
    sharpen: () => sharpen(exchange),
    advance(seconds) {
      exchange.step(1 / 60)
      bench.advance(seconds)
    },
  }
}

export function runBench(make: (canvas: HTMLCanvasElement) => Promise<Bench>): void {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block'
  document.body.style.margin = '0'
  document.body.style.background = '#000'
  document.body.append(canvas)
  const params = new URLSearchParams(location.search)
  const ready = async (): Promise<Bench> => {
    const bench = await make(canvas)
    if (params.has('quick')) return bench.renderer ? sharpening(bench, bench.renderer) : bench
    await sharpenAtOnce()
    return bench
  }
  ready().then(
    (bench) => {
      window.bench = bench
      if (params.has('hold')) return
      void bench.show(params.get('shot') ?? bench.shots[0])
      let last = performance.now()
      const frame = (now: number): void => {
        bench.advance(Math.min(0.05, (now - last) / 1000))
        last = now
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    },
    (error: unknown) => {
      window.benchError = error instanceof Error ? (error.stack ?? error.message) : String(error)
      console.error(window.benchError)
    },
  )
}
